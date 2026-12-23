/* وضع تعديل الموقع — قلم جنب كل جزء، وتعديل في نفس الصفحة، ومسودة قبل النشر.
   بيفتح من الكاشير على /index.html?edit=1 ومش بيظهر لحد عنده حساب إدارة. */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const SESSION_KEY = "bh-session-v1";
const BUCKET = "site-media";
const params = new URLSearchParams(location.search);
if (params.get("edit") !== "1") return;


const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* عميل داخل المتجر على نفس الجهاز: دخول الإدارة بيتحفظ للنافذة دي بس (side) وحساب العميل يفضل زي ما هو */
const SIDE_KEY = "bh-edit-session-v1";
const read = (store, key) => { try { return JSON.parse(store().getItem(key) || "null"); } catch { return null; } };
const write = (store, key, v) => { try { v ? store().setItem(key, JSON.stringify(v)) : store().removeItem(key); } catch {} };
const local = () => localStorage, tab = () => sessionStorage;
let session = read(tab, SIDE_KEY), side = !!session;
if (!side) session = read(local, SESSION_KEY);
const keepSession = next => { session = next || null; write(side ? tab : local, side ? SIDE_KEY : SESSION_KEY, session); if (!session) side = false; };

/* ---------- الدخول من الكاشير ----------
   الكاشير بيفتح الصفحة دي بـ window.open، وإحنا بنطلب منه تصريح بالرسايل: access_token ووقت انتهائه بس.
   التصريح بيتحفظ للنافذة دي بس، وقبل ما يخلص بنطلب غيره. مفيش أي حاجة بتتكتب في اللينك. */
const GRANT_KEY = "bh-edit-grant-v1";
const POS_ORIGINS = [...new Set(["https://beit-elhana-pos.vercel.app", location.origin])];   /* نفس العنوان: لما الكاشير يبقى على /pos */
let grant = read(tab, GRANT_KEY), viaGrant = false, asking = null, renewTimer = 0;
const alive = g => !!g && !!g.access_token && Date.now() < g.expires_at - 60000;
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
function keepGrant(next) {
  grant = next || null;
  write(tab, GRANT_KEY, grant);
  clearTimeout(renewTimer);
  if (grant) renewTimer = setTimeout(askCashier, Math.max(5000, grant.expires_at - Date.now() - 58000));
}
/* true لو وصل تصريح جديد. ready بتتبعت كذا مرة لأن الكاشير ممكن يكون لسه بيحمّل */
function askCashier() {
  if (asking) return asking;
  if (!window.opener || window.opener.closed) return Promise.resolve(false);
  return asking = new Promise(done => {
    const n = newId(), pos = window.opener, end = Date.now() + 5000;
    const stop = ok => { clearInterval(timer); removeEventListener("message", onMsg); asking = null; done(ok); };
    const onMsg = e => {
      const d = e.data;
      if (e.source !== pos || !POS_ORIGINS.includes(e.origin) || !d || d.n !== n) return;
      if (d.t === "bh-edit-no") return stop(false);
      if (d.t !== "bh-edit-token" || typeof d.access_token !== "string" || !Number.isFinite(d.expires_at) || typeof d.k !== "string") return;
      keepGrant({access_token: d.access_token, expires_at: d.expires_at, k: d.k});
      stop(true);
    };
    const ready = () => {
      if (pos.closed || Date.now() > end) return stop(false);
      POS_ORIGINS.forEach(o => { try { pos.postMessage({t: "bh-edit-ready", n, k: grant?.k || ""}, o); } catch {} });
    };
    const timer = setInterval(ready, 500);
    addEventListener("message", onMsg);
    ready();
  });
}
/* خروج من الكاشير = التصريح بيقف هنا كمان */
addEventListener("message", e => {
  if (grant && e.source === window.opener && POS_ORIGINS.includes(e.origin) && e.data?.t === "bh-edit-end" && e.data.k === grant.k) keepGrant(null);
});

async function token() {
  if (grant) {
    if (alive(grant) || await askCashier()) return grant.access_token;
    if (grant && Date.now() < grant.expires_at - 5000) return grant.access_token;
    keepGrant(null);
  }
  /* داخلين بالكاشير: الجلسة اللي هنا بتاعة عميل المتجر، مابنلمسهاش ولا بنجددها */
  if (viaGrant || !session) return null;
  if (session.expires_at && Date.now() < session.expires_at - 60000) return session.access_token;
  if (!session.refresh_token) { keepSession(null); return null; }
  const res = await fetch(URL + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST", headers: {apikey: KEY, "Content-Type": "application/json"},
    body: JSON.stringify({refresh_token: session.refresh_token})
  });
  /* مانمسحش الجلسة على عطل مؤقت: ممكن تكون جلسة عميل داخل المتجر */
  if (!res.ok) { if ([400, 401, 403].includes(res.status)) keepSession(null); return null; }
  const d = await res.json();
  keepSession({...session, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000});
  return session.access_token;
}

/* وضع التعديل مفتوح والدخول خلص: شاشة الدخول بتظهر فوق التعديل المكتوب، وبعدها نفس الحفظ بيكمّل */
let editing = false, again = null;
const relogin = () => again ||= new Promise((ok, no) =>
  loginBox(ok, "الدخول خلص. ادخل تاني عشان تكمّل، والكلام اللي كتبته لسه موجود.", () => no(new Error("ما اتحفظش. ادخل تاني وبعدها احفظ، والكلام لسه موجود.")))).finally(() => { again = null; });

async function send(path, init = {}) {
  for (let i = 0; ; i++) {
    let t = await token();
    if (editing && !t) { await relogin(); t = await token(); }
    const headers = {apikey: KEY, "Content-Type": "application/json", ...init.headers};
    if (t) headers.Authorization = "Bearer " + t;
    const res = await fetch(URL + path, {...init, headers});
    if (res.status !== 401 || !grant || i > 1) return res;
    if (i || !await askCashier()) keepGrant(null);
  }
}

async function api(path, {method = "GET", body, prefer} = {}) {
  const res = await send(path, {method, headers: prefer ? {Prefer: prefer} : {}, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error((data && (data.message || data.msg || data.error_description || data.hint)) || ("خطأ " + res.status));
  return data;
}

async function signIn(email, password) {
  const res = await fetch(URL + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: {apikey: KEY, "Content-Type": "application/json"},
    body: JSON.stringify({email, password})
  });
  const d = await res.json();
  if (!res.ok) throw new Error(d.error_description || d.msg || "الإيميل أو كلمة السر غلط");
  return {access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, email};
}

/* ---------- أدوات الواجهة ---------- */
function make(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
}
const button = (cls, label, onclick) => { const b = make("button", cls); b.type = "button"; b.textContent = label; b.onclick = onclick; return b; };
const toNumber = text => {
  const t = latinDigits(String(text).trim());
  return /^\d{1,6}(\.\d{1,2})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
};
/* النص العادي (منتجات، وصفات، عروض، آراء) من غير علامات HTML. السيرفر بيرفضها برضه */
const plain = v => String(v ?? "").replace(/[<>]/g, "").trim();
const say = text => { const s = document.querySelector(".bh-editbar [role=status]"); if (s) s.textContent = text; };

/* سؤال تأكيد فوق أي شاشة مفتوحة */
function ask(text, yes, no = "رجوع") {
  return new Promise(done => {
    const back = document.activeElement;
    const box = make("div", "bh-ask", `<div role="alertdialog" aria-modal="true" aria-labelledby="bh-ask-t"><p id="bh-ask-t">${esc(text)}</p><div class="bh-ed-row"></div></div>`);
    const end = v => { box.remove(); back?.focus?.(); done(v); };
    const n = button("", no, () => end(false));
    box.querySelector(".bh-ed-row").append(button("danger", yes, () => end(true)), n);
    box.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); end(false); } });
    document.body.append(box);
    n.focus();
  });
}

let overlay = null, dirty = () => false;
function closeOverlay() { overlay?.remove(); overlay = null; dirty = () => false; document.documentElement.classList.remove("bh-lock"); }
async function requestClose() {
  if (overlay?.querySelector("[data-busy]")) return;
  if (dirty() && !await ask("فيه تعديل مش محفوظ. لو خرجت دلوقتي هيضيع.", "اخرج من غير حفظ", "كمّل التعديل")) return;
  closeOverlay();
}
addEventListener("beforeunload", e => { if (dirty()) e.preventDefault(); });

/* نافذة تعديل: عنوان ثابت فوق، المحتوى، وأزرار ثابتة تحت. actions: [نص، كلاس، id، دالة] والدالة بترجّع false لو النافذة تفضل مفتوحة */
function panel({title, note, body, actions, isDirty}) {
  closeOverlay();
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  overlay = make("div", "bh-editor");
  const box = make("div", "bh-editor-box", `<div class="bh-ed-head"><h3 id="bh-ed-t">${esc(title)}</h3></div><div class="bh-ed-body">${note ? `<p class="bh-note">${esc(note)}</p>` : ""}</div>
    <div class="bh-ed-foot"><p class="bh-err" id="bh-e" role="alert"></p><p class="bh-ok" role="status"></p><div class="bh-ed-row"></div></div>`);
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "bh-ed-t");
  const x = button("bh-x", "✕", requestClose); x.setAttribute("aria-label", "إغلاق");
  box.querySelector(".bh-ed-head").append(x);
  box.querySelector(".bh-ed-body").append(body);
  const err = box.querySelector("#bh-e"), ok = box.querySelector(".bh-ok"), row = box.querySelector(".bh-ed-row");
  const btns = actions.filter(Boolean).map(([label, cls, id, run]) => {
    const b = button(cls, label, async e => {
      if (e.detail > 1) return;   /* دوسة مزدوجة */
      err.textContent = ok.textContent = "";
      btns.forEach(x => { x.disabled = true; }); b.dataset.busy = "1"; b.textContent = "لحظة…";
      const mine = overlay;
      try { if (await run(ok) !== false && overlay === mine) closeOverlay(); }
      catch (ex) {
        err.textContent = ex.message;
        if (ex.field?.isConnected) { ex.field.setAttribute("aria-invalid", "true"); ex.field.focus(); ex.field.scrollIntoView({block: "center"}); }
      }
      finally { btns.forEach(x => { x.disabled = false; }); delete b.dataset.busy; b.textContent = label; }
    });
    b.id = id;
    row.append(b);
    return b;
  });
  let touched = false;
  box.addEventListener("input", e => { touched = true; e.target.removeAttribute("aria-invalid"); err.textContent = ""; });
  overlay.append(box);
  overlay.addEventListener("pointerdown", e => { if (e.target === overlay) requestClose(); });
  overlay.addEventListener("keydown", e => {
    if (e.key === "Escape") return requestClose();
    if (e.key !== "Tab") return;
    const list = [...box.querySelectorAll("button, input, textarea, select, summary")].filter(n => !n.disabled && n.offsetParent && !n.closest("[inert]"));
    const edge = e.shiftKey ? list[0] : list.at(-1);
    if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? list.at(-1) : list[0]).focus(); }
  });
  dirty = isDirty || (() => touched);
  document.body.append(overlay);
  document.documentElement.classList.add("bh-lock");
  x.focus();
  return {box, err, ok, clean: () => { touched = false; }, touch: () => { touched = true; }};
}
const wrong = (message, field) => Object.assign(new Error(message), {field});

