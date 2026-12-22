/* حساب العميل + الطلبات + الكاش باك + ربط تأكيد الطلب بقاعدة البيانات */
(() => {
const db = window.bhDb;
if (!db) return;
const dlg = document.getElementById("login-dialog");
const btn = document.getElementById("login-btn");
const label = document.getElementById("login-label");
const CART_KEY = "bayt-elhana-cart-v2";
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = n => new Intl.NumberFormat("en-US", {maximumFractionDigits: 2}).format(Number(n) || 0) + " ج.م.";
const STATUS = {
  new: "تم استلام الطلب",
  confirmed: "تم التأكيد",
  out_for_delivery: "في الطريق إليك",
  delivered: "تم التسليم",
  cancelled: "ملغي",
  returned: "مرتجع"
};
/* خطوات الطلب زي ما الكاشير بيحركها */
const STEPS = [["new", "استلمنا طلبك"], ["confirmed", "اتأكد وبنجهّزه"], ["out_for_delivery", "في الطريق"], ["delivered", "وصلك"]];
function track(status) {
  const at = STEPS.findIndex(s => s[0] === status);
  if (at < 0) return "";
  return `<ol class="bh-track" aria-label="حالة الطلب">${STEPS.map(([, t], i) =>
    `<li class="${i <= at ? "done" : ""}"${i === at ? ' aria-current="step"' : ""}>${t}</li>`).join("")}</ol>`;
}
const TIERS = [
  {min: 0, name: "أساسي"},
  {min: 10000, name: "فضي"},
  {min: 20000, name: "ذهبي"},
  {min: 50000, name: "بلاتيني"}
];

let profile = null;
let ordersCache = null;
let productsCache = null;

const tierName = points => TIERS.reduce((acc, t) => (Number(points) || 0) >= t.min ? t.name : acc, TIERS[0].name);
const nextTier = points => TIERS.find(t => (Number(points) || 0) < t.min) || null;

window.bhUser = () => profile && (profile.name || profile.phone) ? {name: profile.name || "", phone: profile.phone || ""} : null;

function paintButton() {
  if (!btn) return;
  const who = profile ? (profile.name || profile.phone || "") : "";
  const first = who ? [...who.trim()][0] : "";
  label.textContent = first || "";
  btn.classList.toggle("is-in", !!profile);
  btn.setAttribute("aria-label", profile ? "حسابك: " + (profile.name || profile.phone) : "تسجيل الدخول");
}

function card(html) {
  dlg.innerHTML = `<div class="lg-card bh-card">
    <button type="button" class="lg-x" data-bh-close aria-label="إغلاق">×</button>
    ${html}
  </div>`;
}

/* ---------- تسجيل الدخول ---------- */
function viewLogin(message) {
  card(`
    <h2 id="login-title">أهلًا بيك في بيت الهنا</h2>
    <p class="lg-sub">ادخل بإيميلك وكلمة السر.</p>
    <form class="bh-form" data-bh="login" novalidate>
      <label>الإيميل<input name="who" type="email" autocomplete="username" dir="ltr" required></label>
      <label>كلمة السر<input name="pass" type="password" autocomplete="current-password" dir="ltr" required></label>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">دخول</button>
    </form>
    <div class="bh-links">
      <button type="button" data-bh="to-signup">حساب جديد</button>
      <button type="button" data-bh="to-reset">نسيت كلمة السر</button>
    </div>`);
}

function viewSignup(message) {
  card(`
    <h2 id="login-title">حساب جديد</h2>
    <p class="lg-sub">كل الحقول مطلوبة.</p>
    <form class="bh-form" data-bh="signup" novalidate>
      <label>الاسم<input name="name" autocomplete="name" maxlength="60" required></label>
      <label>النوع
        <span class="bh-radio">
          <label><input type="radio" name="gender" value="male" required> راجل</label>
          <label><input type="radio" name="gender" value="female" required> ست</label>
        </span>
      </label>
      <label>الإيميل<input name="email" type="email" autocomplete="email" dir="ltr" required></label>
      <label>الموبايل<input name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01XXXXXXXXX" dir="ltr" maxlength="14" required></label>
      <label>العنوان<input name="address" autocomplete="street-address" required></label>
      <label>كلمة السر (6 حروف على الأقل، فيها حروف وأرقام)<input name="pass" type="password" autocomplete="new-password" dir="ltr" required></label>
      <label>كلمة السر تاني<input name="pass2" type="password" autocomplete="new-password" dir="ltr" required></label>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">إنشاء الحساب</button>
    </form>
    <div class="bh-links"><button type="button" data-bh="to-login">عندي حساب بالفعل</button></div>`);
}

function viewReset(message) {
  card(`
    <h2 id="login-title">نسيت كلمة السر</h2>
    <p class="lg-sub">اكتب إيميلك ونبعتلك رابط تغيير كلمة السر. الحسابات اللي على الموبايل بس محتاجة إيميل الأول.</p>
    <form class="bh-form" data-bh="reset" novalidate>
      <label>الإيميل<input name="who" autocomplete="email" dir="ltr" required></label>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">ابعت الرابط</button>
    </form>
    <div class="bh-links"><button type="button" data-bh="to-login">رجوع للدخول</button></div>`);
}

/* ---------- الحساب ---------- */
async function viewAccount() {
  card(`<h2 id="login-title">حسابك</h2><p class="lg-sub">لحظة…</p>`);
  try {
    profile = await db.account();
  } catch (e) {
    profile = null;
  }
  if (!profile) {
    viewLogin("مش لاقيين بيانات الحساب، جرّب تدخل تاني.");
    return;
  }
  const points = Number(profile.points_lifetime) || 0;
  const balance = Number(profile.cashback_balance) || 0;
  /* عمولة كود العميل: المتاح في commission_balance، واللي لسه بيتحصّل في commission_pending */
  const commission = Number(profile.commission_balance) || 0;
  const commissionPending = Number(profile.commission_pending) || 0;
  const next = nextTier(points);
  card(`
    <h2 id="login-title">أهلًا ${esc(profile.name || "")}</h2>
    <p class="lg-sub" dir="ltr">${esc(profile.phone || profile.email || "")}</p>
    <div class="bh-stats">
      <div><b>${money(balance)}</b><span>كاش باك متاح</span></div>
      <div><b>${new Intl.NumberFormat("en-US").format(points)}</b><span>نقطة (${esc(tierName(points))})</span></div>
      ${commission > 0 || commissionPending > 0 ? `<div><b>${money(commission)}</b><span>عمولة كودك</span></div>` : ""}
    </div>
    ${commissionPending > 0 ? `<p class="bh-hint">قيد التحصيل: ${money(commissionPending)} — بتتحول لمتاح بعد تسليم الطلب.</p>` : ""}
    ${next ? `<p class="bh-hint">باقي ${new Intl.NumberFormat("en-US").format(next.min - points)} نقطة وتوصل مستوى ${esc(next.name)}.</p>` : ""}
    <div class="bh-actions">
      <button type="button" class="cta-honey" data-bh="orders">طلباتي</button>
      <button type="button" class="bh-ghost" data-bh="edit">تعديل بياناتي</button>
      <button type="button" class="bh-ghost" data-bh="out">تسجيل الخروج</button>
    </div>`);
  paintButton();
}

function viewEdit(message) {
  card(`
    <h2 id="login-title">بياناتك</h2>
    <form class="bh-form" data-bh="save" novalidate>
      <label>الاسم<input name="name" value="${esc(profile?.name || "")}" required></label>
      <label>الموبايل<input name="phone" dir="ltr" value="${esc(profile?.phone || "")}"></label>
      <label>الإيميل (لازم لو عايز تغيّر كلمة السر بنفسك)<input name="email" type="email" dir="ltr" value="${esc(profile?.email || "")}"></label>
      <label>النوع
        <span class="bh-radio">
          <label><input type="radio" name="gender" value="male" ${profile?.gender === "male" ? "checked" : ""}> راجل</label>
          <label><input type="radio" name="gender" value="female" ${profile?.gender === "female" ? "checked" : ""}> ست</label>
        </span>
      </label>
      <label>المحافظة<input name="governorate" value="${esc(profile?.governorate || "")}"></label>
      <label>العنوان<input name="address" value="${esc(profile?.address || "")}"></label>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">حفظ</button>
    </form>
    <div class="bh-links"><button type="button" data-bh="account">رجوع</button></div>`);
}

/* الصفحة بتتحدّث لوحدها كل 20 ثانية طول ما هي مفتوحة */
let ordersTimer = null;
function watchOrders() {
  clearTimeout(ordersTimer);
  ordersTimer = setTimeout(() => {
    if (!dlg.open || !dlg.querySelector("[data-orders-view]")) return;
    if (document.hidden) watchOrders(); else viewOrders(true);
  }, 20000);
}

async function viewOrders(quiet) {
  if (!quiet) card(`<h2 id="login-title">طلباتي</h2><p class="lg-sub">بنحمّل طلباتك…</p>`);
  let rows = [];
  try {
    rows = await db.select("orders", "select=*,order_items(code,name,size_label,qty,unit_price)&order=placed_at.desc&limit=40") || [];
  } catch (e) {
    if (quiet) { watchOrders(); return; }
    card(`<h2 id="login-title">طلباتي</h2><p class="lg-err">${esc(e.message)}</p><div class="bh-links"><button type="button" data-bh="account">رجوع</button></div>`);
    return;
  }
  if (quiet) {
    if (!dlg.open || !dlg.querySelector("[data-orders-view]")) return;
    if (JSON.stringify(rows) === JSON.stringify(ordersCache)) { watchOrders(); return; }
  }
  const scroll = quiet ? dlg.querySelector(".bh-card")?.scrollTop || 0 : 0;
  ordersCache = rows;
  if (!rows.length) {
    card(`<h2 id="login-title">طلباتي</h2><p class="lg-sub">مفيش طلبات لسه. أول طلب هيظهر هنا.</p><div class="bh-links"><button type="button" data-bh="account">رجوع</button></div>`);
    return;
  }
  const list = rows.map(o => {
    const when = new Date(o.placed_at).toLocaleDateString("ar-EG", {day: "numeric", month: "long", year: "numeric"});
    const items = (o.order_items || []).map(it => `<li>${esc(it.name)}${it.size_label ? " · " + esc(it.size_label) : ""} × ${it.qty} — ${money(it.unit_price * it.qty)}</li>`).join("");
    return `<article class="bh-order">
      <header><b>طلب #${esc(o.order_no)}</b><span>${esc(when)}</span></header>
      <p class="bh-status s-${esc(o.status)}">${esc(STATUS[o.status] || o.status)}</p>
      ${track(o.status)}
      <ul>${items}${o.gift_name ? `<li>🎁 هدية: ${esc(o.gift_name)}</li>` : ""}</ul>
      <footer><span>${money(o.total)}</span><button type="button" class="bh-inv" data-invoice="view" data-order="${esc(o.order_no)}">الفاتورة</button><button type="button" data-bh="reorder" data-order="${esc(o.order_no)}">اطلب تاني</button></footer>
    </article>`;
  }).join("");
  card(`<h2 id="login-title">طلباتي</h2><p class="bh-hint">الحالة بتتحدّث لوحدها.</p><div class="bh-orders" data-orders-view aria-live="polite">${list}</div>
    <div class="bh-links"><button type="button" data-bh="account">رجوع</button></div>`);
  dlg.querySelector(".bh-card").scrollTop = scroll;
  watchOrders();
}

/* ---------- السلة ---------- */
function readCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || "{}"); } catch { return {}; }
}

