/* إدارة محتوى الموقع: نصوص، صور، وصفات — بمسودة ومعاينة قبل النشر */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const SESSION_KEY = "bh-session-v1";
const BUCKET = "site-media";
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch {}

const $ = sel => document.querySelector(sel);
const el = (tag, attrs = {}, html) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (html !== undefined) node.innerHTML = html;
  return node;
};

function saveSession(next) {
  session = next || null;
  try { if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session)); else localStorage.removeItem(SESSION_KEY); } catch {}
}

async function token() {
  if (!session) return null;
  if (session.expires_at && Date.now() < session.expires_at - 60000) return session.access_token;
  if (!session.refresh_token) { saveSession(null); return null; }
  const res = await fetch(URL + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST", headers: {apikey: KEY, "Content-Type": "application/json"},
    body: JSON.stringify({refresh_token: session.refresh_token})
  });
  if (!res.ok) { saveSession(null); return null; }
  const data = await res.json();
  saveSession({...session, access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Date.now() + (data.expires_in || 3600) * 1000});
  return session.access_token;
}

async function api(path, {method = "GET", body, headers = {}} = {}) {
  const t = await token();
  const res = await fetch(URL + path, {
    method,
    headers: {apikey: KEY, "Content-Type": "application/json", ...(t ? {Authorization: "Bearer " + t} : {}), ...headers},
    body: body === undefined ? undefined : JSON.stringify(body)
  });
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.msg || "بيانات الدخول غلط");
  saveSession({access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Date.now() + (data.expires_in || 3600) * 1000, email});
}

async function upload(file) {
  const t = await token();
  const clean = file.name.replace(/[^\w.\-]+/g, "-").toLowerCase();
  const path = Date.now() + "-" + clean;
  const res = await fetch(URL + "/storage/v1/object/" + BUCKET + "/" + path, {
    method: "POST",
    headers: {apikey: KEY, Authorization: "Bearer " + t, "Content-Type": file.type || "application/octet-stream", "x-upsert": "true"},
    body: file
  });
  if (!res.ok) throw new Error("الصورة ما اترفعتش: " + (await res.text()).slice(0, 120));
  return URL + "/storage/v1/object/public/" + BUCKET + "/" + path;
}

/* ---------------- النصوص والصور ---------------- */
const CONTENT_LABELS = {
  "hero.eyebrow": "الصفحة الرئيسية · السطر الصغير فوق العنوان",
  "hero.title": "الصفحة الرئيسية · العنوان الكبير",
  "offers.title": "الصفحة الرئيسية · عنوان الهدايا",
  "about.image": "من نحن · الصورة",
  "about.title": "من نحن · العنوان",
  "about.lead": "من نحن · السطر التعريفي",
  "about.mission": "من نحن · المهمة",
  "about.message": "من نحن · الرسالة",
  "contact.phone": "أرقام التواصل · رقم التليفون",
  "recipes.lead": "الوصفات · السطر التعريفي",
  "footer.note": "الفوتر · سطر الإطلاق والتنفيذ"
};

