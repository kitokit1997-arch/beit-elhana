/* وضع تعديل الموقع — قلم جنب كل جزء، وتعديل في نفس الصفحة، ومسودة قبل النشر.
   بيفتح من الكاشير على /index.html?edit=1 ومش بيظهر لحد عنده حساب إدارة. */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const SESSION_KEY = "bh-session-v1";
const BUCKET = "site-media";
const params = new URLSearchParams(location.search);
if (params.get("edit") !== "1") return;

const CATS = [["breakfast","فطار الهنا"],["lunch","سفرة الهنا"],["dinner","عشا الهنا"],["salads","سلطات الهنا"],["touch","لمسة الهنا"],["snacks","سناكس الهنا"],["dessert","حلا الهنا"],["drinks","مشروبات الهنا"]];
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

async function upload(file) {
  const path = Date.now() + "-" + file.name.replace(/[^\w.\-]+/g, "-").toLowerCase();
  const res = await send("/storage/v1/object/" + BUCKET + "/" + path, {
    method: "POST", headers: {"Content-Type": file.type || "application/octet-stream", "x-upsert": "true"}, body: file
  });
  if (!res.ok) throw new Error("الصورة ما اترفعتش: " + (await res.text()).slice(0, 120));
  return URL + "/storage/v1/object/public/" + BUCKET + "/" + path;
}

/* ---------- أدوات الواجهة ---------- */
function make(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
}

let overlay = null;
function openOverlay(box) {
  closeOverlay();
  overlay = make("div", "bh-editor");
  const wrap = make("div", "bh-editor-box");
  wrap.appendChild(box);
  overlay.appendChild(wrap);
  overlay.addEventListener("click", e => { if (e.target === overlay) closeOverlay(); });
  document.body.appendChild(overlay);
  return wrap;
}
function closeOverlay() { if (overlay) { overlay.remove(); overlay = null; } }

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

/* ---------- شريط الأدوات ---------- */
function toolbar() {
  const bar = make("div", "bh-editbar");
  bar.innerHTML = `<b>وضع التعديل</b><span>دوس على القلم اللي جنب أي جزء</span>
    <a href="${location.pathname}?preview=1${location.hash}" target="_blank" rel="opener">معاينة نظيفة</a>
    <button type="button" data-publish-all>نشر كل المسودات</button>
    <button type="button" data-exit>خروج</button>`;
  bar.querySelector("[data-exit]").onclick = () => {
    /* داخل من الكاشير: التصريح بس هو اللي بيتمسح، وحساب العميل على الموقع يفضل داخل */
    if (viaGrant) keepGrant(null); else keepSession(null);
    location.href = location.pathname + location.hash;
  };
  bar.querySelector("[data-publish-all]").onclick = async e => {
    e.target.disabled = true;
    try {
      const rows = await api("/rest/v1/site_content?select=key,draft&draft=not.is.null");
      for (const r of rows) {
        await api("/rest/v1/site_content?key=eq." + encodeURIComponent(r.key), {method: "PATCH",
          body: {value: r.draft, draft: null, published_at: new Date().toISOString()}, prefer: "return=minimal"});
      }
      e.target.textContent = rows.length ? "اتنشر " + rows.length + " تعديل" : "مفيش مسودات";
      document.querySelectorAll(".bh-pencil.has-draft").forEach(p => p.classList.remove("has-draft"));
      document.querySelectorAll(".bh-draft-chip").forEach(c => c.remove());
    } catch (err) { e.target.textContent = err.message; }
    setTimeout(() => { e.target.disabled = false; e.target.textContent = "نشر كل المسودات"; }, 2500);
  };
  document.body.appendChild(bar);
}

/* ---------- تعديل جزء من المحتوى ---------- */
function applyToDom(key, value, kind) {
  const nodes = document.querySelectorAll('[data-edit="' + key + '"]');
  nodes.forEach(node => {
    if (kind === "image") {
      const img = node.tagName === "IMG" ? node : node.querySelector("img");
      if (img) img.src = value;
    } else if (value !== null && value !== undefined) {
      node.innerHTML = value;
    }
  });
}

async function saveDraft(key, kind, label, value) {
  await api("/rest/v1/site_content?on_conflict=key", {method: "POST",
    body: [{key, kind, label, draft: value, updated_at: new Date().toISOString()}],
    prefer: "resolution=merge-duplicates,return=minimal"});
}