async function loadProducts() {
  if (productsCache) return productsCache;
  const rows = await db.select("site_products", "select=id,code,site_sku,name,price,in_stock&limit=500");
  productsCache = rows || [];
  return productsCache;
}

async function reorder(orderNo) {
  const order = (ordersCache || []).find(o => String(o.order_no) === String(orderNo));
  if (!order) return;
  const products = await loadProducts();
  const byCode = new Map(products.map(p => [p.code, p]));
  const cart = readCart();
  let added = 0;
  const missing = [];
  for (const it of order.order_items || []) {
    const p = byCode.get(it.code);
    if (!p || !p.site_sku || !p.in_stock) { missing.push(it.name); continue; }
    cart[p.site_sku] = (cart[p.site_sku] || 0) + it.qty;
    added += it.qty;
  }
  if (!added) {
    card(`<h2 id="login-title">اطلب تاني</h2><p class="lg-sub">المنتجات اللي في الطلب مش متاحة دلوقتي.</p><div class="bh-links"><button type="button" data-bh="orders">رجوع</button></div>`);
    return;
  }
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  const note = missing.length ? `<p class="bh-hint">مش متاح دلوقتي واتشال: ${esc(missing.join("، "))}</p>` : "";
  card(`<h2 id="login-title">اطلب تاني</h2><p class="lg-sub">حطينا ${added} قطعة في سلتك.</p>${note}
    <div class="bh-actions"><button type="button" class="cta-honey" data-bh="reload">افتح السلة</button></div>`);
}