async function loadContent() {
  const box = $("#ad-content");
  box.innerHTML = '<p class="ad-muted">بنحمّل…</p>';
  const rows = await api("/rest/v1/site_content?select=key,kind,label,value,draft&order=key.asc");
  if (!rows.length) { box.innerHTML = '<p class="ad-muted">مفيش عناصر محتوى مسجلة.</p>'; return; }
  box.innerHTML = "";
  for (const row of rows) {
    const kind = row.kind || "text";
    const label = row.label || CONTENT_LABELS[row.key] || row.key;
    const current = row.draft !== null && row.draft !== undefined ? row.draft : row.value;
    const card = el("article", {class: "ad-card ad-item"});
    card.innerHTML = `
      <header><b>${esc(label)}</b><span class="ad-key">${esc(row.key)}</span>${row.draft !== null && row.draft !== undefined ? '<span class="ad-badge">مسودة</span>' : ""}</header>
      <div class="ad-row">
        <div class="ad-prev" data-prev></div>
        <div class="ad-fields">
          ${kind === "image"
            ? '<label>صورة جديدة<input type="file" accept="image/*" data-file></label><p class="ad-muted" data-filename></p>'
            : '<label>النص<textarea rows="4" data-text></textarea></label>'}
        </div>
      </div>
      <footer class="ad-btns">
        <button class="ad-primary" data-save>حفظ كمسودة</button>
        <button class="ad-ghost" data-preview>معاينة على الموقع</button>
        <button class="ad-ghost" data-publish ${row.draft === null || row.draft === undefined ? "disabled" : ""}>نشر</button>
        <button class="ad-ghost" data-discard ${row.draft === null || row.draft === undefined ? "disabled" : ""}>إلغاء المسودة</button>
      </footer>
      <p class="ad-err" data-err></p>`;
    const prev = card.querySelector("[data-prev]");
    const paintPrev = value => {
      if (kind === "image") prev.innerHTML = value ? `<img src="${esc(value)}" alt="">` : '<span class="ad-muted">مفيش صورة</span>';
      else prev.innerHTML = value || '<span class="ad-muted">فاضي</span>';
    };
    paintPrev(current);
    if (kind !== "image") card.querySelector("[data-text]").value = current || "";

    const err = msg => { card.querySelector("[data-err]").textContent = msg || ""; };

    card.querySelector("[data-save]").onclick = async event => {
      event.target.disabled = true; err("");
      try {
        let value;
        if (kind === "image") {
          const file = card.querySelector("[data-file]").files[0];
          if (!file) throw new Error("اختار صورة الأول.");
          value = await upload(file);
        } else {
          value = card.querySelector("[data-text]").value;
        }
        await api("/rest/v1/site_content?on_conflict=key", {method: "POST", body: [{key: row.key, kind, label, draft: value, updated_at: new Date().toISOString()}],
          headers: {Prefer: "resolution=merge-duplicates,return=minimal"}});
        paintPrev(value);
        loadContent();
      } catch (e) { err(e.message); }
      finally { event.target.disabled = false; }
    };

    card.querySelector("[data-preview]").onclick = () => {
      window.open("index.html?preview=1#" + (location.hash || ""), "_blank", "noopener");
    };

    card.querySelector("[data-publish]").onclick = async event => {
      event.target.disabled = true; err("");
      try {
        const fresh = await api("/rest/v1/site_content?select=key,value,draft&key=eq." + encodeURIComponent(row.key));
        const draft = fresh[0]?.draft;
        if (draft === null || draft === undefined) throw new Error("مفيش مسودة تنشر.");
        await api("/rest/v1/site_content?key=eq." + encodeURIComponent(row.key), {method: "PATCH",
          body: {value: draft, draft: null, published_at: new Date().toISOString(), updated_at: new Date().toISOString()},
          headers: {Prefer: "return=minimal"}});
        loadContent();
      } catch (e) { err(e.message); }
      finally { event.target.disabled = false; }
    };

    card.querySelector("[data-discard]").onclick = async event => {
      event.target.disabled = true; err("");
      try {
        await api("/rest/v1/site_content?key=eq." + encodeURIComponent(row.key), {method: "PATCH", body: {draft: null}, headers: {Prefer: "return=minimal"}});
        loadContent();
      } catch (e) { err(e.message); }
      finally { event.target.disabled = false; }
    };

    box.appendChild(card);
  }
}

/* ---------------- الوصفات ---------------- */
const CATS = [["breakfast","فطار الهنا"],["lunch","سفرة الهنا"],["dinner","عشا الهنا"],["salads","سلطات الهنا"],["touch","لمسة الهنا"],["snacks","سناكس الهنا"],["sweets","حلا الهنا"],["drinks","مشروبات الهنا"]];

