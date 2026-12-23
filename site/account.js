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
const STEPS = [["new", "تم استلام الطلب"], ["confirmed", "قيد التجهيز"], ["out_for_delivery", "في الطريق"], ["delivered", "تم التسليم"]];
function track(status) {
  const at = STEPS.findIndex(s => s[0] === status);
  if (at < 0) return "";
  return `<ol class="bh-track" aria-label="حالة الطلب">${STEPS.map(([, t], i) =>
    `<li class="${i <= at ? "done" : ""}"${i === at ? ' aria-current="step"' : ""}>${t}</li>`).join("")}</ol>`;
}
let profile = null;
let ordersCache = null;
let productsCache = null;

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
const LOGO = `<img class="bh-logo" src="assets/brand-m.webp" alt="بيت الهنا" width="84" height="84">`;
const OPT = `<small>(اختياري)</small>`;
const PASS_HINT = "6 أحرف على الأقل، وتشمل حروفًا وأرقامًا";
/* الاسم: الأول والثاني مطلوبين، واللقب وتاريخ الميلاد اختياريين */
const today = () => new Date().toLocaleDateString("en-CA");
const personFields = (p = {}) => `
      <div class="bh-two">
        <label>الاسم الأول<input name="first" autocomplete="given-name" maxlength="40" value="${esc(p.first)}" required></label>
        <label>الاسم الثاني<input name="second" autocomplete="additional-name" maxlength="40" value="${esc(p.second)}" required></label>
      </div>
      <label><span>اللقب ${OPT}</span><input name="last" autocomplete="family-name" maxlength="40" value="${esc(p.last)}"></label>
      <div class="bh-radio" role="radiogroup" aria-label="الجنس">
        <label><input type="radio" name="gender" value="male"${p.gender === "male" ? " checked" : ""}> ذكر</label>
        <label><input type="radio" name="gender" value="female"${p.gender === "female" ? " checked" : ""}> أنثى</label>
      </div>
      <label><span>تاريخ الميلاد ${OPT}</span><input name="birth" type="date" autocomplete="bday" min="1900-01-01" max="${today()}" value="${esc(p.birth)}"></label>`;
function readPerson(form) {
  const f = name => form.querySelector(`[name=${name}]`).value.trim();
  const p = {first: f("first"), second: f("second"), last: f("last"), birth: f("birth"), gender: form.querySelector("[name=gender]:checked")?.value || ""};
  if (p.first.length < 2) throw new Error("اكتب الاسم الأول.");
  if (p.second.length < 2) throw new Error("اكتب الاسم الثاني.");
  if (!p.gender) throw new Error("اختر: ذكر أو أنثى.");
  if (!form.querySelector("[name=birth]").validity.valid) throw new Error("تاريخ الميلاد غير صحيح.");
  return {...p, name: [p.first, p.second, p.last].filter(Boolean).join(" ")};
}
function checkNewPass(pass, again) {
  if (pass.length < 6) throw new Error("كلمة السر 6 أحرف على الأقل.");
  if (!/[A-Za-z\u0600-\u06FF]/.test(pass) || !/\d/.test(pass)) throw new Error("يجب أن تشمل كلمة السر حروفًا وأرقامًا.");
  if (pass !== again) throw new Error("كلمتا السر غير متطابقتين.");
}

function viewLogin(message) {
  card(`${LOGO}
    <h2 id="login-title">مرحبًا بك في بيت الهنا</h2>
    <p class="lg-sub">سجّل الدخول بالبريد الإلكتروني وكلمة السر.</p>
    <form class="bh-form" data-bh="login" novalidate>
      <label>البريد الإلكتروني<input name="who" type="email" autocomplete="username" dir="ltr" required></label>
      <label>كلمة السر<input name="pass" type="password" autocomplete="current-password" dir="ltr" required></label>
      <button type="button" class="bh-forgot" data-bh="to-reset">نسيت كلمة السر؟</button>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">تسجيل الدخول</button>
    </form>
    <div class="bh-links"><button type="button" data-bh="to-signup">إنشاء حساب جديد</button></div>`);
}