/* ---------- تأكيد الطلب ---------- */
function ensureOrderUi() {
  const dialog = document.getElementById("cart-dialog");
  if (!dialog) return;
  const controls = dialog.querySelector(".cart-controls");
  if (controls && !document.getElementById("bh-cashback-box")) {
    const box = document.createElement("div");
    box.id = "bh-cashback-box";
    box.className = "bh-cb";
    box.hidden = true;
    box.innerHTML = `<label for="bh-cb-use">استخدم كاش باك (متاح <b id="bh-cb-bal">0</b> ج.م.)</label>
      <input id="bh-cb-use" type="number" min="0" step="1" value="0" inputmode="numeric">
      <p class="bh-hint">أقصى حاجة 20% من الطلب.</p>`;
    const totals = controls.querySelector("#cart-totals");
    if (totals) totals.after(box); else controls.appendChild(box);
  }
  if (controls && !document.getElementById("bh-order-err")) {
    const err = document.createElement("p");
    err.id = "bh-order-err";
    err.className = "ck-err";
    err.setAttribute("role", "alert");
    controls.appendChild(err);
  }
  const foot = dialog.querySelector(".cs-foot");
  if (foot && !document.getElementById("bh-place-order")) {
    const place = document.createElement("button");
    place.type = "button";
    place.id = "bh-place-order";
    place.className = "cs-next bh-primary";
    place.hidden = true;
    place.innerHTML = `<span>تأكيد الطلب</span><b id="bh-total"></b>`;
    foot.appendChild(place);
    place.addEventListener("click", placeOrder);
  }
  syncOrderUi();
}


/* ---------- كود الخصم ---------- */
const CODE_KEY = "bh-discount-code";
let codeInfo = null;

function codeMsg(text, bad) {
  const box = document.getElementById("ck-code-msg");
  if (!box) return;
  box.textContent = text || "";
  box.classList.toggle("is-bad", !!bad);
}