async function publishOne(key) {
  const fresh = await api("/rest/v1/site_content?select=draft&key=eq." + encodeURIComponent(key));
  const draft = fresh[0] ? fresh[0].draft : null;
  if (draft === null || draft === undefined) throw new Error("مفيش مسودة تتنشر.");
  await api("/rest/v1/site_content?key=eq." + encodeURIComponent(key), {method: "PATCH",
    body: {value: draft, draft: null, published_at: new Date().toISOString()}, prefer: "return=minimal"});
}

function openContentEditor(row) {
  const kind = row.kind || "text";
  const current = row.draft ?? row.value ?? "";
  const box = make("div");
  box.innerHTML = `
    <h3>${esc(row.label || row.key)}</h3>
    <p class="bh-key">${esc(row.key)}</p>
    ${kind === "image"
      ? `<label>صورة جديدة<input type="file" accept="image/*" id="bh-f"></label><img class="bh-thumb" id="bh-thumb" src="${esc(current)}" alt="">`
      : `<label>النص<textarea id="bh-text" rows="6">${esc(current)}</textarea></label>`}
    <p class="bh-err" id="bh-e"></p>
    <div class="bh-ed-row">
      <button type="button" class="primary" id="bh-save">حفظ كمسودة</button>
      <button type="button" class="gold" id="bh-pub">نشر</button>
      <button type="button" id="bh-cancel">إلغاء</button>
    </div>`;
  openOverlay(box);
  const err = box.querySelector("#bh-e");
  const pick = () => kind === "image" ? box.querySelector("#bh-f").files[0] : null;
  const value = async () => {
    if (kind !== "image") return box.querySelector("#bh-text").value;
    const file = pick();
    if (!file) return current;
    const url = await upload(file);
    box.querySelector("#bh-thumb").src = url;
    return url;
  };
  box.querySelector("#bh-cancel").onclick = closeOverlay;
  box.querySelector("#bh-save").onclick = async e => {
    e.target.disabled = true; err.textContent = "";
    try {
      const v = await value();
      await saveDraft(row.key, kind, row.label, v);
      row.draft = v;
      applyToDom(row.key, v, kind);
      closeOverlay();
      markDraft(row.key, true);
    } catch (ex) { err.textContent = ex.message; }
    finally { e.target.disabled = false; }
  };
  box.querySelector("#bh-pub").onclick = async e => {
    e.target.disabled = true; err.textContent = "";
    try {
      const v = await value();
      await saveDraft(row.key, kind, row.label, v);
      await publishOne(row.key);
      row.value = v;
      row.draft = null;
      applyToDom(row.key, v, kind);
      closeOverlay();
      markDraft(row.key, false);
    } catch (ex) { err.textContent = ex.message; }
    finally { e.target.disabled = false; }
  };
}

function markDraft(key, on) {
  const pencil = document.querySelector('.bh-pencil[data-key="' + key + '"]');
  if (pencil) pencil.classList.toggle("has-draft", on);
  const host = pencil && pencil.parentElement;
  if (!host) return;
  let chip = host.querySelector(':scope > .bh-draft-chip[data-key="' + key + '"]');
  if (on && !chip) {
    chip = make("span", "bh-draft-chip", "مسودة");
    chip.dataset.key = key;
    host.appendChild(chip);
  }
  if (!on && chip) chip.remove();
}

function pencilFor(row) {
  const node = document.querySelector('[data-edit="' + row.key + '"]');
  if (!node || node.dataset.bhPencil) return;
  /* بنلف الجزء في غلاف والقلم بيتحط في الغلاف، عشان لما النص يتغيّر القلم يفضل مكانه */
  node.dataset.bhPencil = "1";
  let host = node.parentElement;
  if (!host || !host.classList.contains("bh-edit-wrap")) {
    const inline = node.tagName === "IMG" || getComputedStyle(node).display === "inline";
    const wrap = document.createElement(inline ? "span" : "div");
    wrap.className = "bh-edit-wrap " + (inline ? "bh-inline" : "bh-block");
    node.parentNode.insertBefore(wrap, node);
    wrap.appendChild(node);
    host = wrap;
  }
  const b = make("button", "bh-pencil", "✎");
  b.type = "button";
  b.dataset.key = row.key;
  b.title = "تعديل: " + (row.label || row.key);
  if (row.draft !== null && row.draft !== undefined) b.classList.add("has-draft");
  b.onclick = e => { e.preventDefault(); e.stopPropagation(); openContentEditor(row); };
  host.appendChild(b);
  if (row.draft !== null && row.draft !== undefined) {
    const chip = make("span", "bh-draft-chip", "مسودة");
    chip.dataset.key = row.key;
    host.appendChild(chip);
  }
}