async function loadRecipes() {
  const box = $("#ad-recipes");
  box.innerHTML = '<p class="ad-muted">بنحمّل…</p>';
  const rows = await api("/rest/v1/site_recipes?select=*&order=sort.asc");
  box.innerHTML = `
    <article class="ad-card">
      <h2>وصفة جديدة</h2>
      <form id="ad-recipe-form" class="ad-form">
        <label>اسم الوصفة<input name="title" required></label>
        <label>القسم<select name="category">${CATS.map(([v,t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
        <label>الوقت<input name="minutes" placeholder="مثال: 15 دقيقة"></label>
        <label>المكونات (كل مكوّن في سطر)<textarea name="ingredients" rows="6"></textarea></label>
        <label>الطريقة<textarea name="steps" rows="4"></textarea></label>
        <label>صورة الوصفة<input type="file" name="image" accept="image/*"></label>
        <p class="ad-err" data-err></p>
        <button class="ad-primary" type="submit">حفظ كمسودة</button>
      </form>
    </article>
    <h2 class="ad-h2">الوصفات المضافة (${rows.length})</h2>
    <div id="ad-recipe-list"></div>`;
  const list = box.querySelector("#ad-recipe-list");
  if (!rows.length) list.innerHTML = '<p class="ad-muted">مفيش وصفات مضافة من الإدارة لسه. وصفات الموقع الأصلية زي ما هي.</p>';

  box.querySelector("#ad-recipe-form").onsubmit = async event => {
    event.preventDefault();
    const form = event.target;
    const err = form.querySelector("[data-err]");
    err.textContent = "";
    const data = new FormData(form);
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const file = form.querySelector("[name=image]").files[0];
      const image = file ? await upload(file) : null;
      const payload = {
        slug: String(data.get("title") || "").trim().replace(/\s+/g, "-").slice(0, 40) + "-" + Date.now().toString(36),
        title: String(data.get("title") || "").trim(),
        category: data.get("category"),
        minutes: String(data.get("minutes") || "").trim(),
        ingredients: String(data.get("ingredients") || "").split("\n").map(t => t.trim()).filter(Boolean).map(t => ({t, sku: null})),
        steps: String(data.get("steps") || "").split("\n").map(t => t.trim()).filter(Boolean),
        image,
        status: "draft",
        updated_at: new Date().toISOString()
      };
      if (!payload.title) throw new Error("اكتب اسم الوصفة.");
      await api("/rest/v1/site_recipes", {method: "POST", body: [payload], headers: {Prefer: "return=minimal"}});
      loadRecipes();
    } catch (e) { err.textContent = e.message; }
    finally { button.disabled = false; }
  };

  for (const row of rows) {
    const card = el("article", {class: "ad-card ad-item"});
    const published = row.status === "published";
    card.innerHTML = `
      <header><b>${esc(row.title)}</b><span class="ad-key">${esc(row.category || "")}</span><span class="ad-badge ${published ? "ok" : ""}">${published ? "منشورة" : "مسودة"}</span></header>
      <div class="ad-row">
        <div class="ad-prev">${row.image ? `<img src="${esc(row.image)}" alt="">` : '<span class="ad-muted">مفيش صورة</span>'}</div>
        <div class="ad-fields"><p class="ad-muted">${(row.ingredients || []).length} مكوّن · ${(row.steps || []).length} خطوة</p></div>
      </div>
      <footer class="ad-btns">
        <button class="ad-ghost" data-preview>معاينة على الموقع</button>
        <button class="ad-primary" data-publish ${published ? "disabled" : ""}>نشر</button>
        <button class="ad-ghost" data-hide ${published ? "" : "disabled"}>إخفاء</button>
      </footer>
      <p class="ad-err" data-err></p>`;
    card.querySelector("[data-preview]").onclick = () => window.open("index.html?preview=1#recipes", "_blank", "noopener");
    card.querySelector("[data-publish]").onclick = async event => {
      event.target.disabled = true;
      try {
        await api("/rest/v1/site_recipes?id=eq." + row.id, {method: "PATCH", body: {status: "published", published_at: new Date().toISOString()}, headers: {Prefer: "return=minimal"}});
        loadRecipes();
      } catch (e) { card.querySelector("[data-err]").textContent = e.message; event.target.disabled = false; }
    };
    card.querySelector("[data-hide]").onclick = async event => {
      event.target.disabled = true;
      try {
        await api("/rest/v1/site_recipes?id=eq." + row.id, {method: "PATCH", body: {status: "draft"}, headers: {Prefer: "return=minimal"}});
        loadRecipes();
      } catch (e) { card.querySelector("[data-err]").textContent = e.message; event.target.disabled = false; }
    };
    list.appendChild(card);
  }
}

/* ---------------- التبويبات والدخول ---------------- */
function showApp() {
  $("#ad-login").hidden = true;
  $("#ad-app").hidden = false;
  $("#ad-out").hidden = false;
  loadContent().catch(e => { $("#ad-content").innerHTML = '<p class="ad-err">' + esc(e.message) + "</p>"; });
  loadRecipes().catch(() => {});
}

document.querySelectorAll(".ad-tabs button").forEach(button => {
  button.onclick = () => {
    document.querySelectorAll(".ad-tabs button").forEach(b => b.classList.toggle("on", b === button));
    $("#ad-content").hidden = button.dataset.tab !== "content";
    $("#ad-recipes").hidden = button.dataset.tab !== "recipes";
  };
});

$("#ad-login-form").onsubmit = async event => {
  event.preventDefault();
  const form = event.target;
  const err = $("#ad-login-err");
  err.textContent = "";
  const data = new FormData(form);
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    await signIn(String(data.get("email") || "").trim(), String(data.get("password") || ""));
    const admins = await api("/rest/v1/site_admins?select=user_id");
    if (!admins.length) {
      saveSession(null);
      throw new Error("الحساب ده مش من إدارة الموقع.");
    }
    showApp();
  } catch (e) { err.textContent = e.message; }
  finally { button.disabled = false; }
};

$("#ad-out").onclick = () => { saveSession(null); location.reload(); };

(async () => {
  if (session) {
    try {
      const admins = await api("/rest/v1/site_admins?select=user_id");
      if (admins.length) { showApp(); return; }
    } catch {}
    saveSession(null);
  }
})();
})();