async function checkCode(raw) {
  const code = String(raw || "").trim().toUpperCase();
  const had = !!codeInfo;
  codeInfo = null;
  if (had) renderCart();
  if (!code) { codeMsg(""); try { localStorage.removeItem(CODE_KEY); } catch {} return; }
  codeMsg("بنتأكد من الكود…");
  try {
    const info = await db.rpc("app_code_public", {p_code: code}, {anon: true});
    if (!info || !info.found) {
      codeMsg("الكود مش صح. اتأكد منه وجرب تاني.", true);
      try { localStorage.removeItem(CODE_KEY); } catch {}
      return;
    }
    codeInfo = {code, ...info};
    renderCart();
    const pct = Math.round((Number(info.buyer_pct) || 0) * 1000) / 10;
    codeMsg("كود " + (info.owner_name || "") + (info.owner_level ? " · " + info.owner_level : "") + " · خصم " + pct + "% على الطلب", false);
    try { localStorage.setItem(CODE_KEY, code); } catch {}
  } catch (e) {
    codeMsg("مش قادرين نتأكد من الكود دلوقتي، جرّب تاني.", true);
  }
}

/* خصم الكود والكاش باك بنفس حساب قاعدة البيانات، للعرض والفاتورة قبل التأكيد */
window.bhOrderExtras = (subtotal, shipping) => {
  const r2 = n => Math.round(n * 100) / 100;
  const want = db.signedIn() ? Number(document.getElementById("bh-cb-use")?.value) || 0 : 0;
  return {
    discount: codeInfo ? r2(subtotal * (Number(codeInfo.buyer_pct) || 0)) : 0,
    cashback: Math.min(Math.max(want, 0), Number(profile?.cashback_balance) || 0, r2((subtotal + shipping) * .2))
  };
};

function codeInput() { return document.getElementById("ck-code"); }

document.addEventListener("input", event => {
  if (event.target && event.target.id === "ck-code") {
    clearTimeout(codeInput()._t);
    codeInput()._t = setTimeout(() => checkCode(event.target.value), 500);
  }
});

function prefillCode() {
  const el = codeInput();
  if (!el || el.value) return;
  const fromUrl = new URLSearchParams(location.search).get("c");
  let saved = null;
  try { saved = localStorage.getItem(CODE_KEY); } catch {}
  const code = (fromUrl || saved || "").trim();
  if (!code) return;
  el.value = code.toUpperCase();
  checkCode(el.value);
}

/* عميل مش داخل: بنعرض عليه الدخول عشان يقدر يتابع الطلب. اللي داخل: بنملى عنوانه ومنطقته */
let backToCheckout = false;
function syncCheckoutAccount() {
  const lead = document.querySelector("#checkout-form .ck-lead");
  if (!lead) return;
  let box = document.getElementById("bh-ck-login");
  if (!box) {
    box = document.createElement("div");
    box.id = "bh-ck-login";
    box.className = "bh-ck-login";
    box.innerHTML = `<p><b>ادخل بحسابك</b> عشان تتابع الطلب لحد ما يوصلك.</p>
      <button type="button" data-ck="login">دخول</button><button type="button" data-ck="signup">حساب جديد</button>`;
    box.addEventListener("click", event => {
      const kind = event.target.closest("[data-ck]")?.dataset.ck;
      if (!kind) return;
      backToCheckout = true;
      dlg.showModal();
      if (kind === "login") viewLogin(); else viewSignup();
    });
    lead.after(box);
  }
  box.hidden = db.signedIn();
  if (!profile) return;
  const fill = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) { el.value = v; return true; } return false; };
  fill("ck-name", profile.name);
  fill("ck-phone", profile.phone);
  fill("ck-address", profile.address);
  const zone = document.getElementById("shipping-zone");
  /* الحسابات القديمة متسجل فيها كود المجموعة: نملاه لوحده بس لو المجموعة مكان واحد */
  const all = typeof zones === "undefined" ? {} : zones;
  const same = Object.keys(all).filter(a => all[a][3] === profile.governorate);
  const mine = all[profile.governorate] ? profile.governorate : same.length === 1 ? same[0] : "";
  if (zone && !zone.value && mine) {
    zone.value = mine;
    zone.dispatchEvent(new Event("change", {bubbles: true}));
  }
}

function syncOrderUi() {
  const dialog = document.getElementById("cart-dialog");
  const place = document.getElementById("bh-place-order");
  const box = document.getElementById("bh-cashback-box");
  if (!dialog || !place) return;
  const step = dialog.dataset.step;
  place.hidden = step !== "checkout";
  const total = document.getElementById("bh-total");
  if (total) total.textContent = dialog.querySelector("#cart-totals > div:last-child dd")?.textContent || "";
  if (step === "checkout") { prefillCode(); syncCheckoutAccount(); }
  if (box) box.hidden = step !== "checkout" || !db.signedIn();
  if (box && !box.hidden && profile) {
    const bal = document.getElementById("bh-cb-bal");
    if (bal) bal.textContent = new Intl.NumberFormat("en-US").format(Number(profile.cashback_balance) || 0);
  }
}