function field(label, control, hint) {
  const l = make("label", "bh-field");
  l.append(make("span", "", esc(label)), control);
  if (hint) l.append(make("small", "", esc(hint)));
  return l;
}
function input(value = "", {type = "text", max = 120, placeholder = "", ltr, rows} = {}) {
  const n = document.createElement(rows ? "textarea" : "input");
  if (rows) n.rows = rows;
  else if (type === "price") { n.type = "text"; n.inputMode = "decimal"; }
  else n.type = type;
  if (ltr || type === "price") n.dir = "ltr";
  n.maxLength = max; n.placeholder = placeholder; n.value = value ?? "";
  return n;
}
function select(list, value) {
  const n = document.createElement("select");
  list.forEach(([v, t]) => n.add(new Option(t, v)));
  n.value = value ?? list[0]?.[0] ?? "";
  return n;
}
const stack = (...nodes) => { const d = make("div", "bh-stack"); d.append(...nodes.filter(Boolean)); return d; };

/* ---------- الصور: اختيار أو تصوير، معاينة، تصغير في الموبايل، والرفع مع الحفظ بس ---------- */
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("النوع ده مش مدعوم. اختار صورة JPG أو PNG أو WEBP.");
  if (file.size > 25 * 1048576) throw new Error("الصورة أكبر من 25 ميجا. اختار صورة أصغر.");
  let bmp;
  try { bmp = await createImageBitmap(file, {imageOrientation: "from-image"}); } catch { throw new Error("الملف ده مش صورة سليمة. جرّب صورة تانية."); }
  if (bmp.width < 200 || bmp.height < 200) throw new Error("الصورة صغيرة قوي (" + bmp.width + "×" + bmp.height + "). محتاجة 200×200 على الأقل.");
  /* بنرسمها من جديد: بتصغر، وأي بيانات مستخبية في الملف (زي المكان) بتتشال */
  const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const blobOf = (type, q) => new Promise(done => c.toBlob(done, type, q));
  const g = c.getContext("2d");
  g.drawImage(bmp, 0, 0, c.width, c.height);
  let blob = await blobOf("image/webp", .82);
  if (blob?.type !== "image/webp") { g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); blob = await blobOf("image/jpeg", .84); }
  if (blob && blob.size > 450000) blob = await blobOf(blob.type, .65);
  if (!blob) throw new Error("ماقدرناش نجهّز الصورة. جرّب تاني.");
  return blob;
}
async function upload(blob) {
  const path = "edit/" + newId() + (blob.type === "image/webp" ? ".webp" : ".jpg");
  const res = await send("/storage/v1/object/" + BUCKET + "/" + path, {method: "POST", headers: {"Content-Type": blob.type, "cache-control": "max-age=31536000"}, body: blob});
  if (!res.ok) throw new Error("الصورة ما اترفعتش. جرّب تاني. (" + res.status + ")");
  return URL + "/storage/v1/object/public/" + BUCKET + "/" + path;
}
/* src: عنوان المعاينة، value: القيمة المحفوظة (اسم صورة أو لينك) */
function imagePicker({value = null, src = "", label = "الصورة", shape = "", onchange = () => {}, removable} = {}) {
  const el = make("div", "bh-img " + shape), face = button("bh-img-face", "", () => file.click());
  let blob = null, url = value, view = src;
  const err = make("p", "bh-err"); err.setAttribute("role", "alert");
  const file = make("input"); file.type = "file"; file.accept = "image/jpeg,image/png,image/webp"; file.hidden = true;
  const cam = file.cloneNode(); cam.setAttribute("capture", "environment");
  const paint = () => {
    face.innerHTML = view ? `<img src="${esc(view)}" alt=""><span>تغيير الصورة</span>` : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-2.500h6L17 7h3v12H4z"/><circle cx="12" cy="12.800" r="3.600"/></svg><b>${esc(label)}</b><small>دوس هنا تختار صورة</small>`;
    face.setAttribute("aria-label", label + (view ? ": تغيير" : ": اختيار"));
    face.classList.toggle("is-empty", !view);
    drop.hidden = !removable || !view;
  };
  const take = async e => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    err.textContent = "";
    face.dataset.busy = "1";
    try {
      const next = await shrink(f);
      if (view.startsWith("blob:")) window.URL.revokeObjectURL(view);
      blob = next; url = null; view = window.URL.createObjectURL(blob); api.changed = true; paint();
      el.dispatchEvent(new Event("input", {bubbles: true})); onchange();
    } catch (ex) { err.textContent = ex.message; }
    finally { delete face.dataset.busy; }
  };
  file.onchange = cam.onchange = take;
  const acts = make("div", "bh-img-acts"), drop = button("", "شيل الصورة", () => { blob = null; url = null; view = ""; api.changed = true; paint(); el.dispatchEvent(new Event("input", {bubbles: true})); onchange(); });
  acts.append(button("", "اختيار صورة", () => file.click()), drop);
  if (matchMedia("(pointer: coarse)").matches) acts.insertBefore(button("", "تصوير", () => cam.click()), drop);
  el.append(face, acts, err, file, cam);
  const api = {el, face, changed: false, view: () => view, has: () => !!view,
    /* لو الحفظ وقع بعد الرفع، المحاولة التانية بتستخدم نفس الصورة */
    value: async () => { if (blob) { url = await upload(blob); blob = null; } return url; }};
  paint();
  return api;
}

/* ---------- تسجيل الدخول ---------- */
/* onCancel: دخول تاني وفيه تعديل مفتوح، فالرجوع بيقفل الشاشة دي بس */
function loginBox(onDone, notice, onCancel) {
  const box = make("div", "bh-login-box");
  box.innerHTML = `
    <h3>تعديل الموقع</h3>
    <p>ادخل بإيميل إدارة الموقع وكلمة السر، وبعدها تقدر تعدّل أي جزء في الصفحة.</p>
    <p><b>خلي بالك:</b> ده إيميل إدارة الموقع، مش اسم المستخدم بتاع الكاشير.</p>
    <label>إيميل إدارة الموقع<input type="text" dir="ltr" id="bh-l-mail" autocomplete="username"></label>
    <label>كلمة السر<input type="password" dir="ltr" id="bh-l-pass" autocomplete="current-password"></label>
    <p class="bh-err" id="bh-l-err"></p>
    <div class="bh-ed-row"><button class="primary" id="bh-l-go" type="button">دخول</button><button id="bh-l-back" type="button">${onCancel ? "رجوع للتعديل" : "رجوع للموقع"}</button></div>`;
  const login = make("div", "bh-login");
  login.appendChild(box);
  document.body.appendChild(login);
  const err = box.querySelector("#bh-l-err");
  if (notice) err.textContent = notice;
  box.querySelector("#bh-l-back").onclick = () => { if (onCancel) { login.remove(); onCancel(); } else location.href = location.pathname + location.hash; };
  const go = async () => {
    const btn = box.querySelector("#bh-l-go");
    btn.disabled = true; err.textContent = "";
    /* الجلسة الجديدة بتتحفظ بس لو طلعت من الإدارة، عشان العميل الداخل مايتخرجش */
    try {
      const next = await signIn(box.querySelector("#bh-l-mail").value.trim(), box.querySelector("#bh-l-pass").value);
      const res = await fetch(URL + "/rest/v1/site_admins?select=user_id", {headers: {apikey: KEY, Authorization: "Bearer " + next.access_token}});
      if (!res.ok) throw new Error("مشكلة في الاتصال. جرّب تاني.");
      if (!(await res.json()).length) throw new Error("الحساب ده مش من إدارة الموقع.");
      keepGrant(null); viaGrant = false;
      if (session) side = true;
      keepSession(next);
      login.remove();
      onDone();
    } catch (e) { err.textContent = e.message; btn.disabled = false; }
  };
  box.querySelector("#bh-l-go").onclick = go;
  box.querySelectorAll("input").forEach(i => i.addEventListener("keydown", e => { if (e.key === "Enter") go(); }));
  setTimeout(() => box.querySelector("#bh-l-mail").focus(), 50);
}

/* ---------- البيانات ---------- */
const data = {content: new Map(), recipes: [], cards: [], rows: [], live: new Map(), bundles: new Map(), reviews: []};
const parse = v => { try { const d = JSON.parse(v); return d && typeof d === "object" ? d : {}; } catch { return {}; } };
const isDraft = row => row?.draft !== null && row?.draft !== undefined;
const shown = row => isDraft(row) ? row.draft : row?.value;
const xData = key => parse(shown(data.content.get(key)));
const get$ = (path, fallback = []) => api(path).catch(() => fallback);
const newDraftCards = () => data.cards.filter(c => !c.active && data.rows.find(r => String(r.code) === String(c.code))?.active === false);
const newDraftRecipes = () => data.recipes.filter(r => r.draft || (r.status === "draft" && !r.published_at));