async function loadContent() {
  const rows = await api("/rest/v1/site_content?select=key,kind,label,value,draft&order=key.asc");
  for (const row of rows) {
    const v = row.draft !== null && row.draft !== undefined ? row.draft : row.value;
    applyToDom(row.key, v, row.kind);
    pencilFor(row);
  }
  pencilsWithoutRows(new Set(rows.map(row => row.key)));
}

/* أجزاء لسه ملهاش صف في القاعدة: القلم يظهر برضه، والقيمة الحالية هي اللي في الصفحة. أول حفظ بيعمل الصف. */
function pencilsWithoutRows(known) {
  document.querySelectorAll("[data-edit]").forEach(node => {
    const key = node.dataset.edit;
    if (known.has(key)) return;
    known.add(key);
    const kind = node.tagName === "IMG" ? "image" : "text";
    const value = kind === "image" ? node.getAttribute("src") : node.innerHTML;
    pencilFor({key, kind, label: node.dataset.editLabel || key, value, draft: null});
  });
}

/* ---------- إضافة وصفة ---------- */
function openRecipeEditor() {
  const box = make("div");
  box.innerHTML = `
    <h3>وصفة جديدة</h3>
    <p class="bh-key">صفحة وصفة فاضية — اكتب كل حاجة بنفسك</p>
    <label>اسم الوصفة<input type="text" id="bh-r-title" placeholder="مثال: بان كيك الشوفان بالعسل"></label>
    <label>القسم<select id="bh-r-cat">${CATS.map(([v,t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
    <label>الوقت<input type="text" id="bh-r-time" placeholder="مثال: 15 دقيقة"></label>
    <label>المكونات (كل مكوّن في سطر)<textarea id="bh-r-ings" rows="6" placeholder="كوب شوفان&#10;ملعقة عسل"></textarea></label>
    <label>الطريقة (كل خطوة في سطر)<textarea id="bh-r-steps" rows="5" placeholder="اخلط المكونات&#10;اسكبها في الطاسة"></textarea></label>
    <label>صورة الوصفة<input type="file" accept="image/*" id="bh-r-img"></label>
    <p class="bh-err" id="bh-r-err"></p>
    <p class="bh-ok" id="bh-r-ok"></p>
    <div class="bh-ed-row">
      <button type="button" class="primary" id="bh-r-save">حفظ كمسودة</button>
      <button type="button" class="gold" id="bh-r-pub">نشر الوصفة</button>
      <button type="button" id="bh-r-cancel">إلغاء</button>
    </div>`;
  openOverlay(box);
  const err = box.querySelector("#bh-r-err"), ok = box.querySelector("#bh-r-ok");
  const payload = async () => {
    const title = box.querySelector("#bh-r-title").value.trim();
    if (!title) throw new Error("اكتب اسم الوصفة.");
    const file = box.querySelector("#bh-r-img").files[0];
    const image = file ? await upload(file) : null;
    return {
      slug: title.replace(/\s+/g, "-").slice(0, 40) + "-" + Date.now().toString(36),
      title,
      category: box.querySelector("#bh-r-cat").value,
      minutes: box.querySelector("#bh-r-time").value.trim(),
      ingredients: box.querySelector("#bh-r-ings").value.split("\n").map(t => t.trim()).filter(Boolean).map(t => ({t, sku: null})),
      steps: box.querySelector("#bh-r-steps").value.split("\n").map(t => t.trim()).filter(Boolean),
      image,
      products: [],
      status: "draft",
      updated_at: new Date().toISOString()
    };
  };
  const addToPage = row => {
    window.bhAddRecipes?.([{
      id: "db-" + row.slug, num: 900, title: row.title, cat: row.category || "breakfast",
      time: row.minutes || "", photo: row.image || "assets/brand.webp", products: [],
      ings: (row.ingredients || []).map(i => ({t: i.t, sku: i.sku ?? null})),
      method: (row.steps || []).join(" ")
    }]);
    window.bhRecipesRerender?.();
  };
  box.querySelector("#bh-r-cancel").onclick = closeOverlay;
  box.querySelector("#bh-r-save").onclick = async e => {
    e.target.disabled = true; err.textContent = ""; ok.textContent = "";
    try {
      const p = await payload();
      const rows = await api("/rest/v1/site_recipes", {method: "POST", body: [p], prefer: "return=representation"});
      ok.textContent = "اتحفظت كمسودة. مش ظاهرة للناس لحد ما تنشرها.";
      addToPage(rows[0] || p);
      setTimeout(closeOverlay, 900);
    } catch (ex) { err.textContent = ex.message; }
    finally { e.target.disabled = false; }
  };
  box.querySelector("#bh-r-pub").onclick = async e => {
    e.target.disabled = true; err.textContent = ""; ok.textContent = "";
    try {
      const p = {...(await payload()), status: "published", published_at: new Date().toISOString()};
      const rows = await api("/rest/v1/site_recipes", {method: "POST", body: [p], prefer: "return=representation"});
      addToPage(rows[0] || p);
      ok.textContent = "الوصفة اتنشرت وظهرت في صفحة الوصفات.";
      setTimeout(closeOverlay, 900);
    } catch (ex) { err.textContent = ex.message; }
    finally { e.target.disabled = false; }
  };
}