function orderError(msg) {
  const box = document.getElementById("bh-order-err");
  if (box) box.textContent = msg || "";
  return false;
}

/* نفس الطلب لو اتبعت تاني (النت قطع مثلًا) بياخد نفس الرقم، فمايتسجلش مرتين */
let requestFor = {key: "", id: null};
function requestId(key) {
  if (requestFor.key !== key || !requestFor.id) {
    requestFor = {key, id: crypto.randomUUID ? crypto.randomUUID() : null};
  }
  return requestFor.id;
}

async function placeOrder() {
  const name = (document.getElementById("ck-name")?.value || "").trim();
  const phone = db.norm(document.getElementById("ck-phone")?.value || "");
  const address = (document.getElementById("ck-address")?.value || "").trim();
  const zone = document.getElementById("shipping-zone")?.value || "";
  /* كل خانة ناقصة بيظهر تحتها السبب، والمؤشر بيروح لأول واحدة */
  const first = showCheckoutErrors();
  if (first) { orderError(""); first.focus(); return; }
  if (name.length < 2) return orderError("اكتب اسمك.");
  if (!/^01[0125]\d{8}$/.test(phone)) return orderError("رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.");
  if (address.length < 8) return orderError("اكتب العنوان بالتفصيل.");
  if (!zone) return orderError("اختار منطقة التوصيل.");
  orderError("");

  const cart = readCart();
  const keys = Object.keys(cart).filter(k => cart[k] > 0);
  if (!keys.length) return orderError("السلة فاضية.");

  const place = document.getElementById("bh-place-order");
  const original = place.innerHTML;
  place.disabled = true;
  place.innerHTML = `<span>بنأكد طلبك…</span>`;
  try {
    const products = await loadProducts();
    const bySku = new Map(products.map(p => [p.site_sku, p]));
    const byCode = new Map(products.map(p => [String(p.code), p]));
    const items = [];
    for (const k of keys) {
      const p = bySku.get(k) || byCode.get(String(k));
      if (!p) throw new Error("فيه منتج في سلتك مش موجود في المتجر، شيله وجرب تاني.");
      if (!p.in_stock) throw new Error(p.name + " خلص من المخزن دلوقتي، شيله من السلة.");
      if (!(Number(p.price) > 0)) throw new Error(p.name + " من غير سعر معتمد، شيله من السلة أو كلّمنا.");
      items.push({product_id: p.id, qty: cart[k]});
    }
    /* القاعدة هي اللي بتحسب الهدية والتوصيل المجاني. لو لسه على النسخة القديمة، بنكتبهم للفريق في الملاحظة */
    const gift = window.swapGiftFor?.(window.bhGiftBase()) ?? null;
    const cfg = await window.bhConfig();
    const giftArg = !gift?.pick ? null : gift.pick.ship ? "ship" : bySku.get(gift.sku)?.code ?? null;
    const zoneArg = cfg?.gifts ? zone : zones[zone]?.[3] ?? zone;
    const extra = cfg?.gifts ? {p_gift: giftArg} : {};
    const quiz = window.quizWinLine?.() ?? "";
    const note = (cfg?.gifts ? [quiz] : ["المكان: " + zone, gift?.title ? "هدية الطلب: " + gift.title : "", quiz]).filter(Boolean).join(" · ") || null;
    const draft = window.bhInvoiceDraft();
    const cbInput = Number(document.getElementById("bh-cb-use")?.value || 0);
    const result = await db.rpc("site_place_order", {
      p_items: items,
      p_name: name,
      p_phone: phone,
      p_email: profile?.email || null,
      p_zone: zoneArg,
      p_address: address,
      p_note: note,
      p_cashback_used: Number.isFinite(cbInput) ? cbInput : 0,
      p_request: requestId(JSON.stringify([items, name, phone, zone, address, cbInput, giftArg, note])),
      ...extra
    }, {anon: !db.signedIn()});
    const code = (document.getElementById("ck-code")?.value || "").trim().toUpperCase();
    if (code && result && result.order_id) {
      try {
        const applied = await db.rpc("app_site_apply_code", {p_order: result.order_id, p_code: code}, {anon: !db.signedIn()});
        if (applied && applied.applied) {
          result.discount = Number(applied.buyer_discount) || 0;
          result.total = Math.max(0, Number(result.total) - result.discount);
          result.codeOwner = applied.owner_name || "";
        } else if (applied && applied.reason === "not_found") {
          result.codeNote = "الكود مش صح، الطلب اتسجل من غير خصم.";
        }
      } catch (e) {
        result.codeNote = "الطلب اتسجل، بس الكود محتاج مراجعة من الفريق.";
      }
    }
    if (quiz) window.quizUsed?.();
    showPlaced(result, draft);
  } catch (e) {
    orderError(e.message || "حصلت مشكلة، جرّب تاني.");
    place.disabled = false;
    place.innerHTML = original;
  }
}

