/* وصفات بيت الهنا: صفحة الوصفات + نافذة الوصفة + "بيدخل في وصفات" جوه صفحة المنتج. */
(() => {
if (typeof recipes === "undefined" || typeof variants === "undefined") return;
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const resolve = key => {
  const v = variants.get(key);
  if (v) return {key, product: v.product, option: v.option};
  const product = catalog.get(key);
  if (!product) return null;
  const option = product.options[0];
  return {key: skuFor(product, option), product, option};
};
const cleanTime = t => String(t || "").replace(/\.$/, "").replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);
const recipeCount = n => n === 1 ? "وصفة واحدة" : n === 2 ? "وصفتين" : new Intl.NumberFormat("ar-EG").format(n) + (n <= 10 ? " وصفات" : " وصفة");
const byId = new Map(recipes.map(r => [r.id, r]));

/* المنتج + الوصفات اللي بيدخل فيها */
window.recipesFor = productId => recipes.filter(r => r.products.some(k => resolve(k)?.product.id === productId));
window.recipeStrip = productId => {
  const list = window.recipesFor(productId).slice(0, 6);
  if (!list.length) return "";
  return `<div class="pp-recipes"><h4>بيدخل في ${recipeCount(list.length)}</h4>
    <div class="rx-mini">${list.map(r => `<button type="button" class="rx-chip" data-recipe="${r.id}"><img src="${r.photo}" alt="" loading="lazy" width="56" height="56"><span><b>${esc(r.title)}</b><small>${esc(cleanTime(r.time))}</small></span></button>`).join("")}</div></div>`;
};

/* الصفحة */
const page = document.getElementById("recipes");
if (page) {
  const chips = page.querySelector(".rx-cats"), grid = page.querySelector(".rx-grid");
  let cat = "all";
  chips.innerHTML = recipeCategories.map(([id, label]) => `<button type="button" data-rx-cat="${id}" aria-pressed="${id === cat}">${esc(label)}</button>`).join("");
  const render = () => {
    grid.innerHTML = recipes.filter(r => cat === "all" || r.cat === cat).map(r => `
      <button type="button" class="rx-card" data-recipe="${r.id}">
        <img src="${r.photo}" alt="" loading="lazy" width="320" height="240">
        <span class="rx-body"><b>${esc(r.title)}</b><small>⏱ ${esc(cleanTime(r.time))} · ${r.products.length === 1 ? "منتج واحد" : r.products.length === 2 ? "منتجين" : new Intl.NumberFormat("ar-EG").format(r.products.length) + " منتجات"} من عندنا</small></span>
      </button>`).join("");
  };
  chips.addEventListener("click", e => {
    const b = e.target.closest("[data-rx-cat]"); if (!b) return;
    cat = b.dataset.rxCat;
    chips.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    render();
  });
  render();
  /* شريط وصفات صغير في الرئيسية */
  const teaser = document.getElementById("rx-teaser");
  /* وصفات كبيرة في الرئيسية: كارت صورة بعرض الشاشة تقريبًا */
  const pick = [...recipeCategories.filter(([id]) => id !== "all").map(([id]) => recipes.find(r => r.cat === id)).filter(Boolean), ...recipes].filter((r, i, a) => a.indexOf(r) === i).slice(0, 6);
  if (teaser) teaser.innerHTML = pick.map(r => `<button type="button" class="rxb-card" data-recipe="${r.id}">
    <img src="${r.photo}" alt="" loading="lazy" width="640" height="480">
    <span class="rxb-txt"><b>${esc(r.title)}</b><small>⏱ ${esc(cleanTime(r.time))} · ${r.products.length === 1 ? "منتج واحد" : r.products.length === 2 ? "منتجين" : new Intl.NumberFormat("ar-EG").format(r.products.length) + " منتجات"} من عندنا</small></span>
    <span class="rxb-go" aria-hidden="true">شوف الوصفة</span></button>`).join("");
}

/* نافذة الوصفة */
const dlg = document.createElement("dialog");
dlg.className = "rx-dialog"; dlg.setAttribute("aria-labelledby", "rx-title");
document.body.append(dlg);
function openRecipe(id) {
  const r = byId.get(id); if (!r) return;
  const items = r.products.map(resolve).filter(Boolean);
  dlg.innerHTML = `<div class="rx-sheet">
    <button type="button" class="rx-x" aria-label="إغلاق" data-rx-close>✕</button>
    <img class="rx-hero" src="${r.photo}" alt="" width="640" height="420">
    <div class="rx-in">
      <h2 id="rx-title">${esc(r.title)}</h2>
      <p class="rx-meta">⏱ ${esc(cleanTime(r.time))}</p>
      <h3>المكونات</h3>
      <ul class="rx-ings">${r.ings.map(i => {
        const it = i.sku ? resolve(i.sku) : null;
        return `<li>${esc(cleanTime(i.t))}${it ? ` <button type="button" class="rx-prod" data-rx-open="${it.key}">من بيت الهنا: ${esc(it.product.name)}</button>` : ""}</li>`;
      }).join("")}</ul>
      <h3>الطريقة</h3>
      <p class="rx-method">${esc(r.method)}</p>
      ${items.length ? `<div class="rx-buy"><div class="rx-buy-list">${items.map(it => `<span>${photo(imageOf(it.key) ?? it.product.image, "rx-buy-ph")}<small>${esc(it.product.name)}</small></span>`).join("")}</div>
      <button type="button" class="cta-honey" data-rx-add="${items.map(it => it.key).join(",")}">ضيف مكونات الوصفة للسلة · ${money(items.reduce((s, it) => s + it.option[1], 0))}</button></div>` : ""}
    </div></div>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector(".rx-sheet").scrollTop = 0;
}
dlg.addEventListener("click", e => {
  if (e.target === dlg || e.target.closest("[data-rx-close]")) return dlg.close();
  const add = e.target.closest("[data-rx-add]");
  if (add) {
    const keys = add.dataset.rxAdd.split(",");
    if (addCartSelection(keys)) { renderCart?.(); toast("اتضافت مكونات الوصفة للسلة 🛒"); add.textContent = "اتضافت ✓"; }
    return;
  }
  const op = e.target.closest("[data-rx-open]");
  if (op) { dlg.close(); const v = variants.get(op.dataset.rxOpen); location.hash = v?.option[3] != null ? "#sku=" + v.option[3] : productHash(v?.product.id ?? op.dataset.rxOpen); }
});
document.addEventListener("click", e => {
  const b = e.target.closest("[data-recipe]");
  if (!b || dlg.contains(b)) return;
  e.preventDefault();
  const pd = document.getElementById("product-dialog");
  if (pd?.open && pd.contains(b)) { pd.close(); history.replaceState(null, "", location.pathname + "#recipes"); }
  openRecipe(b.dataset.recipe);
});
window.openRecipe = openRecipe;
})();