function addRecipeButton() {
  const page = document.getElementById("recipes");
  const head = document.getElementById("rx-page-title");
  if (!page || !head || document.getElementById("bh-add-recipe")) return;
  const b = make("button", "bh-add", "＋ إضافة وصفة");
  b.type = "button"; b.id = "bh-add-recipe";
  b.onclick = () => openRecipeEditor();
  head.insertAdjacentElement("afterend", b);
}


/* ---------- إضافة منتج / عرض (بيكتب في جداول الكاشير عن طريق دوال الإدارة) ---------- */
const SITE_PLACES = categories.filter(([id]) => id !== "bundles").map(([id, label]) => [id, label]);
/* أقسام الكاشير = أقسام الموقع */
const CASH_CATS = [...SITE_PLACES.map(([, label]) => label), "عروض"];

async function rpc(name, body) {
  const res = await send("/rest/v1/rpc/" + name, {method: "POST", body: JSON.stringify(body || {})});
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error((data && (data.message || data.details || data.hint)) || ("خطأ " + res.status));
  return data;
}

function openProductEditor() {
  const box = make("div");
  box.innerHTML = `
    <h3>منتج جديد</h3>
    <p class="bh-key">بيتسجل في الكاشير، ومنه للأسعار والمخزون</p>
    <label>كود المنتج<input type="text" id="bh-p-code" dir="ltr" placeholder="مثال: 120"></label>
    <label>اسم المنتج<input type="text" id="bh-p-name" placeholder="مثال: عسل البرسيم"></label>
    <label>العبوة / الحجم<input type="text" id="bh-p-size" placeholder="مثال: ٥٠٠ جم"></label>
    <label>القسم<select id="bh-p-cat">${CASH_CATS.map(c => `<option value="${c}">${c}</option>`).join("")}</select></label>
    <label>السعر<input type="number" id="bh-p-price" min="0" step="0.5" placeholder="0"></label>
    <label>الصورة (اسم الصورة في الموقع، تقدر تسيبه فاضي)<input type="text" id="bh-p-image" dir="ltr" placeholder="oil-glass-250"></label>
    <label>مكان الظهور في الموقع<select id="bh-p-place">${SITE_PLACES.map(([id,t]) => `<option value="${id}">${t}</option>`).join("")}<option value="">كاشير بس (مش في الموقع)</option></select></label>
    <p class="bh-err" id="bh-p-err"></p>
    <p class="bh-ok" id="bh-p-ok"></p>
    <div class="bh-ed-row">
      <button type="button" class="primary" id="bh-p-save">حفظ المنتج</button>
      <button type="button" id="bh-p-cancel">إلغاء</button>
    </div>`;
  openOverlay(box);
  const err = box.querySelector("#bh-p-err"), ok = box.querySelector("#bh-p-ok");
  box.querySelector("#bh-p-cancel").onclick = closeOverlay;
  box.querySelector("#bh-p-save").onclick = async e => {
    e.target.disabled = true; err.textContent = ""; ok.textContent = "";
    try {
      const price = Number(box.querySelector("#bh-p-price").value);
      if (!box.querySelector("#bh-p-code").value.trim()) throw new Error("اكتب كود المنتج.");
      if (!box.querySelector("#bh-p-name").value.trim()) throw new Error("اكتب اسم المنتج.");
      if (!(price > 0)) throw new Error("اكتب سعر أكبر من صفر.");
      const id = await rpc("app_site_admin_create_product", {
        p_code: box.querySelector("#bh-p-code").value.trim(),
        p_name: box.querySelector("#bh-p-name").value.trim(),
        p_size: box.querySelector("#bh-p-size").value.trim(),
        p_category: box.querySelector("#bh-p-cat").value,
        p_price: price,
        p_image: box.querySelector("#bh-p-image").value.trim() || null,
        p_active: true
      });
      ok.textContent = "المنتج اتسجل في الكاشير: " + (typeof id === "string" ? id.slice(0, 8) : "");
      const place = box.querySelector("#bh-p-place").value;
      if (place) {
        await api("/rest/v1/site_cards?on_conflict=code", {method: "POST",
          body: [{code: box.querySelector("#bh-p-code").value.trim(), category: place, sort: 500, active: true}],
          prefer: "resolution=merge-duplicates,return=minimal"});
        const label = (SITE_PLACES.find(([pid]) => pid === place) || [null, place])[1];
        ok.textContent += " · وظهر في الموقع في «" + label + "»";
      }
    } catch (ex) { err.textContent = ex.message; }
    finally { e.target.disabled = false; }
  };
}