let placedInvoice = null;
function showPlaced(result, draft) {
  placedInvoice = {...draft, no: result.order_no, subtotal: Number(result.subtotal), shipping: Number(result.shipping), cashback: Number(result.cashback_used) || 0,
    discount: Number(result.discount) || 0, total: Number(result.total), gifts: [result.gift, window.quizWin?.() && draft.gifts.find(g => g.startsWith("🎮"))].filter(Boolean)};
  const dialog = document.getElementById("cart-dialog");
  const body = dialog.querySelector(".cs-step-checkout") || dialog.querySelector(".cart-body");
  try { localStorage.setItem(CART_KEY, "{}"); localStorage.setItem("bh-cart-reset", "1"); } catch {}
  const html = `<div class="bh-done">
    <h3>تم استلام طلبك</h3>
    <p class="bh-done-no">رقم الطلب <b>#${esc(result.order_no)}</b></p>
    <dl>
      <div><dt>المنتجات</dt><dd>${money(result.subtotal)}</dd></div>
      <div><dt>الشحن</dt><dd>${Number(result.shipping) > 0 ? money(result.shipping) : "مجاني 🎁"}</dd></div>
      ${result.gift ? `<div><dt>هديتك</dt><dd>${esc(result.gift)} 🎁</dd></div>` : ""}
      ${Number(result.cashback_used) > 0 ? `<div><dt>كاش باك مستخدم</dt><dd>− ${money(result.cashback_used)}</dd></div>` : ""}
      ${Number(result.discount) > 0 ? `<div><dt>خصم كود ${esc(result.codeOwner || "")}</dt><dd>− ${money(result.discount)}</dd></div>` : ""}
      ${result.codeNote ? `<div><dt>كود الخصم</dt><dd>${esc(result.codeNote)}</dd></div>` : ""}
      <div class="bh-done-total"><dt>الإجمالي</dt><dd>${money(result.total)}</dd></div>
    </dl>
    <p class="bh-hint">هنكلمك على ${esc(db.norm(document.getElementById("ck-phone")?.value || ""))} لتأكيد الميعاد. الدفع كاش عند الاستلام.</p>
    <div class="inv-box"><p><b>شوف الفاتورة</b><small>صورة أو PDF</small></p><button type="button" data-invoice="view">معاينة</button><button type="button" data-invoice="pdf">تحميل</button></div>
    ${db.signedIn() ? `<button type="button" class="cta-honey" data-bh-done="track">تابع طلبك</button>
    <button type="button" class="bh-ghost" data-bh-done="finish">رجوع للمتجر</button>` : `<p class="bh-hint">احتفظ برقم الطلب. المتابعة من الموقع متاحة للي طالب وهو داخل بحسابه.</p>
    <button type="button" class="cta-honey" data-bh-done="finish">تمام</button>`}
  </div>`;
  if (body) body.innerHTML = html;
  const place = document.getElementById("bh-place-order");
  if (place) place.hidden = true;
}

/* بيانات الفاتورة: طلب قديم من "طلباتي"، أو الطلب اللي اتأكد دلوقتي، أو السلة قبل التأكيد */
window.bhInvoiceData = orderNo => {
  if (!orderNo) return placedInvoice ?? window.bhInvoiceDraft();
  const o = (ordersCache || []).find(x => String(x.order_no) === String(orderNo));
  if (!o) return null;
  const n = v => Number(v) || 0;
  return {no: o.order_no, date: new Date(o.placed_at), name: o.name, phone: o.phone, address: o.address, zone: zones[o.governorate]?.[0] ?? (/[\u0600-\u06FF]/.test(o.governorate || "") ? o.governorate : ""),
    items: (o.order_items || []).map(i => ({name: i.name, size: i.size_label, qty: i.qty, price: n(i.unit_price), offer: /^9\d\d$/.test(i.code || "")})),
    gifts: [o.gift_name, ...String(o.note || "").split(" · ").filter(t => t.startsWith("🎮"))].filter(Boolean),
    subtotal: n(o.subtotal), shipping: n(o.shipping), discount: n(o.discount), cashback: n(o.cashback_used), total: n(o.total)};
};

/* ---------- ربط الأحداث ---------- */
/* شاشة "تم استلام طلبك" جوه السلة مش جوه نافذة الحساب */
document.getElementById("cart-dialog")?.addEventListener("click", event => {
  const what = event.target.closest("[data-bh-done]")?.dataset.bhDone;
  if (!what) return;
  if (what === "track") { try { sessionStorage.setItem("bh-open-orders", "1"); } catch {} }
  location.hash = "#shop";
  location.reload();
});
dlg?.addEventListener("close", () => { clearTimeout(ordersTimer); backToCheckout = false; sendAfterLogin = false; });
dlg?.addEventListener("click", async event => {
  const close = event.target.closest("[data-bh-close]");
  if (close) { dlg.close(); return; }
  const action = event.target.closest("[data-bh]")?.dataset.bh;
  if (!action) return;
  if (action === "to-signup") viewSignup();
  else if (action === "to-login") viewLogin();
  else if (action === "to-reset") viewReset();
  else if (action === "account") viewAccount();
  else if (action === "orders") viewOrders();
  else if (action === "edit") viewEdit();
  else if (action === "reorder") await reorder(event.target.closest("[data-bh=reorder]").dataset.order);
  else if (action === "reload") { dlg.close(); location.href = "#shop"; location.reload(); }
  else if (action === "finish") { dlg.close(); location.href = "#shop"; location.reload(); }
  else if (action === "out") { await db.signOut(); profile = null; paintButton(); dlg.close(); }
});