/* لينك فاتورة الكاشير (?join=): العميل يكمّل تسجيله ونقاط مشترياته تتنقل لحسابه */
const JOIN_KEY = "bh-join";
let join = null;
const joinToken = () => { try { return localStorage.getItem(JOIN_KEY) || ""; } catch { return ""; } };
const joinDone = () => { join = null; try { localStorage.removeItem(JOIN_KEY); } catch {} };
/* رمز العميل (?m=) والكود القديم (?c=): من بره الرمز بيفتح الموقع بس، فبنمسحهم من العنوان من غير أي بيانات.
   الرمز بيتقري من جوه الكاشير بس */
{
  const q = new URLSearchParams(location.search), t = q.get("join");
  if (t || q.has("c") || q.has("m")) {
    if (/^[0-9a-f]{32}$/.test(t)) try { localStorage.setItem(JOIN_KEY, t); } catch {}
    ["join", "c", "m"].forEach(k => q.delete(k));
    history.replaceState(history.state, "", location.pathname + (q.size ? "?" + q : "") + location.hash);
  }
}
async function claimJoin(token = joinToken()) {
  if (!token || !db.signedIn()) return;
  try {
    const got = await db.rpc("site_link_claim", {p_token: token});
    joinDone();
    if (Number(got?.points) > 0) toast(`أُضيفت ${new Intl.NumberFormat("en-US").format(Math.round(got.points))} نقطة إلى حسابك 🎁`);
  } catch (e) {
    /* رابط منتهي أو مستخدم: لا نعيد المحاولة. أما انقطاع الاتصال فنحتفظ بالرابط */
    if (e.status) { joinDone(); if (/[\u0600-\u06FF]/.test(e.message)) toast(e.message); }
  }
}
const joinNote = () => join ? `<p class="bh-join">🎁 لديك <b>${new Intl.NumberFormat("en-US").format(Math.round(Number(join.points) || 0))} نقطة</b>${Number(join.cashback) > 0 ? ` و<b>${money(join.cashback)}</b> كاش باك` : ""} من مشترياتك في الفرع. أكمل تسجيلك لتُضاف إلى حسابك.</p>` : "";

function viewSignup(message) {
  const [first = "", second = "", ...rest] = String(join?.name || "").trim().split(/\s+/);
  card(`${LOGO}
    <h2 id="login-title">${join ? "أكمل تسجيل حسابك" : "إنشاء حساب جديد"}</h2>${joinNote()}
    <form class="bh-form" data-bh="signup" novalidate>${personFields(join ? {first, second, last: rest.join(" ")} : {})}
      <label>البريد الإلكتروني<input name="email" type="email" autocomplete="email" dir="ltr" required></label>
      <label>رقم الهاتف<input name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01XXXXXXXXX" dir="ltr" maxlength="14" value="${esc(join?.phone)}" required></label>
      <label>العنوان<input name="address" autocomplete="street-address" required></label>
      <label><span>كلمة السر <small>(${PASS_HINT})</small></span><input name="pass" type="password" autocomplete="new-password" dir="ltr" required></label>
      <label>تأكيد كلمة السر<input name="pass2" type="password" autocomplete="new-password" dir="ltr" required></label>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">إنشاء الحساب</button>
    </form>
    <div class="bh-links"><button type="button" data-bh="to-login">لدي حساب بالفعل</button></div>`);
}

function viewReset(message) {
  card(`${LOGO}
    <h2 id="login-title">استعادة كلمة السر</h2>
    <p class="lg-sub">اكتب بريدك الإلكتروني، وسنرسل إليك رابطًا لتغيير كلمة السر.</p>
    <form class="bh-form" data-bh="reset" novalidate>
      <label>البريد الإلكتروني<input name="who" type="email" autocomplete="email" dir="ltr" required></label>
      <p class="lg-err" role="alert">${esc(message || "")}</p>
      <button type="submit" class="cta-honey lg-go">إرسال الرابط</button>
    </form>
    <div class="bh-links"><button type="button" data-bh="to-login">العودة إلى تسجيل الدخول</button></div>`);
}

/* بتفتح لما العميل يدوس رابط "تغيير كلمة السر" اللي في الإيميل */
function viewNewPass() {
  card(`${LOGO}
    <h2 id="login-title">كلمة سر جديدة</h2>
    <form class="bh-form" data-bh="newpass" novalidate>
      <label><span>كلمة السر الجديدة <small>(${PASS_HINT})</small></span><input name="pass" type="password" autocomplete="new-password" dir="ltr" required></label>
      <label>تأكيد كلمة السر<input name="pass2" type="password" autocomplete="new-password" dir="ltr" required></label>
      <p class="lg-err" role="alert"></p>
      <button type="submit" class="cta-honey lg-go">حفظ كلمة السر</button>
    </form>`);
}