function openOfferEditor() {
  const box = make("div");
  box.innerHTML = `
    <h3>عرض جديد</h3>
    <p class="bh-key">عرض = باكدج من أصناف موجودة، بسعر أقل</p>
    <label>كود العرض<input type="text" id="bh-o-code" dir="ltr" placeholder="مثال: 910"></label>
    <label>اسم العرض<input type="text" id="bh-o-name" placeholder="مثال: باكدج العسل"></label>
    <label>العبوة / الوصف<input type="text" id="bh-o-size" placeholder="مثال: ٣ عبوات"></label>
    <label>سعر العرض<input type="number" id="bh-o-price" min="0" step="0.5" placeholder="0"></label>
    <label>الخصم<input type="number" id="bh-o-disc" min="0" step="0.5" value="0"></label>
    <label>الصورة (اختياري)<input type="text" id="bh-o-image" dir="ltr"></label>
    <label>أصناف العرض (كود الصنف والكمية)<textarea id="bh-o-items" rows="4" dir="ltr" placeholder="065 x1&#10;021 x1"></textarea></label>
    <p class="bh-err" id="bh-o-err"></p>
    <p class="bh-ok" id="bh-o-ok"></p>
    <div class="bh-ed-row">
      <button type="button" class="primary" id="bh-o-save">حفظ العرض</button>
      <button type="button" id="bh-o-cancel">إلغاء</button>
    </div>`;
  openOverlay(box);
  const err = box.querySelector("#bh-o-err"), ok = box.querySelector("#bh-o-ok");
  box.querySelector("#bh-o-cancel").onclick = closeOverlay;
  box.querySelector("#bh-o-save").onclick = async e => {
    e.target.disabled = true; err.textContent = ""; ok.textContent = "";
    try {
      const price = Number(box.querySelector("#bh-o-price").value);
      if (!box.querySelector("#bh-o-code").value.trim()) throw new Error("اكتب كود العرض.");
      if (!(price > 0)) throw new Error("اكتب سعر العرض.");
      const items = box.querySelector("#bh-o-items").value.split("\n").map(l => l.trim()).filter(Boolean).map(line => {
        const m = line.match(/^([0-9A-Za-z\-]+)\s*(?:x|×|\*)?\s*(\d+)?$/);
        if (!m) throw new Error("سطر الأصناف مش مفهوم: " + line);
        return {code: m[1], qty: Number(m[2] || 1)};
      });
      if (!items.length) throw new Error("اكتب أصناف العرض.");
      const id = await rpc("app_site_admin_create_offer", {
        p_code: box.querySelector("#bh-o-code").value.trim(),
        p_name: box.querySelector("#bh-o-name").value.trim(),
        p_size: box.querySelector("#bh-o-size").value.trim(),
        p_price: price,
        p_discount: Number(box.querySelector("#bh-o-disc").value || 0),
        p_image: box.querySelector("#bh-o-image").value.trim() || null,
        p_items: items
      });
      ok.textContent = "العرض اتسجل في الكاشير: " + (typeof id === "string" ? id.slice(0, 8) : "");
    } catch (ex) { err.textContent = ex.message; }
    finally { e.target.disabled = false; }
  };
}