dlg?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.target.closest("form[data-bh]");
  if (!form) return;
  const kind = form.dataset.bh;
  const err = form.querySelector(".lg-err");
  const go = form.querySelector(".lg-go");
  const fail = msg => { if (err) err.textContent = msg; };
  const who = form.querySelector("[name=who]")?.value || "";
  const pass = form.querySelector("[name=pass]")?.value || "";
  go.disabled = true;
  try {
    if (kind === "login") {
      if (db.isPhone(who)) {
        throw new Error("الدخول بقى بالإيميل اللي سجلت بيه. لو مش فاكره، كلمنا على واتساب.");
      }
      if (!db.isEmail(who)) throw new Error("اكتب إيميل صحيح.");
      if (!pass) throw new Error("اكتب كلمة السر.");
      await db.signIn(who, pass);
      /* بيانات التسجيل بتتكتب أول مرة بس، عشان ماترجّعش العنوان القديم فوق اللي العميل عدّله */
      if (!await db.account()) {
        const u = await db.user();
        const meta = u?.user_metadata || {};
        await db.syncProfile({
          name: meta.name || "", phone: meta.phone || "", gender: meta.gender || "",
          address: meta.address || "", governorate: meta.governorate || "", email: who
        });
      }
      await afterLogin();
    } else if (kind === "signup") {
      const f = name => form.querySelector("[name=" + name + "]").value.trim();
      const name = f("name"), email = f("email"), phone = db.norm(f("phone")), address = f("address");
      const pass2 = form.querySelector("[name=pass2]").value;
      const gender = form.querySelector("[name=gender]:checked")?.value || "";
      if (name.length < 2) throw new Error("اكتب اسمك.");
      if (!gender) throw new Error("اختار راجل ولا ست.");
      if (!db.isEmail(email)) throw new Error("اكتب إيميل صحيح.");
      if (!/^01[0125]\d{8}$/.test(phone)) throw new Error("رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.");
      if (address.length < 8) throw new Error("اكتب العنوان بالتفصيل.");
      if (pass.length < 6) throw new Error("كلمة السر 6 حروف على الأقل.");
      if (!/[A-Za-z\u0600-\u06FF]/.test(pass) || !/\d/.test(pass)) throw new Error("كلمة السر لازم فيها حروف وأرقام.");
      if (pass !== pass2) throw new Error("كلمتين السر مش زي بعض.");
      const res = await db.signUp(email, pass, {name, phone, gender, address});
      if (res.confirmed) await afterLogin();
      else { form.innerHTML = `<p class="lg-sub">بعتنالك رسالة تأكيد على ${esc(res.email)}. افتحها واضغط الرابط، وبعدها ادخل بإيميلك وكلمة السر.</p>`; }
    } else if (kind === "reset") {
      await db.recover(who);
      form.innerHTML = `<p class="lg-sub">لو الإيميل ده على حساب عندنا، هتوصلك رسالة فيها رابط تغيير كلمة السر.</p>`;
    } else if (kind === "save") {
      const data = Object.fromEntries(new FormData(form).entries());
      await db.syncProfile(data);
      await viewAccount();
    }
  } catch (e) {
    const msg = /already registered|exists/i.test(e.message) ? "الإيميل أو الرقم ده عليه حساب بالفعل، جرّب تدخل." :
      /invalid login|invalid credentials/i.test(e.message) ? "الرقم أو كلمة السر غلط." :
      /email not confirmed/i.test(e.message) ? "لازم تأكد إيميلك الأول من الرسالة اللي وصلك." :
      /rate limit|too many/i.test(e.message) ? "بعتنا رسائل كتير دلوقتي. جرّب بعد شوية أو كلمنا على واتساب." :
      e.message;
    fail(msg);
  } finally {
    if (go) go.disabled = false;
  }
});

btn?.addEventListener("click", async () => {
  dlg.showModal();
  if (db.signedIn()) { await viewAccount(); }
  else viewLogin();
});

document.addEventListener("click", event => {
  if (event.target.closest("[data-lg-close]")) { dlg.close(); }
});

/* متابعة خطوات السلة عشان نظهر زر التأكيد في مكانه */
const cartDialog = document.getElementById("cart-dialog");
if (cartDialog) {
  new MutationObserver(() => { ensureOrderUi(); syncOrderUi(); }).observe(cartDialog, {attributes: true, attributeFilter: ["data-step"]});
  ensureOrderUi();
  /* الإجمالي على الزرار بيمشي مع السلة والشحن */
  const totals = document.getElementById("cart-totals");
  if (totals) new MutationObserver(() => {
    const total = document.getElementById("bh-total");
    if (total) total.textContent = totals.querySelector(":scope > div:last-child dd")?.textContent || "";
  }).observe(totals, {childList: true});
}

