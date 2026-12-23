/* تعديلات المدير على المنتجات والوصفات والأقسام والبانر والفروع والتواصل (صفوف x.* في site_content).
   بيتحمّل بس لو فيه تعديل منشور. كل نص هنا عادي: العلامات بتتشال قبل ما يدخل الصفحة. */
(() => {
const clean = (v, max = 1200) => String(v ?? "").replace(/[<>"]/g, "").trim().slice(0, max);
const link = v => /^https:\/\/[^\s"'<>\\]+$/.test(v ?? "") ? v : "";
const pic = v => /^([\w-]+|https:\/\/[\w./%-]+)$/.test(v ?? "") ? v : "";
const optKey = (product, option) => option[3] === null ? String(product.id) : "sku-" + option[3];
const setImg = (img, name) => {
  if (!img || !pic(name)) return;
  const url = assetUrl(name);
  img.removeAttribute("srcset"); delete img.dataset.srcset;
  if (img.dataset.later) img.dataset.later = url;
  else if (img.dataset.src && !img.getAttribute("src")) img.dataset.src = url;
  else img.src = url;
};
const text = (el, v) => { if (el && clean(v)) el.textContent = clean(v); };

const apply = {
  product(id, d, edit) {
    const p = products.find(x => String(x.id) === id);
    if (!p) return;
    if (clean(d.name)) p.name = clean(d.name, 120);
    if (categories.some(([c]) => c === d.category) && !isOffer(p)) p.category = d.category;
    for (const o of p.options) {
      const k = optKey(p, o);
      if (clean(d.sizes?.[k])) o[0] = clean(d.sizes[k], 60);
      if (pic(d.images?.[k])) o[4] = d.images[k];
    }
    const main = pic(d.images?.[optKey(p, p.options[0])]);
    if (main) { p.image = main; delete p.imageNote; }
    if (clean(d.desc)) {
      p.description = clean(d.desc);
      p.content = {highlights: [], uses: [], note: "", sources: [], ...p.content, intro: p.description};
    }
    if (edit) p.editHidden = !!d.hidden; else p.siteHidden = !!d.hidden;
    return "shop";
  },
  comps(id, d) {
    const p = products.find(x => String(x.id) === id);
    if (p && Array.isArray(d.skus) && d.skus.length && d.skus.every(n => variants.has("sku-" + n))) p.components = d.skus.map(Number);
    return "shop";
  },
  recipe(id, d, edit) {
    const at = recipes.findIndex(r => r.id === id);
    if (at < 0 || !d.hidden) return;
    if (edit) recipes[at].editHidden = true; else recipes.splice(at, 1);
    return "recipes";
  },
  cat(id, d) {
    const c = categories.find(([x]) => x === id);
    if (!c) return;
    const chip = document.querySelector(`.cat-chip[data-filter="${id}"]`);
    if (clean(d.label)) { c[1] = clean(d.label, 60); categoryLabel.set(id, c[1]); text(chip?.querySelector(".cc-label"), c[1]); }
    if (pic(d.image)) { c[2] = d.image; setImg(chip?.querySelector("img"), d.image); }
    return "shop";
  },
  rxcat(id, d) {
    const c = recipeCategories.find(([x]) => x === id);
    if (!c || !clean(d.label)) return;
    c[1] = clean(d.label, 60);
    text(document.querySelector(`[data-rx-cat="${id}"]`), c[1]);
    return "recipes";
  },
  hero(id, d) {
    const s = [...document.querySelectorAll(".hero-slide")].find(x => x.dataset.hero === id);
    if (!s) return;
    text(s.querySelector(".cap-before b"), d.name); text(s.querySelector(".cap-after p"), d.line);
    [["bad", d.before], ["good", d.after]].forEach(([cls, list]) => {
      if (Array.isArray(list)) s.querySelectorAll(`.${cls} .stk span`).forEach((el, i) => text(el, list[i]));
    });
    setImg(s.querySelector(".coin-front img"), d.front); setImg(s.querySelector(".coin-back img"), d.back);
  },
  branch(id, d) {
    const chip = document.querySelector(`.br-chip[data-branch="${id}"]`);
    if (!chip) return;
    if (clean(d.name)) chip.lastChild.textContent = clean(d.name, 60);
    for (const k of ["addr", "place", "hours", "q"]) if (clean(d[k])) chip.dataset[k] = clean(d[k], 300);
    if (link(d.link)) chip.dataset.link = d.link;
    window.bhPickBranch?.();
  },
  contact(_, d) {
    const num = v => latinDigits(v).replace(/\D/g, "");
    const phone = num(d.phone), wa = num(d.whatsapp).replace(/^0(?=1)/, "20");
    if (phone.length >= 5) {
      window.bhPhone = phone;
      document.querySelectorAll('a[href^="tel:"]').forEach(a => { a.href = "tel:" + phone; if (a.ariaLabel) a.ariaLabel = "اتصل بنا: " + phone; });
      text(document.querySelector('[data-edit="contact.phone"]'), phone);
    }
    if (wa.length >= 10) {
      whatsapp = window.bhWa = "https://wa.me/" + wa;
      document.querySelectorAll('a[href^="https://wa.me/"]').forEach(a => { a.href = whatsapp + new URL(a.href).search; });
    }
    [["so-fb", d.facebook], ["so-ig", d.instagram], ["so-gr", d.group]].forEach(([cls, v]) => { if (link(v)) document.querySelectorAll("a." + cls).forEach(a => { a.href = v; }); });
  },
  offers(_, d) {
    for (const k of ["honey", "bundles"]) if (clean(d[k])) offerTitles[k] = clean(d[k], 60);
    return "shop";
  }
};

/* edit: وضع التعديل بيعرض المخفي بعلامة بدل ما يشيله */
window.bhSiteData = async (rows, edit) => {
  await Promise.all([window.bhCardsReady, window.bhPrices?.ready]);
  const todo = new Set();
  for (const {key, value} of rows) {
    const [, type, ...id] = key.split(".");
    try { const d = JSON.parse(value); if (d && Object.hasOwn(apply, type)) todo.add(apply[type](id.join("."), d, edit)); } catch {}
  }
  if (todo.has("shop")) {
    window.bhRebuildShop();
    if (!edit) window.bhApplyDbPrices();
    window.bhRenderShop();
    window.bhHomeCats?.();
    document.querySelectorAll(".hero-slide").forEach(s => text(s.querySelector(".cap-after b"), variants.get(s.dataset.hero)?.product.name));
    if (document.getElementById("product-dialog").open && isProductHash(location.hash)) { displayedProduct = undefined; syncProductFromUrl(); }
  }
  if (todo.has("recipes")) { window.bhRecipesIndex?.(); window.bhRecipesRerender?.(); }
};
window.bhOptKey = optKey;
})();
