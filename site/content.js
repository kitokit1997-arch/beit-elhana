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

/* النص المحفوظ بيتعرض بوسوم التلوين بس (b/em/span/bdi/br) وكلاس بسيط. أي وسم أو خاصية تانية بتتشال */
function safeHtml(html) {
  const out = document.createDocumentFragment();
  const walk = (from, to) => from.childNodes.forEach(n => {
    if (n.nodeType === 3) return to.append(n.data);
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|IFRAME)$/i.test(n.nodeName)) return;
    if (!/^(B|STRONG|EM|I|SMALL|BDI|SPAN|BR)$/.test(n.nodeName)) return walk(n, to);
    const el = document.createElement(n.nodeName), cls = n.getAttribute("class");
    if (cls && /^[\w -]+$/.test(cls)) el.className = cls;
    walk(n, el);
    to.append(el);
  });
  walk(new DOMParser().parseFromString(String(html ?? ""), "text/html").body, out);
  return out;
}
const safeImg = v => /^(assets\/[\w./-]+|https:\/\/[\w./%-]+)$/.test(v ?? "") ? v : "";
Object.assign(window, {bhSafeHtml: safeHtml, bhSafeImg: safeImg, bhApplyText: applyText});

function applyText(key, value, kind) {
  if (value === null || value === undefined) return;
  const nodes = document.querySelectorAll('[data-edit="' + key + '"]');
  if (!nodes.length) return;
  nodes.forEach(node => {
    if (kind === "image") {
      const src = safeImg(value);
      if (!src) return;
      let img = node.tagName === "IMG" ? node : node.querySelector("img");
      if (!img) { img = new Image(); img.alt = ""; img.style.cssText = "width:100%;height:100%;object-fit:cover;border-radius:inherit"; node.replaceChildren(img); }
      delete img.dataset.src;
      img.src = src;
    } else {
      node.replaceChildren(safeHtml(value));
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
const editing = params.get("edit") === "1";
const content = editing ? null : fetch(contentUrl, {headers: headers(preview)})
  .then(res => res.ok ? res.json() : [])
  .then(rows => {
    if (!Array.isArray(rows) || !rows.length) return;
    let anyDraft = false;
    const extra = [];
    for (const row of rows) {
      const value = row.draft !== undefined && row.draft !== null ? row.draft : row.value;
      if (row.draft !== undefined && row.draft !== null) anyDraft = true;
      if (row.key.startsWith("x.")) extra.push({key: row.key, value});
      else applyText(row.key, value, row.kind);
    }
    if (preview && anyDraft) banner();
    return extra;
  })
  .catch(() => {});

/* صف من قاعدة البيانات = وصفة بشكل recipes.js. الرقم r01 معناه نسخة معدّلة من وصفة أصلية */
const recipeFrom = window.bhRecipeFrom = src => {
  const slug = String(src.slug || "").replace(/[^\p{L}\p{N}-]/gu, "");
  return {
    id: /^r\d\d$/.test(slug) ? slug : "db-" + slug,
    num: 900 + (Number(src.sort) || 0),
    title: src.title,
    cat: src.category || "breakfast",
    time: src.minutes || "",
    photo: safeImg(src.image) || "assets/brand.webp",
    products: Array.isArray(src.products) ? src.products : [],
    ings: (Array.isArray(src.ingredients) ? src.ingredients : []).map(item => typeof item === "string" ? {t: item, sku: null} : {t: item.t || "", sku: item.sku || null}),
    method: Array.isArray(src.steps) ? src.steps.join("\n") : (src.steps || "")
  };
};

/* 2) الوصفات المضافة من صفحة الإدارة */
const recipesUrl = preview && token
  ? URL + "/rest/v1/site_recipes?select=*&order=sort.asc&limit=500"
  : URL + "/rest/v1/site_recipes_public?select=id,slug,title,category,minutes,ingredients,steps,products,image,sort&order=sort.asc&limit=500";

const added = editing ? null : fetch(recipesUrl, {headers: headers(preview)})
  .then(res => res.ok ? res.json() : [])
  .then(rows => {
    if (!Array.isArray(rows) || !rows.length) return;
    const list = rows
      .map(row => {
        const src = row.draft && typeof row.draft === "object" ? row.draft : row;
        if (preview && row.draft) banner();
        if (!preview && row.status && row.status !== "published") return null;
        return recipeFrom({...src, slug: src.slug || row.slug || row.id});
      })
      .filter(Boolean);
    if (!list.length) return;
    window.bhAddRecipes?.(list);
    window.bhRecipesRerender?.();
  })
  .catch(() => {});

/* 3) تعديلات المنتجات والأقسام والبانر والفروع: الملف بتاعها بيتحمّل بس لو فيه تعديل منشور */
Promise.all([content, added]).then(([extra]) => {
  if (!extra?.length) return;
  const s = document.createElement("script");
  s.src = "site-data.js?v=1";
  s.onload = () => window.bhSiteData(extra);
  document.head.append(s);
});

window.bhContentReady = true;
})();
