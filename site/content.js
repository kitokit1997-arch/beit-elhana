/* محتوى الموقع من قاعدة البيانات المشتركة: نصوص وصور ووصفات تتعدل من صفحة الإدارة
   من غير أي نشر كود. لو القاعدة مش متاحة، الصفحة بتفضل زي ما هي. */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const SESSION_KEY = "bh-session-v1";
const params = new URLSearchParams(location.search);
const preview = params.get("preview") === "1";

const live = (store, key) => {
  try {
    const s = JSON.parse(store().getItem(key) || "null");
    return s && s.access_token && (!s.expires_at || Date.now() < s.expires_at - 60000) ? s.access_token : null;
  } catch { return null; }
};
/* المعاينة مفتوحة من وضع التعديل: دخول الإدارة بتاع النافذة دي الأول (edit.js) */
const token = preview && (live(() => sessionStorage, "bh-edit-grant-v1") || live(() => sessionStorage, "bh-edit-session-v1")) || live(() => localStorage, SESSION_KEY);

function headers(auth) {
  const h = {apikey: KEY, Accept: "application/json"};
  if (auth && token) h.Authorization = "Bearer " + token;
  return h;
}

function applyText(key, value, kind) {
  if (value === null || value === undefined) return;
  const nodes = document.querySelectorAll('[data-edit="' + key + '"]');
  if (!nodes.length) return;
  nodes.forEach(node => {
    if (kind === "image") {
      const img = node.tagName === "IMG" ? node : node.querySelector("img");
      if (img) img.src = value;
    } else {
      node.innerHTML = value;
    }
  });
}

function banner() {
  if (document.getElementById("bh-preview-bar")) return;
  const bar = document.createElement("div");
  bar.id = "bh-preview-bar";
  bar.innerHTML = '<span>معاينة: التغييرات دي لسه مش منشورة</span><a href="' + location.pathname + location.hash + '">خروج من المعاينة</a>';
  document.body.appendChild(bar);
  document.body.classList.add("bh-previewing");
}

/* 1) النصوص والصور */
const contentUrl = preview && token
  ? URL + "/rest/v1/site_content?select=key,kind,value,draft&limit=500"
  : URL + "/rest/v1/site_content_public?select=key,kind,value&limit=500";

/* في وضع التعديل edit.js هو اللي بيعرض النصوص بمسوداتها، فمانكتبش المنشور فوقها */
if (params.get("edit") !== "1") fetch(contentUrl, {headers: headers(preview)})
  .then(res => res.ok ? res.json() : [])
  .then(rows => {
    if (!Array.isArray(rows) || !rows.length) return;
    let anyDraft = false;
    for (const row of rows) {
      const value = row.draft !== undefined && row.draft !== null ? row.draft : row.value;
      if (row.draft !== undefined && row.draft !== null) anyDraft = true;
      applyText(row.key, value, row.kind);
    }
    if (preview && anyDraft) banner();
  })
  .catch(() => {});

/* 2) الوصفات المضافة من صفحة الإدارة */
const recipesUrl = preview && token
  ? URL + "/rest/v1/site_recipes?select=*&order=sort.asc&limit=500"
  : URL + "/rest/v1/site_recipes_public?select=id,slug,title,category,minutes,ingredients,steps,products,image,sort&order=sort.asc&limit=500";

fetch(recipesUrl, {headers: headers(preview)})
  .then(res => res.ok ? res.json() : [])
  .then(rows => {
    if (!Array.isArray(rows) || !rows.length) return;
    const list = rows
      .map(row => {
        const src = row.draft && typeof row.draft === "object" ? row.draft : row;
        if (preview && row.draft) banner();
        if (!preview && row.status && row.status !== "published") return null;
        const ings = Array.isArray(src.ingredients) ? src.ingredients : [];
        return {
          id: "db-" + (src.slug || row.slug || row.id),
          num: 900 + (Number(src.sort) || 0),
          title: src.title,
          cat: src.category || "breakfast",
          time: src.minutes || "",
          photo: src.image || "assets/brand.webp",
          products: Array.isArray(src.products) ? src.products : [],
          ings: ings.map(item => typeof item === "string" ? {t: item, sku: null} : {t: item.t || "", sku: item.sku || null}),
          method: Array.isArray(src.steps) ? src.steps.join(" ") : (src.steps || "")
        };
      })
      .filter(Boolean);
    if (!list.length) return;
    window.bhAddRecipes?.(list);
    window.bhRecipesRerender?.();
  })
  .catch(() => {});

window.bhContentReady = true;
})();