/* بيانات التسجيل بتتكتب أول دخول بس، عشان ماترجّعش القديم فوق اللي العميل عدّله */
async function firstSync() {
  if (await db.account()) return;
  const u = await db.user(), m = u?.user_metadata || {};
  await db.syncProfile({name: m.name, first: m.first, second: m.second, last: m.last, birth: m.birth, phone: m.phone, gender: m.gender, address: m.address, governorate: m.governorate, email: u?.email});
  /* رسالة التأكيد ممكن تتفتح في متصفح تاني، فالرابط محفوظ مع بيانات التسجيل كمان */
  if (m.join) await claimJoin(m.join);
}

/* ---------- الحساب ---------- */
async function viewAccount() {
  card(`<h2 id="login-title">حسابك</h2><p class="lg-sub">جارٍ التحميل…</p>`);
  try {
    profile = await db.account();
  } catch (e) {
    profile = null;
  }
  if (!profile) {
    viewLogin("تعذر العثور على بيانات الحساب، سجّل الدخول مرة أخرى.");
    return;
  }
  const points = Number(profile.points_lifetime) || 0;
  const balance = Number(profile.cashback_balance) || 0;
  /* عمولة كود العميل: المتاح في commission_balance، واللي لسه بيتحصّل في commission_pending */
  const commission = Number(profile.commission_balance) || 0;
  const commissionPending = Number(profile.commission_pending) || 0;
  card(`
    <h2 id="login-title">مرحبًا ${esc(profile.name || "")}</h2>
    <p class="lg-sub" dir="ltr">${esc(profile.phone || profile.email || "")}</p>
    <div class="bh-stats">
      <div><b>${money(balance)}</b><span>كاش باك متاح</span></div>
      <div><b>${new Intl.NumberFormat("en-US").format(points)}</b><span>نقطة</span></div>
      ${commission > 0 || commissionPending > 0 ? `<div><b>${money(commission)}</b><span>عمولة كودك</span></div>` : ""}
    </div>
    <div id="bh-mycard"></div>
    ${commissionPending > 0 ? `<p class="bh-hint">قيد التحصيل: ${money(commissionPending)} — تصبح متاحة بعد تسليم الطلب.</p>` : ""}
    <div class="bh-actions">
      <button type="button" class="cta-honey" data-bh="orders">طلباتي</button>
      <button type="button" class="bh-ghost" data-bh="edit">تعديل بياناتي</button>
      <button type="button" class="bh-ghost" data-bh="out">تسجيل الخروج</button>
    </div>`);
  paintButton();
  showMyCard(dlg.querySelector("#bh-mycard"));
}

/* ---------- بطاقتي: المستوى وكود الخصم ورمز QR ---------- */
const CARD_URL = "https://beit-elhana-live.vercel.app/?m=";
const QR_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM20 14h-2.5M14 20h.01"/></svg>`;
const pct = v => Math.round((Number(v) || 0) * 1000) / 10 + "%";
const sameCode = (a, b) => !!a && String(a).trim().toUpperCase() === String(b || "").trim().toUpperCase();
/* null لو مش داخل، أو القاعدة لسه من غير الدالة: الصفحة تفضل زي ما هي */
async function loadMyCard() {
  if (!db.signedIn()) return null;
  try {
    const card = await db.rpc("site_my_card");
    return card?.code ? card : null;
  } catch { return null; }
}