function addShopButtons() {
  const shopHead = document.getElementById("shop-title");
  if (shopHead && !document.getElementById("bh-add-product")) {
    const b = make("button", "bh-add", "＋ إضافة منتج");
    b.type = "button"; b.id = "bh-add-product";
    b.onclick = () => openProductEditor();
    shopHead.insertAdjacentElement("afterend", b);
  }
  const offHead = document.getElementById("offers-title");
  if (offHead && !document.getElementById("bh-add-offer")) {
    const b = make("button", "bh-add", "＋ إضافة عرض");
    b.type = "button"; b.id = "bh-add-offer";
    b.onclick = () => openOfferEditor();
    offHead.insertAdjacentElement("afterend", b);
  }
}

/* ---------- قلم المنتج: السعر وعرض/إخفاء كل حجم (بيتنشر فورًا، وبيغيّر الكاشير) ---------- */
const optionKey = (product, option) => option[3] === null ? product.id : "sku-" + option[3];
const toNumber = text => {
  const t = String(text).trim()
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776)
    .replace("٫", ".");
  return /^\d+(\.\d{1,2})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
};

function reflectInShop(product, option, row, activeChanged) {
  const key = optionKey(product, option);
  const prices = window.bhPrices;
  option[1] = Number(row.price);
  prices?.bySku?.set(key, Number(row.price));
  if (activeChanged) {
    option.hidden = !row.active;
    if (prices?.hidden) {
      const keys = option[3] === null && product.code ? [key, "code:" + product.code] : [key];
      keys.forEach(k => row.active ? prices.hidden.delete(k) : prices.hidden.add(k));
    }
    product.hidden = product.options.every(o => o.hidden);
  }
  window.bhRenderShop?.();
}