async function rpc(name, body) {
  try { return await api("/rest/v1/rpc/" + name, {method: "POST", body: body || {}}); }
  catch (ex) { throw /Could not find the function/.test(ex.message) ? new Error("تحديث القاعدة بتاع تعديل الموقع لسه ما نزلش.") : ex; }
}
async function saveContent(key, kind, label, value, publish) {
  await rpc("app_site_content_save", {p_key: key, p_kind: kind, p_label: label, p_value: value, p_publish: !!publish});
  const old = data.content.get(key);
  data.content.set(key, {key, kind, label, value: publish ? value : old?.value ?? null, draft: publish ? null : value});
  refresh();
}
/* صفوف x.* فيها خانات JSON: بنغيّر الخانات اللي اتعدلت بس */
async function saveX(key, label, patch, publish) {
  const value = JSON.stringify({...xData(key), ...patch});
  await saveContent(key, "text", label, value, publish);
  await window.bhSiteData([{key, value}], true);
}
/* إظهار/إخفاء بيتنشر على طول، ولو فيه مسودة تانية لنفس الحتة بتفضل مسودة */
async function setHidden(key, label, hidden) {
  const row = data.content.get(key), draft = isDraft(row) ? parse(row.draft) : null, live = JSON.stringify({...parse(row?.value), hidden});
  await saveContent(key, "text", label, live, true);
  if (draft) await saveContent(key, "text", label, JSON.stringify({...draft, hidden}));
  await window.bhSiteData([{key, value: JSON.stringify(xData(key))}], true);
}
const discardAction = key => isDraft(data.content.get(key)) && ["إلغاء المسودة", "", "bh-discard", async () => {
  if (!await ask("المسودة هتتمسح ويرجع الكلام المنشور.", "امسح المسودة")) return false;
  await rpc("app_site_content_discard", {p_key: key});
  dirty = () => false;
  location.reload();
}];

/* ---------- شريط الأدوات ---------- */
function toolbar() {
  const bar = make("div", "bh-editbar");
  bar.innerHTML = `<b>وضع التعديل</b><span role="status">دوس على القلم اللي جنب أي جزء</span>
    <a href="${location.pathname}?preview=1${location.hash}" target="_blank" rel="opener">معاينة نظيفة</a>
    <button type="button" data-publish-all>نشر المسودات</button>
    <button type="button" data-exit>خروج</button>`;
  bar.querySelector("[data-exit]").onclick = () => {
    /* داخل من الكاشير: التصريح بس هو اللي بيتمسح، وحساب العميل على الموقع يفضل داخل */
    if (viaGrant) keepGrant(null); else keepSession(null);
    location.href = location.pathname + location.hash;
  };
  bar.querySelector("a").onclick = e => { e.currentTarget.href = location.pathname + "?preview=1" + location.hash; };
  bar.querySelector("[data-publish-all]").onclick = openPublish;
  document.body.append(bar);
  document.body.classList.add("bh-editing");
}
function refresh() {
  const n = [...data.content.values()].filter(isDraft).length + newDraftRecipes().length + newDraftCards().length;
  const b = document.querySelector("[data-publish-all]");
  if (b) { b.textContent = n ? "نشر المسودات (" + n + ")" : "نشر المسودات"; b.classList.toggle("on", !!n); }
  scan();
}
function openPublish() {
  const list = [
    ...[...data.content.values()].filter(isDraft).map(r => ["c", r.key, r.label || r.key, "تعديل"]),
    ...newDraftRecipes().map(r => ["r", r.id, (r.draft || r).title, r.draft ? "تعديل وصفة" : "وصفة جديدة"]),
    ...newDraftCards().map(c => ["i", c.code, data.rows.find(r => String(r.code) === String(c.code)).name, c.category === "bundles" ? "عرض جديد" : "منتج جديد"])];
  const body = make("div", "bh-list");
  if (!list.length) body.append(make("p", "bh-note", "مفيش مسودات. كل اللي اتحفظ منشور."));
  list.forEach(([, , name, kind], i) => body.append(make("label", "bh-check", `<input type="checkbox" checked data-i="${i}"><span>${esc(name)}</span><small>${kind}</small>`)));
  panel({title: "نشر المسودات", note: list.length ? "المتعلّم عليه هيظهر لكل الزوار على طول." : "", body, isDirty: () => false, actions: [
    list.length && ["نشر المختار", "gold", "bh-pub-all", async () => {
      const pick = [...body.querySelectorAll("input:checked")].map(n => list[n.dataset.i]);
      if (!pick.length) throw new Error("علّم على حاجة واحدة على الأقل.");
      const of = k => pick.filter(p => p[0] === k).map(p => p[1]);
      const n = await rpc("app_site_publish", {p_content: of("c"), p_recipes: of("r"), p_items: of("i")});
      const now = new Date().toISOString();
      of("c").forEach(k => { const r = data.content.get(k); r.value = r.draft; r.draft = null; });
      data.recipes.filter(r => of("r").includes(r.id)).forEach(r => Object.assign(r, r.draft || {}, {draft: null, status: "published", published_at: now}));
      of("i").forEach(c => { data.cards.find(x => x.code === c).active = true; data.rows.find(r => String(r.code) === String(c)).active = true; });
      paintItems(); paintRecipes();
      say("اتنشر " + (n ?? pick.length));
    }], ["إلغاء", "", "bh-cancel", requestCloseAction]]});
}
const requestCloseAction = async () => { await requestCloseNow(); return false; };
/* زرار "إلغاء" نفسه مش شغل جاري */
const requestCloseNow = () => { overlay?.querySelectorAll("[data-busy]").forEach(b => { delete b.dataset.busy; }); return requestClose(); };
const cancel = ["إلغاء", "", "bh-cancel", requestCloseAction];

/* ---------- النصوص ----------
   كلمة ملونة بتتكتب *كده* أو _كده_ أو ~كده~، فمفيش HTML بيتكتب بالإيد خالص */