async function showMyCard(host) {
  const c = await loadMyCard();
  if (!c || !host.isConnected) return;
  /* النسبة الصفر مابتتعرضش */
  const rates = [["خصمك بكودك", c.own_pct], ["خصم من يستخدم كودك", c.buyer_pct], ["عمولتك من شرائه", c.commission_pct]].filter(([, v]) => Number(v) > 0);
  /* من غير رمز (القاعدة لسه القديمة) البطاقة بتظهر بالكود بس */
  const token = /^[0-9a-f]{32}$/.test(c.qr_token || "") ? c.qr_token : "";
  const period = Number(c.window_days) === 180 || !c.window_days ? "آخر 6 أشهر" : "آخر " + Number(c.window_days) + " يومًا";
  host.innerHTML = `<section class="bh-mc" aria-labelledby="bh-mc-title">
    <h3 id="bh-mc-title">بطاقتي</h3>
    <p class="bh-mc-who"><b>${esc(c.name || profile?.name || "")}</b>${c.level ? `<span>${esc(c.level)}</span>` : ""}</p>
    <p class="bh-hint">مشترياتك في ${period}: <b>${money(c.spent)}</b></p>
    ${c.next ? `<p class="bh-hint">باقي <b>${money(c.next.left)}</b> للوصول إلى مستوى ${esc(c.next.name)}.</p>` : c.next === null ? `<p class="bh-hint">أنت في أعلى مستوى.</p>` : ""}
    ${rates.length ? `<dl class="bh-mc-rates">${rates.map(([k, v]) => `<div><dt>${k}</dt><dd>${pct(v)}</dd></div>`).join("")}</dl>` : ""}
    ${token ? `<button type="button" class="bh-mc-show" data-mc="qr" aria-expanded="false" aria-controls="bh-mc-panel">${QR_ICON}<span>إظهار الرمز</span></button>
    <div class="bh-mc-panel" id="bh-mc-panel" hidden><p class="bh-hint">هذا الرمز <b>يُقدَّم للكاشير</b> في الفرع لتُضاف الفاتورة إلى حسابك.</p></div>` : ""}
    <p class="bh-mc-code"><bdi dir="ltr">${esc(c.code)}</bdi><button type="button" data-mc="copy">نسخ الكود</button></p>
    ${token ? `<button type="button" class="bh-ghost" data-mc="share">حفظ البطاقة كصورة أو مشاركتها</button>` : ""}
  </section>`;
  /* النافذة فوق الرسالة السريعة، فالتأكيد بيظهر على الزرار نفسه */
  host.querySelector("[data-mc=copy]").addEventListener("click", async event => {
    const button = event.currentTarget;
    try { await navigator.clipboard.writeText(c.code); button.textContent = "تم النسخ ✓"; }
    catch { button.textContent = "تعذر النسخ، انقل الكود يدويًا"; }
  });
  if (!token) return;
  /* الرمز ما يتحمّلش ولا يترسم إلا بعد ضغطة من العميل */
  const url = CARD_URL + token, show = host.querySelector("[data-mc=qr]"), panel = host.querySelector(".bh-mc-panel");
  const share = host.querySelector("[data-mc=share]");
  let file = null, making = null;
  const make = () => making ??= window.bhQr()
    .then(async qr => file = new File([await cardImage(c, qr, url)], "beit-elhana-card-" + c.code + ".png", {type: "image/png"}))
    .catch(e => { making = null; throw e; });
  show.addEventListener("click", async () => {
    const open = panel.hidden, text = show.querySelector("span");
    panel.hidden = !open;
    show.setAttribute("aria-expanded", open);
    text.textContent = open ? "إخفاء الرمز" : "إظهار الرمز";
    if (!open || panel.querySelector("canvas")) return;
    try {
      const qr = await window.bhQr();
      if (panel.querySelector("canvas")) return;
      const canvas = document.createElement("canvas");
      canvas.className = "bh-mc-qr"; canvas.width = canvas.height = 360;
      canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "رمز QR لحسابك");
      qr(canvas.getContext("2d"), url, 0, 0, canvas.width);
      panel.prepend(canvas);
      panel.scrollIntoView({block: "nearest"});
      make().catch(() => {}); /* تجهيز صورة المشاركة من بدري */
    } catch { text.textContent = "تعذر إظهار الرمز، حاول مرة أخرى"; panel.hidden = true; show.setAttribute("aria-expanded", "false"); }
  });
  share.addEventListener("click", async () => {
    if (share.disabled) return;
    share.disabled = true;
    try {
      const f = file || await make();
      if (navigator.canShare?.({files: [f]})) {
        try { await navigator.share({files: [f], title: "بطاقتي في بيت الهنا"}); return; }
        catch (e) {
          if (e.name === "AbortError") return;
          /* بعض المتصفحات بترفض المشاركة لو التجهيز أخّرها، والضغطة التانية بتشتغل */
          if (e.name === "NotAllowedError" && !share.dataset.again) { share.dataset.again = "1"; share.textContent = "البطاقة جاهزة، اضغط مرة أخرى"; return; }
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(f); a.download = f.name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      share.textContent = "تم حفظ البطاقة ✓";
    } catch { share.textContent = "تعذر تجهيز البطاقة، حاول مرة أخرى"; }
    finally { share.disabled = false; }
  });
}

/* صورة البطاقة للمشاركة: الاسم الأول والمستوى والرمز والكود بس، من غير مشتريات ولا عمولة */
async function cardImage(c, qr, url) {
  const family = getComputedStyle(document.body).fontFamily;
  await Promise.all([600, 700].map(w => document.fonts.load(`${w} 40px ${family}`, "بيت 12").catch(() => {})));
  const cv = document.createElement("canvas"), x = cv.getContext("2d");
  cv.width = 1080; cv.height = 1350;
  const text = (s, y, size, color = "#07292A") => {
    x.font = `700 ${size}px ${family}`; x.fillStyle = color; x.textAlign = "center"; x.direction = "rtl";
    x.fillText(s, 540, y, 980);
  };
  x.fillStyle = "#fff"; x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = "#0F3D3E"; x.fillRect(0, 0, 1080, 230);
  x.fillStyle = "#C9822F"; x.fillRect(0, 230, 1080, 10);
  text("بيت الهنا", 140, 76, "#fff");
  const first = String(c.name || "").trim().split(/\s+/)[0];
  text("كود " + first + (c.level ? " · " + c.level : ""), 340, 48);
  qr(x, url, 240, 390, 600);
  x.direction = "ltr"; x.font = `700 88px ${family}`; x.fillStyle = "#0F3D3E"; x.textAlign = "center";
  x.fillText(c.code, 540, 1100);
  if (Number(c.buyer_pct) > 0) text("خصم " + pct(c.buyer_pct) + " عند استخدام الكود", 1200, 44, "#7E4A12");
  text("الرمز يُقدَّم للكاشير، والكود يُكتب في خانة كود الخصم", 1280, 34, "#546E6B");
  return new Promise((ok, fail) => cv.toBlob(b => b ? ok(b) : fail(new Error("image")), "image/png"));
}

function viewEdit(message) {
  const [first = "", second = "", ...rest] = String(profile?.name || "").split(/\s+/);
  const p = profile?.first_name ? {first: profile.first_name, second: profile.second_name, last: profile.last_name} : {first, second, last: rest.join(" ")};
  card(`
    <h2 id="login-title">بياناتك</h2>
    <form class="bh-form" data-bh="save" novalidate>${personFields({...p, gender: profile?.gender, birth: profile?.birth_date})}
      <label>رقم الهاتف<input name="phone" dir="ltr" value="${esc(profile?.phone || "")}"></label>
      <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" value="${esc(profile?.email || "")}"></label>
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
  if (!quiet) card(`<h2 id="login-title">طلباتي</h2><p class="lg-sub">جارٍ تحميل طلباتك…</p>`);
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
    card(`<h2 id="login-title">طلباتي</h2><p class="lg-sub">لا توجد طلبات حتى الآن. سيظهر طلبك الأول هنا.</p><div class="bh-links"><button type="button" data-bh="account">رجوع</button></div>`);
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
      <footer><span>${money(o.total)}</span><button type="button" class="bh-inv" data-invoice="view" data-order="${esc(o.order_no)}">الفاتورة</button><button type="button" data-bh="reorder" data-order="${esc(o.order_no)}">إعادة الطلب</button></footer>
    </article>`;
  }).join("");
  card(`<h2 id="login-title">طلباتي</h2><p class="bh-hint">تتحدّث الحالة تلقائيًا.</p><div class="bh-orders" data-orders-view aria-live="polite">${list}</div>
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
    card(`<h2 id="login-title">إعادة الطلب</h2><p class="lg-sub">منتجات هذا الطلب غير متاحة حاليًا.</p><div class="bh-links"><button type="button" data-bh="orders">رجوع</button></div>`);
    return;
  }
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  const note = missing.length ? `<p class="bh-hint">غير متاح حاليًا ولم يُضف: ${esc(missing.join("، "))}</p>` : "";
  card(`<h2 id="login-title">إعادة الطلب</h2><p class="lg-sub">أُضيفت ${added} قطعة إلى سلتك.</p>${note}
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
    box.innerHTML = `<label for="bh-cb-use">استخدم الكاش باك (متاح <b id="bh-cb-bal">0</b> ج.م.)</label>
      <input id="bh-cb-use" type="number" min="0" step="1" value="0" inputmode="numeric">
      <p class="bh-hint">الحد الأقصى 20% من الطلب.</p>`;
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

/* الأرقام العربية والمسافات من الكتابة أو اللصق */
const cleanCode = v => window.bhLatinDigits(v).replace(/\s/g, "").toUpperCase();

async function checkCode(raw) {
  const code = cleanCode(raw);
  const had = !!codeInfo;
  codeInfo = null;
  if (had) renderCart();
  if (!code) { codeMsg(""); try { localStorage.removeItem(CODE_KEY); } catch {} return; }
  /* الكود 8 خانات: الناقص مابيتسألش عنه، عشان الكتابة على مهل ماتتحسبش محاولات */
  if (code.length !== 8) { codeMsg("الكود من 8 خانات.", code.length > 8); try { localStorage.removeItem(CODE_KEY); } catch {} return; }
  codeMsg("جارٍ التحقق من الكود…");
  try {
    const [info, mine] = await Promise.all([db.rpc("app_code_public", {p_code: code}, {anon: !db.signedIn()}), loadMyCard()]);
    if (!info || !info.found) {
      codeMsg("الكود غير صحيح. تأكد منه وحاول مرة أخرى.", true);
      try { localStorage.removeItem(CODE_KEY); } catch {}
      return;
    }
    /* صاحب الكود بيستخدم كوده: خصم مستواه ومن غير عمولة. القاعدة هي اللي بتحسب وقت تأكيد الطلب */
    const own = sameCode(mine?.code, code);
    codeInfo = own ? {code, ...info, buyer_pct: mine.own_pct, commission_pct: 0} : {code, ...info};
    renderCart();
    const off = Number(codeInfo.buyer_pct) > 0 ? " · خصم " + pct(codeInfo.buyer_pct) + " على الطلب" : "";
    codeMsg(own ? "كودك الخاص" + (mine.level ? " · " + mine.level : "") + off : "كود " + code + (info.owner_level ? " · " + info.owner_level : "") + off, false);
    try { localStorage.setItem(CODE_KEY, code); } catch {}
  } catch (e) {
    codeMsg(e.code === "BH429" ? e.message : "تعذر التحقق من الكود الآن، حاول مرة أخرى.", true);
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

/* الدخول أو الخروج بيغيّر الخصم (كودك أو كود غيرك)، فبنراجع الكود المكتوب */
let wasSignedIn = db.signedIn();
window.addEventListener("bh-session", () => {
  if (db.signedIn() === wasSignedIn) return;
  wasSignedIn = db.signedIn();
  if (codeInput()?.value) checkCode(codeInput().value);
});

document.addEventListener("input", event => {
  if (event.target && event.target.id === "ck-code") {
    clearTimeout(codeInput()._t);
    codeInput()._t = setTimeout(() => checkCode(event.target.value), 500);
  }
});

function prefillCode() {
  const el = codeInput();
  if (!el || el.value) return;
  let saved = null;
  try { saved = localStorage.getItem(CODE_KEY); } catch {}
  const code = (saved || "").trim();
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
    box.innerHTML = `<p><b>سجّل الدخول</b> لمتابعة طلبك حتى التسليم.</p>
      <button type="button" data-ck="login">تسجيل الدخول</button><button type="button" data-ck="signup">حساب جديد</button>`;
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
  if (!/^01[0125]\d{8}$/.test(phone)) return orderError("يجب أن يتكوّن رقم الموبايل من 11 رقمًا ويبدأ بـ 010 أو 011 أو 012 أو 015.");
  if (address.length < 8) return orderError("اكتب العنوان بالتفصيل.");
  if (!zone) return orderError("اختر منطقة التوصيل.");
  orderError("");

  const cart = readCart();
  const keys = Object.keys(cart).filter(k => cart[k] > 0);
  if (!keys.length) return orderError("السلة فارغة.");

  const place = document.getElementById("bh-place-order");
  const original = place.innerHTML;
  place.disabled = true;
  place.innerHTML = `<span>جارٍ تأكيد طلبك…</span>`;
  try {
    const products = await loadProducts();
    const bySku = new Map(products.map(p => [p.site_sku, p]));
    const byCode = new Map(products.map(p => [String(p.code), p]));
    const items = [];
    for (const k of keys) {
      const p = bySku.get(k) || byCode.get(String(k));
      if (!p) throw new Error("في سلتك منتج غير متوفر في المتجر، احذفه وحاول مرة أخرى.");
      if (!p.in_stock) throw new Error(p.name + " نفد من المخزون حاليًا، احذفه من السلة.");
      if (!(Number(p.price) > 0)) throw new Error(p.name + " ليس له سعر معتمد، احذفه من السلة أو تواصل معنا.");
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
    const code = cleanCode(document.getElementById("ck-code")?.value);
    if (code && result && result.order_id) {
      try {
        const applied = await db.rpc("app_site_apply_code", {p_order: result.order_id, p_code: code}, {anon: !db.signedIn()});
        if (applied && applied.applied) {
          result.discount = Number(applied.buyer_discount) || 0;
          result.total = Math.max(0, Number(result.total) - result.discount);
          result.codeUsed = code;
        } else if (applied && applied.reason === "not_found") {
          result.codeNote = "الكود غير صحيح، وسُجّل الطلب دون خصم.";
        }
      } catch (e) {
        result.codeNote = "سُجّل الطلب، لكن الكود يحتاج إلى مراجعة من الفريق.";
      }
    }
    if (quiz) window.quizUsed?.();
    showPlaced(result, draft);
  } catch (e) {
    orderError(e.message || "حدثت مشكلة، حاول مرة أخرى.");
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
      ${Number(result.discount) > 0 ? `<div><dt>خصم كود <bdi dir="ltr">${esc(result.codeUsed || "")}</bdi></dt><dd>− ${money(result.discount)}</dd></div>` : ""}
      ${result.codeNote ? `<div><dt>كود الخصم</dt><dd>${esc(result.codeNote)}</dd></div>` : ""}
      <div class="bh-done-total"><dt>الإجمالي</dt><dd>${money(result.total)}</dd></div>
    </dl>
    <p class="bh-hint">سنتصل بك على ${esc(db.norm(document.getElementById("ck-phone")?.value || ""))} لتأكيد الموعد. الدفع نقدًا عند الاستلام.</p>
    <div class="inv-box"><p><b>عرض الفاتورة</b><small>صورة أو PDF</small></p><button type="button" data-invoice="view">معاينة</button><button type="button" data-invoice="pdf">تحميل</button></div>
    ${db.signedIn() ? `<button type="button" class="cta-honey" data-bh-done="track">تابع طلبك</button>
    <button type="button" class="bh-ghost" data-bh-done="finish">العودة إلى المتجر</button>` : `<p class="bh-hint">احتفظ برقم الطلب. المتابعة من الموقع متاحة لمن طلب وهو مسجّل الدخول.</p>
    <button type="button" class="cta-honey" data-bh-done="finish">حسنًا</button>`}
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

const sent = (title, html) => card(`${LOGO}<h2 id="login-title">${title}</h2><p class="lg-sub" role="status">${html}</p><div class="bh-links"><button type="button" data-bh="to-login">العودة إلى تسجيل الدخول</button></div>`);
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
      if (!db.isEmail(who)) throw new Error("اكتب بريدًا إلكترونيًا صحيحًا.");
      if (!pass) throw new Error("اكتب كلمة السر.");
      await db.signIn(who, pass);
      await firstSync();
      await afterLogin();
    } else if (kind === "signup") {
      const f = name => form.querySelector("[name=" + name + "]").value.trim();
      const person = readPerson(form), email = f("email"), phone = db.norm(f("phone")), address = f("address");
      if (!db.isEmail(email)) throw new Error("اكتب بريدًا إلكترونيًا صحيحًا.");
      if (!/^01[0125]\d{8}$/.test(phone)) throw new Error("رقم الهاتف 11 رقمًا، ويبدأ بـ 010 أو 011 أو 012 أو 015.");
      if (address.length < 8) throw new Error("اكتب العنوان بالتفصيل.");
      checkNewPass(pass, form.querySelector("[name=pass2]").value);
      const res = await db.signUp(email, pass, {...person, phone, email, address, join: joinToken()});
      if (res.confirmed) await afterLogin();
      else sent("تأكيد البريد الإلكتروني", `أرسلنا رسالة تأكيد إلى <bdi>${esc(res.email)}</bdi>. افتحها واضغط على الرابط لتفعيل حسابك.`);
    } else if (kind === "reset") {
      await db.recover(who);
      sent("تحقق من بريدك", "إذا كان هذا البريد مسجلًا لدينا، فستصلك رسالة بها رابط لتغيير كلمة السر.");
    } else if (kind === "newpass") {
      checkNewPass(pass, form.querySelector("[name=pass2]").value);
      await db.setPassword(pass);
      await firstSync();
      await viewAccount();
      toast("تم تغيير كلمة السر");
    } else if (kind === "save") {
      const data = Object.fromEntries(new FormData(form).entries());
      await db.syncProfile({...data, ...readPerson(form)});
      await viewAccount();
    }
  } catch (e) {
    const m = String(e.message);
    fail(/already registered|exists/i.test(m) ? "هذا البريد مسجل بالفعل، سجّل الدخول أو استعد كلمة السر." :
      /invalid login|invalid credentials/i.test(m) ? "البريد الإلكتروني أو كلمة السر غير صحيحة." :
      /email not confirmed/i.test(m) ? "يجب تأكيد بريدك أولًا من الرسالة التي أرسلناها إليك." :
      /rate limit|too many|security purposes/i.test(m) ? "أُرسلت رسائل كثيرة. حاول مرة أخرى بعد قليل." :
      /not authorized|sending .*email/i.test(m) ? "تعذر إرسال الرسالة الآن. تواصل معنا عبر واتساب." :
      /different from the old/i.test(m) ? "اختر كلمة سر مختلفة عن القديمة." :
      /[\u0600-\u06FF]/.test(m) ? m : "حدث خطأ. حاول مرة أخرى.");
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
  await claimJoin();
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
  fbBox.innerHTML = `<form novalidate><label for="fb-text">اكتب شكواك أو اقتراحك، وسيصل إلى الإدارة مباشرة</label>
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
  if (text.length < 5) { err.textContent = "اكتب رسالتك أولًا."; return; }
  err.textContent = "";
  if (!db.signedIn()) { dlg.showModal(); viewLogin(); sendAfterLogin = true; return; }
  go.disabled = true;
  try {
    await db.rpc("site_send_feedback", {p_message: text});
    try { sessionStorage.removeItem(FB_KEY); } catch {}
    fbBox.innerHTML = `<p class="fb-ok" role="status" tabindex="-1"><b>وصلتنا رسالتك 💚</b> شكرًا لأنك كتبت لنا، ستراجعها الإدارة.</p>`;
    fbBox.firstElementChild.focus({preventScroll: true});
  } catch (e) {
    err.textContent = /[\u0600-\u06FF]/.test(e.message) && !/site_send_feedback/.test(e.message) ? e.message : "لم تُرسل الرسالة. حاول مرة أخرى، أو تواصل معنا عبر واتساب.";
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
  const link = db.emailLink();
  if (link) {
    /* الراوتر بيقفل النوافذ أول ما الصفحة تفتح، فبنستناه */
    if (document.readyState !== "complete") await new Promise(done => window.addEventListener("load", done, {once: true}));
    dlg.showModal();
    if (link.type === "recovery") viewNewPass();
    else if (link.type === "error") viewReset("انتهت صلاحية الرابط. اطلب رابطًا جديدًا.");
    else { try { await firstSync(); } catch {} await claimJoin(); await viewAccount(); }
  } else if (joinToken()) {
    try {
      if (db.signedIn() && await db.token()) { await claimJoin(); profile = await db.account(); }
      else {
        const info = await db.rpc("site_link_info", {p_token: joinToken()}, {anon: true});
        if (info?.ok) {
          join = info;
          if (document.readyState !== "complete") await new Promise(done => window.addEventListener("load", done, {once: true}));
          if (!dlg.open) dlg.showModal();
          viewSignup();
        } else joinDone();
      }
    } catch {}
  }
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