/* اللي دخل من خطوة تأكيد الطلب بيرجع لها على طول */
async function afterLogin() {
  const back = backToCheckout, send = sendAfterLogin;
  await viewAccount();
  if (back && profile) { dlg.close(); syncOrderUi(); }
  if (send && profile) { dlg.close(); sendFeedback(); }
}

/* ---------- نحب نسمع مقترحاتك: الكتابة مفتوحة للكل، والدخول مطلوب عند الإرسال بس ---------- */
const FB_KEY = "bh-feedback-draft";
let sendAfterLogin = false, fbBox = null;
/* مكان الكتابة بيتفتح جوه الصفحة تحت الأزرار، مش نافذة */
function closeFeedback() {
  const from = fbBox?.previousElementSibling?.querySelector("[data-open-feedback]");
  fbBox?.remove();
  document.querySelectorAll("[data-open-feedback]").forEach(b => b.setAttribute("aria-expanded", "false"));
  from?.focus({preventScroll: true});
}
function openFeedback(button) {
  if (!fbBox) {
    fbBox = document.createElement("div");
    fbBox.id = "feedback-box";
    fbBox.className = "fb-box";
    fbBox.addEventListener("click", event => { if (event.target.closest("[data-fb-close]")) closeFeedback(); });
    fbBox.addEventListener("input", event => { fbBox.querySelector(".lg-err").textContent = ""; try { sessionStorage.setItem(FB_KEY, event.target.value); } catch {} });
    fbBox.addEventListener("submit", event => { event.preventDefault(); sendFeedback(); });
  }
  const row = button.closest(".cs3-actions");
  if (fbBox.isConnected && row.nextElementSibling === fbBox) { closeFeedback(); return; }
  closeFeedback();
  let draft = "";
  try { draft = sessionStorage.getItem(FB_KEY) || ""; } catch {}
  fbBox.innerHTML = `<form novalidate><label for="fb-text">اكتب شكوتك أو اقتراحك، وهيوصل للإدارة على طول</label>
    <textarea id="fb-text" name="message" rows="4" maxlength="1500" required>${esc(draft)}</textarea>
    <p class="lg-err" role="alert"></p>
    <div class="fb-row"><button type="submit" class="fb-send">إرسال</button><button type="button" class="fb-cancel" data-fb-close>إلغاء</button></div></form>`;
  row.after(fbBox);
  button.setAttribute("aria-expanded", "true");
  const area = fbBox.querySelector("textarea");
  area.focus({preventScroll: true});
  fbBox.scrollIntoView({block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
}
async function sendFeedback() {
  const err = fbBox.querySelector(".lg-err"), go = fbBox.querySelector(".fb-send");
  const text = fbBox.querySelector("textarea").value.trim();
  if (text.length < 5) { err.textContent = "اكتب رسالتك الأول."; return; }
  err.textContent = "";
  if (!db.signedIn()) { dlg.showModal(); viewLogin(); sendAfterLogin = true; return; }
  go.disabled = true;
  try {
    await db.rpc("site_send_feedback", {p_message: text});
    try { sessionStorage.removeItem(FB_KEY); } catch {}
    fbBox.innerHTML = `<p class="fb-ok" role="status" tabindex="-1"><b>وصلتنا رسالتك 💚</b> شكرًا إنك كتبت لنا، الإدارة هتراجعها.</p>`;
    fbBox.firstElementChild.focus({preventScroll: true});
  } catch (e) {
    err.textContent = /[\u0600-\u06FF]/.test(e.message) && !/site_send_feedback/.test(e.message) ? e.message : "الرسالة ما اتبعتتش. جرّب تاني، أو كلّمنا على واتساب.";
    go.disabled = false;
  }
}
document.addEventListener("click", event => { const b = event.target.closest("[data-open-feedback]"); if (b) openFeedback(b); });

/* مناطق وأسعار الشحن من الكاشير */
window.bhConfig?.().then(cfg => {
  if (!cfg?.shipping || typeof setZones !== "function") return;
  const live = cfg.shipping;
  /* قبل تحديث القاعدة: الأماكن من الجدول المحلي والسعر من القاعدة */
  setZones(cfg.gifts ? live : Object.fromEntries(Object.entries(zoneGroups).map(([k, g]) => [k, {...g, fee: live[k]?.fee ?? g.fee}])));
  renderCart();
  syncCheckoutAccount();
});

/* تحميل الحساب عند فتح الموقع */
(async () => {
  try {
    if (db.signedIn()) profile = await db.account();
  } catch { profile = null; }
  paintButton();
  if (cartDialog) syncOrderUi();
  let open = false;
  try { open = sessionStorage.getItem("bh-open-orders") === "1"; sessionStorage.removeItem("bh-open-orders"); } catch {}
  if (open && db.signedIn()) { dlg.showModal(); viewOrders(); }
})();
})();