const MARKS = [["*", '<b class="em">', "لون غامق"], ["_", '<b class="em-a">', "لون عسلي"], ["~", '<span class="hl">', "تحديد"]];
const markOf = n => n.matches(".hl") ? "~" : n.matches(".em-a") ? "_" : n.matches("b, strong, em, .em") ? "*" : null;
/* null = النص فيه تركيب (زي شرايح الهدايا)، فكل قطعة بتتعدل في خانة لوحدها */
function toMarks(html) {
  let out = "";
  for (const n of window.bhSafeHtml(html).childNodes) {
    if (n.nodeType === 3) out += n.data.replace(/\s+/g, " ");
    else if (n.nodeName === "BR") out += "\n";
    else if (!n.children.length && markOf(n)) out += markOf(n) + n.textContent + markOf(n);
    else return null;
  }
  return out.trim();
}
const fromMarks = text => MARKS.reduce((s, [m, open]) => s.replace(new RegExp("\\" + m + "([^\\" + m + "\\n]+)\\" + m, "g"), open + "$1" + (open.startsWith("<b") ? "</b>" : "</span>")),
  esc(text.trim()).replace(/&quot;/g, '"').replace(/&#39;/g, "'")).replace(/\n/g, "<br>");

/* محرر نص واحد: خانة أو أكتر + معاينة حية بشكل الجزء نفسه */
function textEditor(html, node, id) {
  const marks = toMarks(html), el = make("div", "bh-text-ed");
  const prev = make("div", "bh-prev");
  const look = node ? node.cloneNode(false) : make("p");
  ["id", "data-edit", "data-edit-label", "data-edit-group", "data-bh-pencil", "href", "hidden"].forEach(a => look.removeAttribute(a));
  if (node) {
    let up = node; while (up && /^rgba\(0, 0, 0, 0\)|transparent$/.test(getComputedStyle(up).backgroundColor)) up = up.parentElement;
    const cs = getComputedStyle(node); look.style.fontSize = cs.fontSize; look.style.fontWeight = cs.fontWeight; prev.style.color = cs.color;
    prev.style.backgroundColor = up ? getComputedStyle(up).backgroundColor : "#fff";
    if (node.closest(".gift-offer")) { prev.classList.add("gift-offer-look"); prev.style.backgroundColor = "#07292A"; }
  }
  prev.append(look);
  let value;
  if (marks !== null) {
    const t = input(marks, {rows: marks.length > 60 ? 5 : 3, max: 2000}); t.id = id;
    value = () => { if (!t.value.trim()) throw wrong("اكتب النص الأول.", t); return fromMarks(t.value); };
    const tools = make("div", "bh-tools", "<span>علّم على كلمة ولوّنها:</span>");
    MARKS.forEach(([m, open, label]) => {
      const b = button("", "", () => {
        const [a, z] = [t.selectionStart, t.selectionEnd], word = t.value.slice(a, z).trim();
        if (!word) { t.focus(); return; }
        t.setRangeText(m + word + m, a, z, "select"); t.dispatchEvent(new Event("input", {bubbles: true})); t.focus();
      });
      b.innerHTML = open + label + (open.startsWith("<b") ? "</b>" : "</span>");
      tools.append(b);
    });
    el.append(field("النص", t), tools);
  } else {
    const holder = make("div"); holder.append(window.bhSafeHtml(html));
    const walk = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) if (walk.currentNode.data.trim()) nodes.push(walk.currentNode);
    nodes.forEach((n, i) => {
      const [, a, mid, z] = n.data.match(/^(\s*)([\s\S]*?)(\s*)$/), t = input(mid, {max: 300});
      if (!i) t.id = id;
      t.addEventListener("input", () => { n.data = a + plain(t.value) + z; });
      el.append(field("جزء " + (i + 1), t));
    });
    value = () => holder.innerHTML.replace(/&nbsp;/g, " ");
  }
  const paint = () => { try { look.replaceChildren(window.bhSafeHtml(value())); } catch { look.textContent = ""; } };
  el.addEventListener("input", paint); paint();
  el.append(make("p", "bh-cap", "شكله في الموقع"), prev);
  return {el, value, html: () => value()};
}
const kindOf = node => node.tagName === "IMG" || node.dataset.editKind === "image" ? "image" : "text";
const imgOf = node => node.tagName === "IMG" ? node : node.querySelector("img");
const nodesOf = key => document.querySelectorAll('[data-edit="' + CSS.escape(key) + '"]');
const labelOf = key => [...nodesOf(key)].map(n => n.dataset.editLabel).find(Boolean) || data.content.get(key)?.label || key;

function openContent(key) {
  const node = nodesOf(key)[0], row = data.content.get(key), kind = kindOf(node), label = labelOf(key);
  let body, value;
  if (kind === "image") {
    const now = shown(row) || imgOf(node)?.getAttribute("src") || imgOf(node)?.dataset.src || "";
    const pic = imagePicker({value: now || null, src: now, label});
    body = pic.el;
    value = async () => { if (!pic.has()) throw wrong("اختار صورة الأول.", pic.face); return pic.value(); };
  } else {
    const ed = textEditor(shown(row) ?? node.innerHTML, node, "bh-text");
    body = ed.el; value = async () => ed.value();
  }
  const save = publish => async () => {
    const v = await value();
    await saveContent(key, kind, label, v, publish);
    window.bhApplyText(key, v, kind);
    say(publish ? "اتنشر: " + label : "اتحفظ مسودة: " + label);
  };
  panel({title: label, body, actions: [["حفظ كمسودة", "primary", "bh-save", save(false)], ["نشر", "gold", "bh-pub", save(true)], discardAction(key), cancel]});
}

/* مجموعة أجزاء صغيرة في مكان زحمة (الهيدر): قلم واحد يفتحهم كلهم */
function openGroup(name, title) {
  const keys = [...new Set([...document.querySelectorAll(`[data-edit-group="${name}"]`)].map(n => n.dataset.edit))];
  const parts = keys.map(key => {
    const node = nodesOf(key)[0], old = shown(data.content.get(key));
    if (kindOf(node) === "image") { const now = old || node.getAttribute("src"), pic = imagePicker({value: now, src: now, label: labelOf(key), shape: "is-small"}); return {key, kind: "image", el: pic.el, changed: () => pic.changed, value: pic.value}; }
    const start = toMarks(old ?? node.innerHTML) ?? node.textContent.trim(), t = input(start, {max: 60});
    return {key, kind: "text", el: field(labelOf(key), t), changed: () => t.value.trim() !== start, value: async () => { if (!t.value.trim()) throw wrong("اكتب " + labelOf(key) + ".", t); return fromMarks(t.value); }};
  });
  const save = publish => async () => {
    const list = parts.filter(p => p.changed() || (publish && isDraft(data.content.get(p.key))));
    if (!list.length) throw new Error("مفيش تغيير.");
    const values = [];
    for (const p of list) values.push(await p.value());
    for (const [i, p] of list.entries()) { await saveContent(p.key, p.kind, labelOf(p.key), values[i], publish); window.bhApplyText(p.key, values[i], p.kind); }
    say(publish ? "اتنشر: " + title : "اتحفظ مسودة: " + title);
  };
  panel({title, body: stack(...parts.map(p => p.el)), actions: [["حفظ كمسودة", "primary", "bh-save", save(false)], ["نشر", "gold", "bh-pub", save(true)], cancel]});
}

/* فورم خانات عادية لصف x.*: fields = [الاسم، العنوان، القيمة الحالية، إعدادات] */
function openX(key, title, fields, {note, toPatch = v => v} = {}) {
  const parts = fields.map(([name, label, value, o = {}]) => {
    if (o.image) { const pic = imagePicker({value, src: o.src ?? (value ? assetUrl(value) : ""), label, shape: o.shape}); return {name, el: pic.el, changed: () => pic.changed, value: pic.value}; }
    const start = String(value ?? "").trim(), t = input(start, o);
    return {name, el: field(label, t, o.hint), changed: () => plain(t.value) !== start, value: async () => {
      const v = o.digits ? latinDigits(t.value).replace(/\D/g, "") : plain(t.value).replace(/"/g, "");
      if (!v && !o.optional) throw wrong("اكتب " + label + ".", t);
      if (o.digits && v.length < 5) throw wrong("الرقم مش كامل.", t);
      if (o.url && v && !/^https:\/\/[^\s"'\\]+\.[^\s"'\\]+$/.test(v)) throw wrong("اللينك لازم يبدأ بـ \u2066https://\u2069", t);
      return v;
    }};
  });
  const save = publish => async () => {
    const patch = {};
    for (const p of parts) if (p.changed()) patch[p.name] = await p.value();
    if (!Object.keys(patch).length && !(publish && isDraft(data.content.get(key)))) throw new Error("مفيش تغيير.");
    await saveX(key, title, toPatch(patch), publish);
    say(publish ? "اتنشر: " + title : "اتحفظ مسودة: " + title);
  };
  panel({title, note, body: stack(...parts.map(p => p.el)), actions: [["حفظ كمسودة", "primary", "bh-save", save(false)], ["نشر", "gold", "bh-pub", save(true)], discardAction(key), cancel]});
}
const srcOf = img => img ? img.getAttribute("src") || img.dataset.later || img.dataset.src || "" : "";
const openCategory = id => { const c = categories.find(([x]) => x === id); openX("x.cat." + id, "قسم: " + c[1], [["image", "صورة القسم", c[2], {image: true, shape: "is-round"}], ["label", "اسم القسم", c[1], {max: 60}]]); };
const openRecipeCategory = id => { const c = recipeCategories.find(([x]) => x === id); openX("x.rxcat." + id, "قسم وصفات: " + c[1], [["label", "اسم القسم", c[1], {max: 60}]]); };
const openOfferTitles = () => openX("x.offers", "عناوين صفوف العروض", [["honey", "صف عروض العسل", offerTitles.honey, {max: 60}], ["bundles", "صف الباكدجات", offerTitles.bundles, {max: 60}]]);
function openBranch() {
  const chip = document.querySelector('.br-chip[aria-pressed="true"]') || document.querySelector(".br-chip"), d = chip.dataset;
  openX("x.branch." + d.branch, "فرع: " + chip.textContent.trim(), [["name", "اسم الفرع", chip.textContent.trim(), {max: 60}], ["place", "اسم المكان", d.place, {max: 120}], ["addr", "العنوان", d.addr, {rows: 3, max: 300}],
    ["hours", "مواعيد العمل", d.hours || "", {max: 120, optional: true, placeholder: "مثال: يوميًا من 10 ص إلى 10 م"}], ["link", "لينك الفرع على خرائط جوجل", d.link, {max: 300, ltr: true, url: true}], ["q", "مكان الخريطة (إحداثيات أو عنوان)", d.q, {max: 200}]]);
}
function openContact() {
  const href = s => document.querySelector(s)?.getAttribute("href") || "";
  openX("x.contact", "أرقام وروابط التواصل", [["phone", "رقم الاتصال", href('a[href^="tel:"]').slice(4), {digits: true, ltr: true, max: 20, type: "tel"}], ["whatsapp", "رقم الواتساب", href('a[href^="https://wa.me/"]').replace(/^.*wa\.me\/|\?.*$/g, "").replace(/^20(?=1)/, "0"), {digits: true, ltr: true, max: 20, type: "tel"}],
    ["facebook", "لينك فيسبوك", href("a.so-fb"), {url: true, ltr: true, max: 300}], ["instagram", "لينك إنستجرام", href("a.so-ig"), {url: true, ltr: true, max: 300}], ["group", "لينك جروب فيسبوك", href("a.so-gr"), {url: true, ltr: true, max: 300}]],
    {note: "التغيير بيتطبق على كل أزرار الاتصال والواتساب والصفحات في الموقع كله."});
}
function openHero() {
  const s = document.querySelector(".hero-slide:not([hidden])"), t = q => s.querySelector(q)?.textContent.trim() || "", words = c => [...s.querySelectorAll(`.${c} .stk span`)].map(n => n.textContent.trim());
  const bad = words("bad"), good = words("good"), key = "x.hero." + s.dataset.hero;
  const front = srcOf(s.querySelector(".coin-front img")), back = srcOf(s.querySelector(".coin-back img"));
  openX(key, "البانر: بدل " + t(".cap-before b"), [
    ["front", "صورة المنتج العادي", null, {image: true, src: front}], ["name", "بدل إيه؟", t(".cap-before b"), {max: 40}],
    ...bad.map((w, i) => ["b" + i, "عيب " + (i + 1), w, {max: 24}]),
    ["back", "صورة بديل بيت الهنا", null, {image: true, src: back}], ["line", "الجملة", t(".cap-after p"), {max: 120}],
    ...good.map((w, i) => ["a" + i, "ميزة " + (i + 1), w, {max: 24}])],
  {note: "ده البانر الظاهر دلوقتي. لبانر تاني: دوس على النقطة بتاعته وبعدين القلم.", toPatch: p => {
    const out = {}, list = (k, base) => { if (base.some((_, i) => k + i in p)) return base.map((w, i) => p[k + i] ?? w); };
    for (const k of ["front", "back", "name", "line"]) if (k in p) out[k] = p[k];
    const b = list("b", bad), a = list("a", good); if (b) out.before = b; if (a) out.after = a;
    return out;
  }});
}

/* ---------- المنتجات والعروض ---------- */
const PLACES = () => categories.filter(([id]) => id !== "bundles").map(([id, label]) => [id, label]);
/* أقسام الكاشير بأسمائها الأصلية، حتى لو اسم القسم اتغيّر في الموقع */
const CASH = new Map(categories.map(([id, label]) => [id, label]));
const byCode = code => data.rows.find(r => String(r.code) === String(code));
const rowOf = (product, option) => data.rows.find(r => r.site_sku && r.site_sku === window.bhOptKey(product, option)) || (option[3] === null && product.code ? byCode(product.code) : undefined);
const cardOf = product => data.cards.find(c => String(c.code) === String(product.id));
const nextCode = offer => { const used = data.rows.map(r => Number(r.code)).filter(n => Number.isInteger(n) && (offer ? n >= 900 && n < 9999 : n < 900)); return String(Math.max(offer ? 900 : 0, ...used) + 1).padStart(3, "0"); };

/* حالة كل منتج زي ما الزائر شايفها */
function stateOf(product) {
  const card = cardOf(product);
  if (card && !card.active) return rowOf(product, product.options[0])?.active === false ? "مسودة" : "مخفي";
  if (product.editHidden) return "مخفي";
  const rows = product.options.map(o => rowOf(product, o)).filter(Boolean);
  if (rows.length && rows.every(r => r.active === false)) return "متوقف في الكاشير";
  if (rows.length && rows.every(r => data.live.get(r.id) === false)) return "من غير رصيد";
  return isDraft(data.content.get("x.product." + product.id)) ? "تعديل مسودة" : "";
}
/* منتجات اتضافت من هنا ولسه مش ظاهرة للزوار، وكل المتوقف: بيظهروا في وضع التعديل بعلامة */
function paintItems() {
  for (const card of data.cards) {
    const row = card.site_sku ? data.rows.find(r => r.site_sku === card.site_sku) : byCode(card.code);
    if (!row || !(Number(row.price) > 0) || !/^[\w-]+$/.test(card.code) || products.some(p => String(p.id) === String(card.code))) continue;
    const image = /^(https:\/\/[\w./%-]+|[\w-]+)$/.test(row.image || "") ? row.image : "";
    products.push({id: String(card.code), name: plain(row.name), category: card.category, image, code: String(row.code), options: [[plain(row.size_label), Number(row.price), null, null, image || null]]});
  }
  for (const p of products) { p.hidden = false; for (const o of p.options) o.hidden = false; }
  window.bhRebuildShop(); window.bhRenderShop();
  refresh();
}

/* اختيار منتجات العرض وكمياتهم */
function itemsPicker(start = []) {
  const el = make("div", "bh-items"), list = make("ul"), find = input("", {placeholder: "ابحث باسم المنتج أو الكود", type: "search"}), out = make("div", "bh-found"), sum = make("p", "bh-note");
  const items = new Map(start.map(i => [i.id, i.qty]));
  const rowName = r => plain(r.name) + (r.size_label ? " · " + plain(r.size_label) : "");
  const change = () => { paint(); el.dispatchEvent(new Event("input", {bubbles: true})); };
  const paint = () => {
    list.replaceChildren(...[...items].map(([id, qty]) => {
      const r = data.rows.find(x => x.id === id), li = make("li", "", `<span>${esc(r ? rowName(r) : "منتج")}<small>${esc(r?.price ?? "")} ج.م.</small></span>`), name = r?.name || "";
      const minus = button("", "−", () => { if (qty > 1) { items.set(id, qty - 1); change(); } }), plus = button("", "+", () => { if (qty < 99) { items.set(id, qty + 1); change(); } }), del = button("", "✕", () => { items.delete(id); change(); });
      minus.disabled = qty < 2;
      minus.setAttribute("aria-label", "تقليل " + name); plus.setAttribute("aria-label", "زيادة " + name); del.setAttribute("aria-label", "شيل " + name);
      li.append(minus, make("output", "", String(qty)), plus, del);
      return li;
    }));
    sum.textContent = items.size ? "سعرهم منفردين: " + money(total()) : "لسه ما اخترتش منتجات.";
  };
  const total = () => [...items].reduce((s, [id, q]) => s + q * Number(data.rows.find(r => r.id === id)?.price || 0), 0);
  const search = () => {
    const terms = searchTokens(find.value);
    out.replaceChildren(...(!terms.length ? [] : data.rows.filter(r => r.active !== false && !data.bundles.has(r.id) && !items.has(r.id) && matches(terms, searchTokens(r.name + " " + (r.size_label || "") + " " + r.code))).slice(0, 6).map(r =>
      button("", "＋ " + rowName(r) + " — " + r.price + " ج.م.", () => { items.set(r.id, 1); find.value = ""; search(); change(); find.focus(); }))));
    if (terms.length && !out.children.length) out.append(make("p", "bh-note", "مفيش منتج بالاسم ده."));
  };
  find.addEventListener("input", e => { e.stopPropagation(); search(); });
  el.append(make("b", "bh-cap", "منتجات العرض"), list, sum, field("إضافة منتج للعرض", find), out);
  paint();
  return {el, find, total, size: () => items.size, value: () => [...items].map(([id, qty]) => ({code: data.rows.find(r => r.id === id).code, qty: String(qty)})), key: () => JSON.stringify([...items].sort())};
}
function previewBox(draw) {
  const el = make("div", "bh-live"), host = make("div", "bh-live-in"); host.inert = true;
  el.append(make("p", "bh-cap", "معاينة حية"), host);
  return {el, paint: () => { host.innerHTML = draw(); host.querySelectorAll("img[data-src]").forEach(window.bhLoadImg); }};
}
/* نفس كارت الموقع بالظبط، وصورة لسه ما اترفعتش بتتحط بعد الرسم */
const drawCard = (p, offer, view) => () => {
  const v = p(), item = {id: "new", name: esc(v.name || "الاسم هنا"), category: v.category, image: null, options: [[esc(v.size || ""), v.price || 0, null, null, null]]};
  const html = offer ? offerCard(item, 0) : productCard3({product: item, options: item.options}), src = view();
  return src ? html.replace(/<div class="photo-pending[^>]*>.*?<\/div>/s, `<img src="${esc(src)}" alt="">`) : html;
};

function openNewItem(offer, place) {
  const word = offer ? "العرض" : "المنتج";
  const name = input("", {placeholder: offer ? "مثال: باكدج العسل" : "مثال: عسل البرسيم"}), size = input("", {max: 60, placeholder: offer ? "مثال: 3 عبوات" : "مثال: 500 جم"}), price = input("", {type: "price", max: 10, placeholder: "0"}),
    code = input(nextCode(offer), {max: 20, ltr: true}), desc = input("", {rows: 3, max: 1200, placeholder: "سطر أو اتنين يوصفوا " + word}), where = select(PLACES(), place);
  const paint = () => live.paint();
  const pic = imagePicker({label: "صورة " + word, onchange: () => paint(), removable: true}), items = offer && itemsPicker();
  const live = previewBox(drawCard(() => ({name: plain(name.value), size: plain(size.value), price: toNumber(price.value), category: offer ? "bundles" : where.value}), offer, pic.view));
  const body = make("div", "bh-duo");
  body.append(stack(pic.el, field("اسم " + word, name), items?.el, make("div", "bh-pair"), !offer && field("القسم", where), field("الوصف", desc, "اختياري"), field("الكود في الكاشير", code, "جاهز لوحده. غيّره لو عايز.")), live.el);
  body.querySelector(".bh-pair").append(field(offer ? "سعر العرض (ج.م.)" : "السعر (ج.م.)", price), field(offer ? "المحتوى باختصار" : "الحجم", size));
  body.addEventListener("input", paint); paint();
  const save = publish => async () => {
    if (!plain(name.value)) throw wrong("اكتب اسم " + word + ".", name);
    if (offer && !items.size()) throw wrong("اختار منتجات العرض.", items.find);
    if (toNumber(price.value) === null) throw wrong("اكتب سعر صحيح أكبر من صفر.", price);
    if (!plain(size.value) && !offer) throw wrong("اكتب الحجم أو الوزن.", size);
    if (!/^[A-Za-z0-9-]+$/.test(latinDigits(code.value.trim()))) throw wrong("الكود أرقام أو حروف إنجليزي بس.", code);
    if (byCode(latinDigits(code.value.trim()))) throw wrong("الكود ده مستخدم. اكتب كود تاني.", code);
    if (publish && !pic.has() && !await ask(word + " من غير صورة. تنشره كده؟", "انشر من غير صورة")) return false;
    const c = latinDigits(code.value.trim()), image = await pic.value();
    const id = await rpc("app_site_item_create", {p_publish: publish, p: {type: offer ? "offer" : "product", code: c, name: plain(name.value), size: plain(size.value), price: String(toNumber(price.value)), place: where.value,
      cash_category: CASH.get(where.value), image, desc: plain(desc.value), ...(offer ? {items: items.value()} : {})}});
    data.rows.push({id, code: c, name: plain(name.value), size_label: plain(size.value), price: toNumber(price.value), image, active: publish, site_sku: null, category: offer ? "عروض" : CASH.get(where.value)});
    data.cards.push({code: c, category: offer ? "bundles" : where.value, active: publish});
    if (!offer) data.live.set(id, false);
    if (offer) data.bundles.set(id, items.value().map(i => ({id: byCode(i.code).id, qty: Number(i.qty)})));
    paintItems();
    if (plain(desc.value)) await window.bhSiteData([{key: "x.product." + c, value: JSON.stringify({desc: plain(desc.value)})}], true);
    say(!publish ? word + " اتحفظ مسودة. مش ظاهر للناس ولا للكاشير." : offer ? "العرض اتنشر." : "المنتج اتنشر، وهيظهر للزوار أول ما يدخله رصيد في المخزن الرئيسي.");
    document.querySelector(`[data-product="${CSS.escape(c)}"]`)?.scrollIntoView({block: "center", inline: "center"});
  };
  panel({title: offer ? "عرض جديد" : "منتج جديد", body, actions: [["حفظ كمسودة", "primary", "bh-save", save(false)], ["نشر", "gold", "bh-pub", save(true)], cancel]});
}

function openItem(id) {
  const product = products.find(p => String(p.id) === String(id));
  if (!product) return;
  const key = "x.product." + product.id, offer = isOffer(product), card = cardOf(product), many = product.options.length > 1;
  /* 1) الشكل في الموقع: مسودة وبعدين نشر */
  const name = input(product.name), where = select(PLACES(), product.category), desc = input(product.content?.intro ?? product.description ?? "", {rows: 4, max: 1200});
  const opts = product.options.map(o => {
    const k = window.bhOptKey(product, o), now = o[4] ?? product.image ?? null;
    return {o, k, size: input(o[0], {max: 60}), start: o[0], pic: imagePicker({value: now, src: now ? assetUrl(now) : "", label: "صورة " + (many ? o[0] : product.name), shape: many ? "is-small" : ""}), row: rowOf(product, o)};
  });
  const base = {name: name.value, cat: where.value, desc: desc.value};
  const look = stack(...opts.map(x => { const w = make("div", many ? "bh-opt" : ""); w.append(x.pic.el, ...(offer ? [] : [field(many ? "الحجم" : "الحجم / العبوة", x.size)])); return w; }), field("الاسم", name), !offer && field("القسم", where), field("الوصف", desc));
  const lookPatch = async () => {
    const p = {}, sizes = {}, images = {};
    if (!plain(name.value)) throw wrong("اكتب الاسم.", name);
    if (name.value !== base.name) p.name = plain(name.value).replace(/"/g, "");
    if (!offer && where.value !== base.cat) p.category = where.value;
    if (desc.value !== base.desc) { if (!plain(desc.value)) throw wrong("اكتب الوصف.", desc); p.desc = plain(desc.value).replace(/"/g, ""); }
    for (const x of opts) {
      if (x.size.value !== x.start) { if (!plain(x.size.value)) throw wrong("اكتب الحجم.", x.size); sizes[x.k] = plain(x.size.value).replace(/"/g, ""); }
      if (x.pic.changed) images[x.k] = await x.pic.value();
    }
    const old = xData(key);
    if (Object.keys(sizes).length) p.sizes = {...old.sizes, ...sizes};
    if (Object.keys(images).length) p.images = {...old.images, ...images};
    return p;
  };
  const lookDirty = () => name.value !== base.name || where.value !== base.cat || desc.value !== base.desc || opts.some(x => x.size.value !== x.start || x.pic.changed);
  const saveLook = publish => async () => {
    const patch = await lookPatch();
    if (!Object.keys(patch).length && !(publish && isDraft(data.content.get(key)))) throw new Error("مفيش تغيير في الشكل." + (saleDirty() ? " للسعر دوس «حفظ السعر والبيع»." : ""));
    await saveX(key, product.name, patch, publish);
    say((publish ? "اتنشر: " : "اتحفظ مسودة: ") + product.name);
    if (!saleDirty()) return;
    Object.assign(base, {name: name.value, cat: where.value, desc: desc.value}); opts.forEach(x => { x.start = x.size.value; x.pic.changed = false; });
    p.ok.textContent = "الشكل اتحفظ. لسه السعر أو البيع متغير ومش محفوظ.";
    return false;
  };
  /* 2) السعر والبيع: فورًا في الموقع والكاشير */
  const sale = make("fieldset", "bh-sale", `<legend>السعر والبيع</legend><p class="bh-warn">الحفظ هنا بيغيّر الموقع والكاشير فورًا (مفيش مسودة).</p>`);
  const items = offer && opts[0].row && data.bundles.has(opts[0].row.id) ? itemsPicker(data.bundles.get(opts[0].row.id)) : null, itemsStart = items?.key();
  for (const x of opts) {
    if (!x.row) { sale.append(make("p", "bh-note", esc(x.o[0] || product.name) + ": مش متسجل في الكاشير، ومينفعش سعره يتعدل من هنا.")); continue; }
    x.price = input(x.row.price, {type: "price", max: 10}); x.price.dataset.price = ""; x.active = make("input"); x.active.type = "checkbox"; x.active.checked = x.row.active !== false; x.active.dataset.active = "";
    const line = make("div", "bh-size"), check = make("label", "bh-check"); check.append(x.active, make("span", "", "معروض للبيع"));
    line.append(field(many ? "سعر " + x.o[0] : "السعر (ج.م.)", x.price), check); sale.append(line);
  }
  if (items) sale.append(items.el);
  const changes = () => opts.filter(x => x.row && (x.price.value.trim() !== String(x.row.price ?? "") || x.active.checked !== (x.row.active !== false)));
  const saleDirty = () => changes().length > 0 || (!!items && items.key() !== itemsStart && !items.saved);
  const saveSale = async () => {
    p.err.textContent = p.ok.textContent = "";
    const list = changes(), swap = !!items && items.key() !== itemsStart;
    if (!saleDirty()) throw new Error("مفيش تغيير في السعر أو البيع.");
    const lines = list.map(x => {
      const n = toNumber(x.price.value);
      if (n === null) throw wrong("اكتب سعر صحيح أكبر من صفر.", x.price);
      return (many ? x.o[0] + ": " : "") + [n !== Number(x.row.price) && "السعر من " + (x.row.price ?? "—") + " لـ " + n, x.active.checked !== (x.row.active !== false) && (x.active.checked ? "يرجع للبيع" : "يقف بيعه")].filter(Boolean).join("، ");
    });
    if (swap && !items.size()) throw wrong("العرض لازم يكون فيه منتجات.", items.find);
    if (swap) lines.push("منتجات العرض هتتغيّر");
    if (!await ask("هيتغيّر فورًا في الموقع والكاشير. " + lines.filter(Boolean).join(" | "), "أكّد التغيير")) return;
    const rows = items ? [opts[0]] : list;
    for (const x of rows) {
      const r = x.row, n = toNumber(x.price.value);
      if (items) await rpc("app_site_admin_update_offer", {p_id: r.id, p_name: r.name, p_price: n, p_discount: null, p_image: r.image, p_items: swap ? items.value() : null, p_active: x.active.checked});
      else await rpc("app_site_admin_update_product", {p_id: r.id, p_code: r.code, p_name: r.name, p_size: r.size_label, p_category: r.category, p_price: n, p_image: r.image, p_active: x.active.checked});
      r.price = n; r.active = x.active.checked; x.o[1] = n; x.price.value = String(n);
      window.bhPrices?.bySku.set(window.bhOptKey(product, x.o), n);
    }
    if (swap) {
      const now = items.value(), skus = now.map(i => /^sku-(\d+)$/.exec(byCode(i.code).site_sku || "")?.[1]);
      data.bundles.set(opts[0].row.id, now.map(i => ({id: byCode(i.code).id, qty: Number(i.qty)})));
      items.saved = true;
      /* المكونات في صفحة العرض: لما كلها من منتجات الموقع وقطعة من كل واحد */
      if (skus.every(Boolean) && now.every(i => i.qty === "1")) await saveContent("x.comps." + product.id, "text", "مكونات: " + product.name, JSON.stringify({skus: skus.map(Number)}), true).then(() => window.bhSiteData([{key: "x.comps." + product.id, value: JSON.stringify({skus: skus.map(Number)})}], true));
    }
    paintItems();
    p.ok.textContent = "السعر والبيع اتحفظوا، وظاهرين دلوقتي في الموقع والكاشير.";
  };
  const go = button("gold bh-sale-go", "حفظ السعر والبيع", async () => { go.disabled = true; go.dataset.busy = "1"; try { await saveSale(); } catch (ex) { p.err.textContent = ex.message; ex.field?.focus(); } finally { go.disabled = false; delete go.dataset.busy; } });
  sale.append(go);
  const state = stateOf(product), hidden = state === "مخفي" || state === "مسودة";
  const toggle = async () => {
    if (state === "مسودة" ? !await ask("هيظهر للزوار ويتفتح للبيع في الكاشير.", "انشر") : !hidden && !await ask("هيختفي من الموقع بس. بيعه في الكاشير هيفضل شغال.", "إخفاء من الموقع")) return false;
    if (card && (hidden ? !card.active : true)) { await rpc("app_site_item_show", {p_code: card.code, p_on: hidden}); card.active = hidden; if (hidden) opts.forEach(x => { if (x.row) x.row.active = true; }); }
    else await setHidden(key, product.name, !hidden);
    paintItems(); say(hidden ? "ظهر في الموقع: " + product.name : "اتخفى من الموقع: " + product.name);
  };
  const body = make("div"); if (state) body.append(make("p", "bh-warn", esc({"من غير رصيد": "مش ظاهر للزوار لحد ما يدخله رصيد في المخزن الرئيسي.", "متوقف في الكاشير": "مش ظاهر للزوار لأنه متوقف في الكاشير.", "مخفي": "مخفي من الموقع.", "مسودة": "مسودة: مش ظاهر للناس ولا للكاشير.", "تعديل مسودة": "فيه تعديل محفوظ ولسه ما اتنشرش."}[state])));
  body.append(look, sale);
  const p = panel({title: product.name, body, isDirty: () => lookDirty() || saleDirty(), actions: [["حفظ كمسودة", "primary", "bh-save", saveLook(false)], ["نشر الشكل", "gold", "bh-pub", saveLook(true)],
    [state === "مسودة" ? (offer ? "نشر العرض" : "نشر المنتج") : hidden ? "إظهار في الموقع" : "إخفاء من الموقع", "danger", "bh-toggle", toggle], discardAction(key), cancel]});
}

/* ---------- الوصفات ---------- */
const recipeRow = id => data.recipes.find(r => window.bhRecipeFrom({slug: r.slug || r.id}).id === id);
function paintRecipes() {
  window.bhAddRecipes(data.recipes.map(r => {
    const item = window.bhRecipeFrom({...(r.draft || r), slug: r.slug || r.id});
    item.editState = r.draft ? "تعديل مسودة" : r.status === "published" ? "" : r.published_at ? "مخفي" : "مسودة";
    return item;
  }));
  window.bhRecipesRerender();
  refresh();
}
/* صفوف بتتضاف وتتشال وتتحرك (مكونات / خطوات) */
function rowsEditor(title, add, start, makeRow) {
  const el = make("div", "bh-rows"), list = make("ol"), rows = [];
  const touch = () => el.dispatchEvent(new Event("input", {bubbles: true}));
  const sync = () => { list.replaceChildren(...rows.map(r => r.li)); rows.forEach((r, i) => { r.up.disabled = !i; r.down.disabled = i === rows.length - 1; r.main.setAttribute("aria-label", title + " " + (i + 1)); }); };
  const move = (r, d) => { const i = rows.indexOf(r); rows.splice(i, 1); rows.splice(i + d, 0, r); sync(); touch(); (d < 0 ? r.up : r.down).focus(); };
  const push = (v, at = rows.length) => {
    const r = makeRow(v), li = make("li"), acts = make("div", "bh-row-acts");
    r.li = li; r.up = button("", "↑", () => move(r, -1)); r.down = button("", "↓", () => move(r, 1));
    const del = button("", "✕", () => { const i = rows.indexOf(r); rows.splice(i, 1); if (!rows.length) push(); sync(); touch(); rows[Math.min(i, rows.length - 1)].main.focus(); });
    r.up.setAttribute("aria-label", "فوق"); r.down.setAttribute("aria-label", "تحت"); del.setAttribute("aria-label", "شيل");
    r.main.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); push(undefined, rows.indexOf(r) + 1).main.focus(); } });
    acts.append(r.up, r.down, del); li.append(r.el, acts); rows.splice(at, 0, r); sync();
    return r;
  };
  (start.length ? start : [undefined, undefined]).forEach(v => push(v));
  el.append(make("b", "bh-cap", title), list, button("bh-more", "＋ " + add, () => { push().main.focus(); touch(); }));
  return {el, value: () => rows.map(r => r.value()).filter(Boolean), first: () => rows[0].main};
}
function openRecipeEditor(recipe) {
  const row = recipe && recipeRow(recipe.id), original = recipe && /^r\d\d$/.test(recipe.id), hiddenRow = original && recipe.editHidden;
  const slug = original ? recipe.id : "n" + newId().slice(0, 12);
  const choices = [["", "من غير ربط بمنتج"], ...products.filter(p => !isOffer(p)).map(p => [window.bhOptKey(p, p.options[0]), p.name])];
  const title = input(recipe?.title || "", {placeholder: "مثال: بان كيك الشوفان بالعسل"}), cat = select(recipeCategories.filter(([id]) => id !== "all"), recipe?.cat), time = input(String(recipe?.time || "").replace(/\.$/, ""), {max: 40, placeholder: "مثال: 15 دقيقة"});
  const paint = () => live.paint();
  const now = recipe?.photo && recipe.photo !== "assets/brand.webp" ? recipe.photo : "";
  const pic = imagePicker({value: now || null, src: now, label: "صورة الوصفة", onchange: () => paint(), removable: true});
  const ings = rowsEditor("المكونات", "مكوّن", recipe?.ings || [], v => {
    const t = input(v?.t || "", {max: 200, placeholder: "مثال: ملعقة كبيرة عسل"}), s = select(v?.sku && !choices.some(([k]) => k === v.sku) ? [...choices, [v.sku, variants.get(v.sku)?.product.name || catalog.get(v.sku)?.name || v.sku]] : choices, v?.sku || "");
    s.setAttribute("aria-label", "المنتج المستخدم من بيت الهنا");
    return {el: stack(t, s), main: t, value: () => plain(t.value) && {t: plain(t.value), sku: s.value || null}};
  });
  const steps = rowsEditor("خطوات التحضير", "خطوة", String(recipe?.method || "").split(/(?<=[.؛])\s+|\n+/).filter(Boolean), v => { const t = input(v || "", {rows: 2, max: 600, placeholder: "مثال: اخلط المكونات الجافة"}); return {el: t, main: t, value: () => plain(t.value)}; });
  const live = previewBox(() => {
    const src = pic.view(), used = new Set(ings.value().map(i => i.sku).filter(Boolean)).size;
    return `<div class="rx-card">${src ? `<img src="${esc(src)}" alt="">` : `<div class="photo-pending"><span>الصورة هنا</span></div>`}<span class="rx-body"><b>${esc(plain(title.value) || "اسم الوصفة هنا")}</b><small>⏱ ${esc(plain(time.value) || "الوقت")} · ${used} من متجرنا</small></span></div>
      <ul class="rx-ings">${ings.value().map(i => `<li>${esc(i.t)}</li>`).join("")}</ul><ol class="rx-ings">${steps.value().map(s => `<li>${esc(s)}</li>`).join("")}</ol>`;
  });
  const body = make("div", "bh-duo"), pair = make("div", "bh-pair");
  pair.append(field("القسم", cat), field("الوقت", time));
  body.append(stack(pic.el, field("اسم الوصفة", title), pair, ings.el, steps.el), live.el);
  body.addEventListener("input", paint); paint();
  const save = publish => async () => {
    if (!plain(title.value)) throw wrong("اكتب اسم الوصفة.", title);
    if (!ings.value().length) throw wrong("اكتب مكوّن واحد على الأقل.", ings.first());
    if (!steps.value().length) throw wrong("اكتب خطوة واحدة على الأقل.", steps.first());
    if (publish && !pic.has() && !await ask("الوصفة من غير صورة. تنشرها كده؟", "انشر من غير صورة")) return false;
    const p = {title: plain(title.value), category: cat.value, minutes: plain(time.value), ingredients: ings.value(), steps: steps.value(), image: await pic.value()};
    const id = await rpc("app_site_recipe_save", {p_id: row?.id ?? null, p_slug: row ? null : slug, p, p_publish: publish});
    const next = {...p, products: [...new Set(p.ingredients.map(i => i.sku).filter(Boolean))]}, at = new Date().toISOString();
    if (!row) data.recipes.push({id, slug, ...next, status: publish ? "published" : "draft", draft: null, published_at: publish ? at : null});
    else if (publish || row.status === "draft") Object.assign(row, next, {draft: null}, publish ? {status: "published", published_at: at} : {});
    else row.draft = {...next, slug: row.slug};
    paintRecipes();
    say(publish ? "الوصفة اتنشرت: " + p.title : "الوصفة اتحفظت مسودة: " + p.title);
  };
  const act = (what, text, yes, after) => async () => {
    if (text && !await ask(text, yes)) return false;
    await rpc("app_site_recipe_do", {p_id: row.id, p_what: what});
    if (after) return after();
    dirty = () => false; location.reload();
  };
  panel({title: recipe ? recipe.title : "وصفة جديدة", body, actions: [["حفظ كمسودة", "primary", "bh-save", save(false)], ["نشر", "gold", "bh-pub", save(true)],
    row?.draft && ["إلغاء المسودة", "", "bh-discard", act("discard", "المسودة هتتمسح وترجع الوصفة المنشورة.", "امسح المسودة")],
    original ? [hiddenRow ? "إظهار الوصفة" : "إخفاء الوصفة", "danger", "bh-toggle", async () => {
      if (!hiddenRow && !await ask("الوصفة هتختفي من الموقع، وتقدر ترجّعها في أي وقت.", "إخفاء")) return false;
      await setHidden("x.recipe." + recipe.id, recipe.title, !hiddenRow); recipe.editHidden = !hiddenRow; window.bhRecipesRerender(); refresh();
    }] : row?.status === "published" && ["إخفاء الوصفة", "danger", "bh-toggle", act("hide", "الوصفة هتختفي من الموقع وتفضل محفوظة هنا.", "إخفاء", () => { row.status = "draft"; paintRecipes(); })],
    row && [original ? "رجوع للأصل" : "حذف الوصفة", "danger", "bh-del", act("delete", original ? "كل تعديلاتك على الوصفة هتتمسح وترجع زي الأول." : "الوصفة هتتمسح نهائي.", original ? "رجّع الأصل" : "امسح نهائي")], cancel]});
}

/* ---------- آراء العملاء ---------- */
function paintReviews() {
  const home = document.getElementById("reviews-home"), list = home.querySelector(".rv-row");
  home.hidden = false;
  list.innerHTML = data.reviews.map(reviewCard).join("") || `<li class="bh-note">لسه مفيش آراء. القسم مش بيظهر للزوار لحد ما تضيف رأي وتنشره.</li>`;
  data.reviews.forEach((r, i) => { list.children[i].dataset.review = r.id; });
  refresh();
}
function openReview(r) {
  const name = input(r?.name, {max: 80, placeholder: "مثال: منى"}), text = input(r?.body, {rows: 4, max: 1000, placeholder: "كلام العميل زي ما كتبه"});
  const product = select([["", "رأي عام عن بيت الهنا"], ...data.rows.filter(x => !data.bundles.has(x.id)).map(x => [x.id, plain(x.name) + (x.size_label ? " · " + plain(x.size_label) : "")])], r?.product_id || "");
  let stars = r?.stars || 0;
  const rate = make("div", "bh-stars"); rate.setAttribute("role", "group"); rate.setAttribute("aria-label", "عدد النجوم");
  const paintStars = () => rate.querySelectorAll("button").forEach((b, i) => { b.textContent = i < stars ? "★" : "☆"; b.setAttribute("aria-pressed", String(i + 1 === stars)); });
  for (let i = 1; i <= 5; i++) { const b = button("", "☆", () => { stars = stars === i ? 0 : i; paintStars(); rate.dispatchEvent(new Event("input", {bubbles: true})); }); b.setAttribute("aria-label", i + " من 5"); rate.append(b); }
  paintStars();
  const paint = () => live.paint(), pic = imagePicker({value: r?.image || null, src: r?.image || "", label: "صورة التعليق (اختياري)", removable: true, onchange: () => paint()});
  const live = previewBox(() => { const html = reviewCard({name: plain(name.value), body: plain(text.value) || (pic.has() ? "" : "كلام العميل هنا"), stars}); return `<ul class="rv-row">${pic.has() ? html.replace(">", `><img class="bh-shot" src="${esc(pic.view())}" alt="">`) : html}</ul>`; });
  const body = make("div", "bh-duo"); body.append(stack(field("اسم العميل", name), rate, field("الرأي", text), pic.el, field("عن منتج", product)), live.el);
  body.addEventListener("input", paint); paint();
  const save = active => async () => {
    if (!plain(text.value) && !pic.has()) throw wrong("اكتب الرأي أو ضيف صورته.", text);
    const p = {name: plain(name.value), body: plain(text.value), stars: stars ? String(stars) : "", image: await pic.value(), product_id: product.value};
    const id = await rpc("app_site_review_save", {p_id: r?.id ?? null, p, p_active: active});
    const next = {...p, stars, active, product_id: p.product_id || null};
    if (r) Object.assign(r, next); else data.reviews.unshift({id, ...next});
    paintReviews(); say(active ? "الرأي ظهر في الموقع." : "الرأي محفوظ ومش ظاهر للزوار.");
  };
  panel({title: r ? "رأي: " + (r.name || "عميل") : "رأي جديد", body, note: "آراء عملاء حقيقيين بس.", actions: [
    r?.active ? ["نشر التعديل", "gold", "bh-pub", save(true)] : ["نشر", "gold", "bh-pub", save(true)],
    r?.active ? ["حفظ وإخفاء", "", "bh-save", async () => await ask("الرأي هيختفي من الموقع ويفضل محفوظ هنا.", "إخفاء") ? save(false)() : false] : ["حفظ كمسودة", "primary", "bh-save", save(false)],
    r && ["حذف", "danger", "bh-del", async () => { if (!await ask("الرأي هيتمسح نهائي.", "امسح نهائي")) return false; await rpc("app_site_review_delete", {p_id: r.id}); data.reviews.splice(data.reviews.indexOf(r), 1); paintReviews(); }], cancel]});
}

/* ---------- الأقلام ----------
   القوايم بتترسم من جديد مع كل فلتر أو سحب، فبنعدّي على الصفحة تاني ونكمّل الناقص */
const actionOf = new WeakMap();
function pencil(host, title, run, {cls = "", key, text} = {}) {
  let b = host.querySelector(":scope > .bh-pencil");
  if (!b) {
    /* الكارت نفسه أوقات زرار، وزرار جوه زرار مش مضمون: القلم هنا span بدور زرار */
    b = make("span", "bh-pencil " + cls, `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.500L16.500 4a2 2 0 0 1 2.800 0l.7.700a2 2 0 0 1 0 2.800L8.500 19z"/></svg>`);
    b.setAttribute("role", "button"); b.tabIndex = 0;
    if (key) b.dataset.key = key;
    if (text) b.append(make("em", "", esc(text)));
    host.append(b);
  }
  if (b.title !== title) { b.title = title; b.setAttribute("aria-label", title); }
  actionOf.set(b, run);
  return b;
}
const fire = e => {
  const b = e.target.closest?.(".bh-pencil");
  if (!b || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault(); e.stopPropagation();
  actionOf.get(b)?.();
};
document.addEventListener("click", fire, true);
document.addEventListener("keydown", fire, true);
document.addEventListener("pointerdown", e => { if (e.target.closest?.(".bh-pencil")) e.stopPropagation(); }, true);

function mark(host, text) {
  let chip = host.querySelector(":scope > .bh-draft-chip");
  if (!text) return chip?.remove();
  if (!chip) host.append(chip = make("span", "bh-draft-chip"));
  if (chip.textContent !== text) chip.textContent = text;
}
/* النص بيتلف في غلاف والقلم في الغلاف، عشان لما النص يتغيّر القلم يفضل مكانه */
function wrapOf(node) {
  if (node.parentElement.classList.contains("bh-edit-wrap")) return node.parentElement;
  const inline = node.tagName === "IMG" || /inline/.test(getComputedStyle(node).display);
  const wrap = make(inline ? "span" : "div", "bh-edit-wrap " + (inline ? "bh-inline" : "bh-block"));
  node.before(wrap); wrap.append(node);
  return wrap;
}
function addButton(id, after, label, run) {
  if (!after || document.getElementById(id)) return;
  const b = button("bh-add", "＋ " + label, run); b.id = id;
  (after.closest(".bh-edit-wrap") || after).after(b);
}
let queued = 0;
function scan() { queued ||= requestAnimationFrame(() => { queued = 0; scanNow(); }); }
function scanNow() {
  const $$ = (q, fn) => document.querySelectorAll(q).forEach(fn), draftOf = key => isDraft(data.content.get(key)) ? "مسودة" : "";
  $$("[data-edit]:not([data-edit-group])", node => {
    if (node.closest(".bh-editor")) return;
    const key = node.dataset.edit, host = wrapOf(node), b = pencil(host, "تعديل: " + labelOf(key), () => openContent(key), {key});
    b.classList.toggle("has-draft", !!draftOf(key)); mark(host, draftOf(key));
  });
  const group = (host, name, title) => {
    if (!host) return;
    const on = [...document.querySelectorAll(`[data-edit-group="${name}"]`)].some(n => draftOf(n.dataset.edit));
    pencil(host, "تعديل: " + title, () => openGroup(name, title), {cls: "bh-tab", text: title, key: "group." + name}).classList.toggle("has-draft", on);
  };
  group(document.querySelector("body > header"), "header", "الهيدر والقوايم");
  const one = (host, title, run, key, cls = "bh-corner") => { if (!host) return; host.classList.add("bh-edit-host"); pencil(host, title, run, {cls}).classList.toggle("has-draft", !!draftOf(key)); };
  one(document.querySelector(".loc-panel"), "تعديل الفرع المختار", openBranch, "");
  group(document.getElementById("locations"), "branches", "عنوان الفروع");
  document.querySelector("#locations > .bh-tab:last-child:not(:first-child)")?.parentElement.prepend(document.querySelector("#locations > .bh-tab"));
  $$(".ab-contact, .foot3 .social-sm, #about .social-lg, #help .cs3-actions", n => { one(wrapOf(n), "تعديل أرقام وروابط التواصل", openContact, "x.contact"); });
  one(document.querySelector(".hero-stage-host"), "تعديل البانر الظاهر", openHero, "");
  $$("#products .pc-row-head", h => { const id = h.querySelector("[data-filter]")?.dataset.filter; if (id) one(h, "تعديل القسم", () => openCategory(id), "x.cat." + id, "bh-flow"); });
  $$(".rx-row-head", h => { const id = h.querySelector("[data-rx-cat-go]")?.dataset.rxCatGo; if (id) one(h, "تعديل قسم الوصفات", () => openRecipeCategory(id), "x.rxcat." + id, "bh-flow"); });
  $$(".oc-head", h => one(h, "تعديل عناوين العروض", openOfferTitles, "x.offers", "bh-flow"));
  const item = (host, id) => { const p = products.find(x => String(x.id) === id); if (!p) return; const s = stateOf(p); one(host, "تعديل " + p.name, () => openItem(id), "x.product." + id); mark(host, s); host.classList.toggle("bh-off", !!s && s !== "تعديل مسودة"); };
  $$("#products .pc3", c => item(c, c.querySelector(".pc3-photo")?.dataset.product));
  $$("#offer-grid .oc-card", c => item(c, c.querySelector(".ob-photo")?.dataset.product));
  $$(".rx-card[data-recipe], .rxb-card[data-recipe]", c => {
    const id = c.dataset.recipe, find = () => recipes.find(r => r.id === id), r = find();
    if (!r) return;
    const s = r.editHidden ? "مخفي" : r.editState || "";
    one(c, "تعديل وصفة " + r.title, () => openRecipeEditor(find()), ""); mark(c, s); c.classList.toggle("bh-off", !!s && s !== "تعديل مسودة");
  });
  $$("#reviews-home [data-review]", li => { const r = data.reviews.find(x => x.id === li.dataset.review); one(li, "تعديل الرأي", () => openReview(r), ""); mark(li, r.active ? "" : "مش ظاهر"); });
  /* صفحة المنتج وصفحة الوصفة: القلم بيقفلهم ويفتح التعديل */
  const pd = document.querySelector("#product-dialog[open] .pp-head");
  if (pd && displayedProduct) one(pd, "تعديل المنتج", () => openItem(displayedProduct), "x.product." + displayedProduct, "bh-flow");
  const rx = document.querySelector(".rx-dialog[open] .rx-hero-acts");
  if (rx) { const id = rx.querySelector("[data-rx-save]").dataset.rxSave; one(rx, "تعديل الوصفة", () => openRecipeEditor(recipes.find(r => r.id === id)), "", "bh-flow"); }
  addButton("bh-add-product", document.getElementById("shop-title"), "إضافة منتج", () => openNewItem(false, activeCategory === "all" ? undefined : activeCategory));
  addButton("bh-add-offer", document.getElementById("offers-title"), "إضافة عرض", () => openNewItem(true));
  addButton("bh-add-recipe", document.getElementById("rx-page-title"), "إضافة وصفة", () => openRecipeEditor());
  addButton("bh-add-review", document.getElementById("rv-home-t"), "إضافة رأي", () => openReview());
}

async function loadAll() {
  /* لو التعديل وقف في النص (نت ضعيف) النصوص بتتعدل عادي، والناقص بيتقال */
  const [content, recs, cards, rows, live, bits, reviews] = await Promise.all([
    api("/rest/v1/site_content?select=key,kind,label,value,draft&order=key.asc"), get$("/rest/v1/site_recipes?select=*&order=sort.asc"), get$("/rest/v1/site_cards?select=code,site_sku,category,sort,active&order=sort.asc"),
    get$("/rest/v1/products?select=id,code,name,size_label,category,price,image,active,site_sku&order=code.asc"), get$("/rest/v1/site_products?select=id,in_stock"), get$("/rest/v1/bundle_items?select=bundle_id,product_id,qty"),
    get$("/rest/v1/site_reviews?select=id,product_id,name,body,image,link,stars,active&order=created_at.desc")]);
  content.forEach(r => data.content.set(r.key, r));
  Object.assign(data, {recipes: recs, cards, rows, reviews});
  live.forEach(r => data.live.set(r.id, r.in_stock));
  bits.forEach(b => data.bundles.set(b.bundle_id, [...(data.bundles.get(b.bundle_id) || []), {id: b.product_id, qty: b.qty}]));
  for (const row of content) if (!row.key.startsWith("x.")) window.bhApplyText(row.key, shown(row), row.kind);
  await Promise.all([window.bhCardsReady, window.bhPrices?.ready]);
  paintItems(); paintRecipes(); paintReviews();
  await window.bhSiteData(content.filter(r => r.key.startsWith("x.")).map(r => ({key: r.key, value: shown(r)})), true);
  refresh();
  if (!rows.length) say("المنتجات ما اتحملتش. حدّث الصفحة لو عايز تعدلها.");
}

/* ---------- تشغيل ---------- */
async function start() {
  let notice = "";
  if (!alive(grant) && window.opener) {
    const wait = make("div", "bh-login", `<div class="bh-login-box" role="status"><h3>تعديل الموقع</h3><p>بندخّلك بحساب الكاشير…</p></div>`);
    document.body.appendChild(wait);
    await askCashier();
    wait.remove();
    if (!alive(grant)) keepGrant(null);
  }
  if (grant) {
    try {
      const admins = await api("/rest/v1/site_admins?select=user_id");
      if (grant && admins.length) viaGrant = true;
      else if (grant) { keepGrant(null); notice = "حسابك في الكاشير مش مضاف لإدارة الموقع. ادخل بإيميل الإدارة."; }
    } catch { keepGrant(null); }
  } else keepGrant(null);
  if (!viaGrant && !session) { loginBox(start, notice); return; }
  if (!viaGrant) try {
    const admins = await api("/rest/v1/site_admins?select=user_id");
    /* عميل داخل المتجر ومش من الإدارة: بنطلب دخول الإدارة من غير ما نخرّجه */
    if (!admins.length) { loginBox(start, notice || (session ? "الحساب اللي داخل بيه دلوقتي مش من إدارة الموقع." : "")); return; }
  } catch { loginBox(start); return; }
  if (viaGrant) keepGrant(grant);   /* يشغّل مؤقت التجديد بعد إعادة التحميل */
  editing = true;
  toolbar();
  document.getElementById("loc-box")?.setAttribute("open", "");
  await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "site-data.js?v=1"; s.onload = ok; s.onerror = no; document.head.append(s); }).catch(() => {});
  scanNow();
  loadAll().catch(e => say(e.message));
  new MutationObserver(scan).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ["open"]});
}

start();
})();