async function openPriceEditor(id) {
  const product = products.find(p => String(p.id) === String(id));
  if (!product) return;
  const box = make("div");
  box.innerHTML = `
    <h3>${esc(product.name)}</h3>
    <p class="bh-warn">خلي بالك: الحفظ هنا بيتنشر على الموقع فورًا (مفيش مسودة)، وبيغيّر السعر في الكاشير كمان.</p>
    <div id="bh-pr-rows">بنحمّل الأسعار من الكاشير…</div>
    <p class="bh-warn" id="bh-pr-confirm" hidden></p>
    <p class="bh-err" id="bh-pr-err" role="alert"></p>
    <p class="bh-ok" id="bh-pr-ok" role="status"></p>
    <div class="bh-ed-row">
      <button type="button" class="gold" id="bh-pr-save" disabled>حفظ</button>
      <button type="button" id="bh-pr-cancel">إغلاق</button>
    </div>`;
  openOverlay(box);
  const $ = sel => box.querySelector(sel);
  const save = $("#bh-pr-save"), err = $("#bh-pr-err"), ok = $("#bh-pr-ok"), confirmNote = $("#bh-pr-confirm");
  $("#bh-pr-cancel").onclick = closeOverlay;

  let all;
  try {
    all = await api("/rest/v1/products?select=id,code,name,size_label,category,price,image,active,site_sku");
  } catch (ex) { $("#bh-pr-rows").textContent = ""; err.textContent = ex.message; return; }
  const items = product.options.map(option => ({
    option,
    row: all.find(r => r.site_sku === optionKey(product, option))
      || (option[3] === null && product.code ? all.find(r => String(r.code) === String(product.code)) : undefined)
  }));
  $("#bh-pr-rows").innerHTML = items.map(({option, row}, i) => row
    ? `<fieldset class="bh-size" data-i="${i}"><legend>${esc(option[0] || row.size_label || product.name)}</legend>
        <label>السعر (ج.م.)<input type="text" inputmode="decimal" dir="ltr" data-price value="${esc(row.price)}"></label>
        <label class="bh-check"><input type="checkbox" data-active${row.active !== false ? " checked" : ""}> معروض للبيع</label></fieldset>`
    : `<p class="bh-size">${esc(option[0] || product.name)}: مش متسجل في الكاشير، ومينفعش يتعدل من هنا.</p>`).join("")
    + (items.length ? `<p class="bh-note">لو قفلت كل الأحجام المنتج هيختفي من الصفحة، ومش هترجّعه غير من الكاشير.</p>` : "");

  let armed = null;
  const disarm = () => { armed = null; confirmNote.hidden = true; save.textContent = "حفظ"; };
  const changes = () => {
    const list = [];
    for (const [i, {option, row}] of items.entries()) {
      const set = box.querySelector('fieldset[data-i="' + i + '"]');
      if (!set) continue;
      const text = set.querySelector("[data-price]").value.trim();
      const active = set.querySelector("[data-active]").checked;
      const priceTouched = text !== String(row.price ?? "");
      const activeChanged = active !== (row.active !== false);
      if (!priceTouched && !activeChanged) continue;
      const price = toNumber(text);
      if (price === null) throw new Error("اكتب سعر صحيح أكبر من صفر" + (option[0] ? " لـ " + option[0] : "") + ".");
      const priceChanged = price !== Number(row.price);
      if (!priceChanged && !activeChanged) continue;
      list.push({option, row, set, activeChanged,
        price: priceChanged ? price : row.price,
        active: activeChanged ? active : row.active,
        line: (option[0] || product.name) + ": "
          + [priceChanged ? "السعر من " + row.price + " لـ " + price : "", activeChanged ? (active ? "يتعرض للبيع" : "يتقفل") : ""].filter(Boolean).join("، ")});
    }
    return list;
  };
  box.addEventListener("input", () => { disarm(); err.textContent = ""; ok.textContent = ""; });
  save.disabled = !items.some(item => item.row);
  save.onclick = async e => {
    /* دوسة مزدوجة مش تأكيد */
    if (e.detail > 1) return;
    err.textContent = ""; ok.textContent = "";
    let list;
    try { list = changes(); } catch (ex) { disarm(); err.textContent = ex.message; return; }
    if (!list.length) { disarm(); err.textContent = "مفيش تغيير."; return; }
    if (!armed) {
      armed = list;
      confirmNote.textContent = "هيتغيّر فورًا في الموقع والكاشير — " + list.map(c => c.line).join(" | ");
      confirmNote.hidden = false;
      save.textContent = "أكّد التغيير";
      return;
    }
    disarm();
    save.disabled = true;
    let done = 0;
    try {
      for (const c of list) {
        const r = c.row;
        await rpc("app_site_admin_update_product", {p_id: r.id, p_code: r.code, p_name: r.name, p_size: r.size_label,
          p_category: r.category, p_price: c.price, p_image: r.image, p_active: c.active});
        r.price = c.price; r.active = c.active; done++;
        c.set.querySelector("[data-price]").value = String(c.price);
        reflectInShop(product, c.option, r, c.activeChanged);
      }
      ok.textContent = "اتحفظ، وظاهر دلوقتي في الموقع والكاشير.";
    } catch (ex) { err.textContent = (done ? "اتحفظ " + done + " من " + list.length + " بس. " : "") + ex.message; }
    finally { save.disabled = false; }
  };
}

/* الكروت بتترسم من جديد مع كل فلتر أو بحث، فبنرجّع القلم كل مرة */
function productPencils() {
  const grid = document.getElementById("products");
  if (!grid) return;
  const add = () => grid.querySelectorAll(".pc3").forEach(card => {
    if (card.querySelector(":scope > .bh-pencil")) return;
    const id = card.querySelector(".pc3-photo")?.dataset.product;
    if (!id) return;
    const b = make("button", "bh-pencil bh-prod-pencil", "✎");
    b.type = "button";
    b.title = "تعديل السعر والعرض";
    b.setAttribute("aria-label", "تعديل سعر " + (card.querySelector(".pc3-name")?.textContent || "المنتج"));
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); openPriceEditor(id); };
    card.appendChild(b);
  });
  new MutationObserver(add).observe(grid, {childList: true, subtree: true});
  add();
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
  loadContent().catch(e => {
    const bar = document.querySelector(".bh-editbar");
    if (bar) bar.insertAdjacentHTML("beforeend", `<span style="color:#ffb4a8">${esc(e.message)}</span>`);
  });
  addRecipeButton();
  addShopButtons();
  productPencils();
}

start();
})();
