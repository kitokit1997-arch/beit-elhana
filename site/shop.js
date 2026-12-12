const zones = {
  cairo:["القاهرة والجيزة",74,"1–2 يوم"],
  shorouk:["الشروق",81,"المدة بتتأكد حسب العنوان"],
  suburbs:["باقي ضواحي القاهرة والجيزة",81,"المدة بتتأكد حسب العنوان"],
  alex:["الإسكندرية",92,"المدة بتتأكد حسب العنوان"],
  canal:["مدن القناة",99,"2–3 أيام"],
  delta:["الدلتا",106,"2–3 أيام"],
  upper:["شمال الصعيد",123,"3–5 أيام"],
  south:["قنا والأقصر وأسوان",147,"3–5 أيام"],
  borders:["المحافظات الحدودية",164,"5–7 أيام"],
  sinai:["جنوب سيناء",196,"المدة بتتأكد حسب العنوان"]
};

const FREE_SHIPPING_MIN = null; // ج.م. : حد الشحن المجاني. مش متسجل في أي مكان، فالشريط مخفي لحد ما يتحدد.
const get = id => document.getElementById(id);
/* كل الأرقام في الموقع بالأرقام الإنجليزية 0-9 مع فاصل الآلاف "," (طلب المالك) */
const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
const money = value => number.format(value) + " ج.م.";
const latinDigits = value => String(value ?? "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/٫/g, ".").replace(/٬/g, ",");
/* العروض والباكدجات مكانها صفحة العروض بس، مش قايمة المنتجات */
const offerName = /(^|\s)(عرض|عروض|باكدج|باكدجات|باكيج|باقة|بوكس)(\s|$)|بوكس فطار/;
const isOffer = product => product.category === "bundles" || !!product.components || offerName.test(product.name);
window.bhIsOffer = isOffer;
const catalog = new Map(products.map(product => [product.id, product]));
const variants = new Map();
const skuFor = (product, option) => option[3] === null ? product.id : "sku-" + option[3];
for (const product of products) {
  for (const option of product.options) variants.set(skuFor(product, option), {product, option});
}
const categoryLabel = new Map(categories.map(([id, title]) => [id, title]));
const catalogSize = [...variants.values()].filter(({option}) => option[3] !== null).length;
const photo = (name, className = "") => name
  ? `<img class="${className}" src="assets/${name}.webp" alt="" loading="lazy">`
  : `<div class="photo-pending ${className}"><span>الصورة قريبًا</span></div>`;
const whatsapp = "https://wa.me/201556099092";
const whatsappLink = message => whatsapp + "?text=" + encodeURIComponent(message);
const productHash = id => "#product=" + encodeURIComponent(id);
const digits = "٠١٢٣٤٥٦٧٨٩";
const searchTokens = value => value.toLowerCase()
  .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/[\u064B-\u065F\u0670ـ]/g, "")
  .replace(/[٠-٩]/g, digit => String(digits.indexOf(digit)))
  .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
  .match(/[\p{L}]+|[0-9]+/gu)?.map(token => token.replace(/^ال(?=.{3,})/u, "")) ?? [];
const storageKey = "bayt-elhana-cart-v2";
const oldStorageKey = "bayt-elhana-preview-cart-v1";
const previousVariants = {
  "breakfast:0":"breakfast", "citrus:0":"sku-33", "citrus:1":"sku-32",
  "clover:0":"sku-31", "clover:1":"sku-30", "peanut:0":"sku-21",
  "nuts:0":"sku-49", "nuts:1":"sku-48", "almonds:0":"sku-43", "almonds:1":"sku-42"
};
let cart = {};
let reviewedOldCart = false;
try {
  const saved = localStorage.getItem(storageKey);
  const previous = JSON.parse(saved ?? localStorage.getItem(oldStorageKey) ?? "{}");
  if (previous && typeof previous === "object" && !Array.isArray(previous)) {
    for (const [key, count] of Object.entries(previous)) {
      const next = saved === null ? previousVariants[key] : key;
      if (!Number.isSafeInteger(count) || count < 1 || count > 99) continue;
      if (variants.has(next)) cart[next] = count;
      else if (saved === null) reviewedOldCart = true;
    }
    if (saved === null) localStorage.setItem(storageKey, JSON.stringify(cart));
  }
} catch {}
let activeCategory = "all";
let showAll = true; // صفحة المنتجات بتفتح على كل المنتجات، والشريط اللاصق بيفلتر
let toastTimeout;

const matches = (terms, source) => terms.every(term => source.some(token =>
  /^\d+$/.test(term) ? token === term : token.includes(term)));
const termAliases = {
  clover:"عسل برسيم",
  dates:"تمر القصيم رطب ملكي",
  "sku-23":"طحينة طحينه",
  "sku-60":"سيليوم اسبغول"
};
function matchingOptions(product, terms) {
  const name = searchTokens([product.name, categoryLabel.get(product.category), termAliases[product.id], product.components ? "عروض العسل " + product.description : ""].filter(Boolean).join(" "));
  return product.options.filter(([size, , , sku]) =>
    matches(terms, [...name, ...searchTokens(size + (sku === null ? "" : " SKU " + sku))]));
}
const optionHash = (product, option) => option[3] === null ? productHash(product.id) : "#sku=" + option[3];
const offerOriginal = offer => offer.components.reduce((sum, sku) => sum + variants.get("sku-" + sku).option[1], 0);

function renderFeatured() {
  const featured = ["sku-33", "sku-21", "sku-65", "sku-23", "sku-3", "sku-51"];
  get("featured-products").innerHTML = featured.map(key => {
    const {product, option} = variants.get(key);
    const [size, price, , , variantPhoto] = option;
    const image = variantPhoto ?? (product.options.length === 1 ? product.image : null);
    return `<article class="product-card">
      <a class="featured-link" data-product="${product.id}" href="${optionHash(product, option)}">
        ${photo(image, "featured-photo")}
        <div class="featured-copy"><h3>${product.name}</h3><p>${size}</p><strong>${money(price)}</strong><span class="card-cta">شوف المنتج ←</span></div>
      </a>
    </article>`;
  }).join("");
}

/* صفحة العروض: كل مجموعة عروض من نفس النوع في صف واحد بيتسحب يمين وشمال (قاعدة الموقع كله).
   العسل في صف، والباكدجات في صف، وأي عرض جديد بيدخل في مجموعته لوحده. */
const offerGroups = () => {
  const list = products.filter(isOffer);
  const groups = [
    {id: "honey", title: "عروض العسل", items: list.filter(p => p.components && p.components.every(sku => variants.get("sku-" + sku)?.product.category === "honey"))},
  ];
  const used = new Set(groups[0].items);
  groups.push({id: "bundles", title: "باكدجات بيت الهنا", items: list.filter(p => !used.has(p))});
  return groups.filter(group => group.items.length);
};
function offerCard(offer, index) {
  const price = offer.options[0][1];
  const original = offer.components ? offerOriginal(offer) : 0;
  const href = optionHash(offer, offer.options[0]);
  const image = offer.options[0][4] ?? offer.image;
  return `
    <article class="offer-big oc-card" style="--i:${index}">
      <a class="ob-photo" data-product="${offer.id}" href="${href}" tabindex="-1" aria-hidden="true">${photo(image)}</a>
      <div class="ob-over"><h3>${offer.name}</h3></div>
      <div class="ob-foot">
        <div class="ob-price"><strong class="price">${money(price)}</strong>${original > price ? `<del aria-label="سعر العبوات منفردة">${money(original)}</del><span class="ob-save">وفّر ${money(original - price)}</span>` : ""}</div>
        <a class="cta-honey ob-cta" data-product="${offer.id}" href="${href}">شوف العرض</a>
      </div>
    </article>`;
}
function renderHoneyOffers() {
  get("offer-grid").innerHTML = offerGroups().map(group => `
    <div class="oc-group" data-group="${group.id}">
      <div class="oc-head"><h3 id="oc-${group.id}">${group.title}</h3><span class="oc-n">${group.items.length === 1 ? "عرض واحد" : group.items.length === 2 ? "عرضين" : number.format(group.items.length) + " عروض"}</span></div>
      <div class="oc-wrap">
        <button type="button" class="oc-arrow oc-prev" data-oc="-1" aria-label="العرض اللي قبله"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        <div class="oc-row" tabindex="0" role="region" aria-labelledby="oc-${group.id}" aria-roledescription="شريط متحرك">${group.items.map(offerCard).join("")}</div>
        <button type="button" class="oc-arrow oc-next" data-oc="1" aria-label="العرض اللي بعده"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      </div>
    </div>`).join("");
}

const shopProducts = products.filter(product => !isOffer(product));
const shopCategories = categories.filter(([id]) => shopProducts.some(product => product.category === id));
const shopSize = shopProducts.reduce((count, product) => count + product.options.filter(option => option[3] !== null).length, 0);
const attr = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function renderCatalog() {
  const terms = searchTokens(get("search").value);
  const hasFilter = showAll || activeCategory !== "all" || terms.length;
  const idle = get("catalog-idle");
  if (idle) idle.hidden = !!hasFilter;
  const visible = !hasFilter ? [] : shopProducts
    .filter(product => activeCategory === "all" || activeCategory === product.category)
    .map(product => ({product, options: matchingOptions(product, terms)}))
    .filter(({options}) => options.length);
  const sort = get("catalog-sort").value;
  if (sort) {
    const direction = sort === "price-low" ? 1 : -1;
    visible.sort((a,b) => direction * (Math.min(...a.options.map(option => option[1])) -
      Math.min(...b.options.map(option => option[1]))));
  }
  get("products").innerHTML = visible.map(({product, options}) => {
    /* كارت المنتج: صورة + اسم + سعر + أحجام صغيرة + أضف للسلة */
    const name = attr(product.name);
    const first = options[0];
    const imageOf3 = option => option[4] ?? product.image ?? options.find(o => o[4])?.[4] ?? null;
    const img = image => image ? `<img src="assets/${image}.webp" alt="" loading="lazy">` : `<div class="photo-pending"><span>الصورة قريبًا</span></div>`;
    const badge = badgeFor(product);
    return `
    <article class="pc3">
      <a class="pc3-photo" data-product="${product.id}" href="${optionHash(product, first)}" aria-label="${name}، ${attr(first[0])}">${img(imageOf3(first))}${badge ? `<span class="pc3-badge">${badge}</span>` : ""}</a>
      <h3 class="pc3-name">${product.name}</h3>
      <div class="pc3-meta"><strong class="pc3-price price">${money(first[1])}</strong>${options.length === 1 ? `<span class="pc3-size">${first[0]}</span>` : ""}</div>
      ${options.length > 1 ? `<div class="pc3-sizes" role="group" aria-label="حجم ${name}">${options.map((option, i) => `<button type="button" class="pc3-pill" aria-pressed="${i === 0}" data-pc-sku="${skuFor(product, option)}" data-pc-price="${money(option[1])}" data-pc-img="${imageOf3(option) ?? ""}" data-pc-href="${optionHash(product, option)}" data-pc-label="${attr(option[0])}">${option[0]}</button>`).join("")}</div>` : ""}
      <button type="button" class="pc3-add" data-add-card="${skuFor(product, first)}" aria-label="أضف ${name} ${attr(first[0])} للسلة"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg><span>أضف للسلة</span></button>
    </article>`;
  }).join("");
  const visibleSkuCount = visible.reduce((count, {options}) => count + options.filter(option => option[3] !== null).length, 0);
  get("catalog-count").textContent = !hasFilter ? "" : activeCategory === "all" && !terms.length
    ? `${number.format(shopSize)} عبوة في ${number.format(shopCategories.length)} أقسام`
    : `${visible.length === 1 ? "نتيجة واحدة" : visible.length === 2 ? "نتيجتين" : number.format(visible.length) + (visible.length <= 10 ? " نتايج" : " نتيجة")}${visibleSkuCount ? " · " + number.format(visibleSkuCount) + " عبوة" : ""}`;
  get("no-results").hidden = !!visible.length || !hasFilter;
}

function selectCategory(id, scroll) {
  activeCategory = id;
  if (id === "all" && (scroll || arguments[2])) showAll = true;
  if (scroll) {
    get("search").value = "";
  }
  get("filters").querySelectorAll("button").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.filter === id));
  });
  renderCatalog();
  const pressed = get("filters").querySelector('[aria-pressed="true"]');
  if (pressed && pressed.offsetParent) pressed.scrollIntoView({block: "nearest", inline: "center"});
  if (scroll) {
    /* المتسوّق السريع بقى أول الصفحة، فبننزل لشريط الأقسام والمنتجات على طول */
    const mark = document.querySelector("#shop .cat-sentinel") ?? get("filters");
    const offset = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--hdr-h")) || 72;
    window.scrollTo({top: Math.max(0, mark.getBoundingClientRect().top + window.scrollY - offset), behavior: "auto"});
    get("filters").querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
  }
}

const toLatin = value => String(value).replace(/[٠-٩]/g, d => digits.indexOf(d));
function unitPrice(label, price) {
  const text = toLatin(label);
  const m = text.match(/([\d.]+)\s*(كجم|جم|لتر|مل)/);
  if (!m) return "";
  let amount = parseFloat(m[1]);
  const unit = m[2];
  if (!amount) return "";
  let base = unit === "كجم" || unit === "لتر" ? amount * 1000 : amount;
  const per = unit === "مل" || unit === "لتر" ? "مل" : "جم";
  if (base < 50) return "";
  return `حوالي ${number.format(Math.round(price / base * 100))} ج.م. لكل 100 ${per}`;
}
function badgeFor(product) {
  if (product.badge) return product.badge;
  if (product.components) return "عرض";
  return "";
}
function starRow(value) {
  const full = Math.round(value);
  return `<span class="stars" aria-hidden="true">${"★".repeat(full)}${"☆".repeat(5 - full)}</span>`;
}
function reviewsBlock(product) {
  const reviews = product.reviews ?? [];
  const ask = whatsappLink("أنا جربت " + product.name + " وعايز أبعت رأيي:");
  if (!reviews.length) {
    return `<section class="pp-reviews"><h3>التقييمات</h3>
      <p class="pp-empty">لسه مفيش تقييمات على المنتج ده. لو جربته، ابعت رأيك لفريق بيت الهنا على واتساب وهنضيفه بعد مراجعته.</p>
      <a class="pp-link" href="${ask}" target="_blank" rel="noopener">ابعت رأيك على واتساب</a></section>`;
  }
  const avg = reviews.reduce((sum, r) => sum + r.stars, 0) / reviews.length;
  return `<section class="pp-reviews"><h3>التقييمات</h3>
    <div class="pp-avg"><strong>${number.format(Math.round(avg * 10) / 10)}</strong>${starRow(avg)}<span>من ${number.format(reviews.length)} تقييم</span></div>
    <ul>${reviews.map(r => `<li>${starRow(r.stars)}<b>${r.name}</b><p>${r.text}</p></li>`).join("")}</ul>
    <a class="pp-link" href="${ask}" target="_blank" rel="noopener">ابعت رأيك على واتساب</a></section>`;
}
const shippingTimes = ["cairo", "canal", "delta", "upper", "south"].map(id => zones[id]);
let displayedProduct;
let returnHash = "";
const waIcon = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C9 3 3.4 8.6 3.4 15.5c0 2.3.6 4.4 1.7 6.3L3 29l7.4-1.9c1.8 1 3.8 1.5 5.6 1.5 7 0 12.6-5.6 12.6-12.5S23 3 16 3zm0 2.5c5.6 0 10.1 4.4 10.1 10s-4.5 10-10.1 10c-1.8 0-3.5-.5-5-1.4l-.4-.2-4.1 1 1.1-4-.3-.4a9.9 9.9 0 0 1-1.5-5.1C5.8 9.9 10.4 5.5 16 5.5zm-4 4.7c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.3 3.6 1.5 3.8c.2.3 2.6 4.1 6.4 5.6 3.1 1.2 3.7 1 4.4.9.7-.1 2.2-.9 2.5-1.8.3-.9.3-1.6.2-1.8-.1-.2-.3-.3-.7-.5l-2.3-1.1c-.3-.1-.6-.2-.8.2-.2.3-.9 1.1-1.1 1.3-.2.2-.4.3-.7.1-.4-.2-1.5-.5-2.8-1.7-1-.9-1.7-2.1-1.9-2.4-.2-.4 0-.6.2-.8l.5-.6c.2-.2.2-.4.4-.6.1-.3.1-.5 0-.7l-1.1-2.6c-.3-.7-.6-.6-.8-.6z"/></svg>';
const cartIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>';
/* صفحة المنتج (ترتيب المالك ٤): صورة ← اسم ← أحجام صغيرة ← السعر ← وصف قصير ← أقسام بعناوين (بتتقفل) ← منتجات مكملة ← وصفات ← تقييمات، وشريط أكشن لاصق تحت */
function showProduct(product, selectedOption) {
  displayedProduct = product.id;
  get("wa-float-product").href = whatsappLink("عايز أسأل عن " + product.name);
  const badge = badgeFor(product);
  const content = product.content;
  const intro = content ? content.intro : (product.description ?? "");
  const many = product.options.length > 1;
  const section = (title, body, open) => `<details class="pp-sec"${open ? " open" : ""}><summary><h3>${title}</h3><span class="pp-chev" aria-hidden="true"></span></summary><div class="pp-sec-body">${body}</div></details>`;
  const list = items => `<ul class="pp-list">${items.map(text => `<li>${text}</li>`).join("")}</ul>`;
  const rating = product.reviews?.length
    ? `<a href="#pp-reviews-anchor" class="pp-rating">${starRow(product.reviews.reduce((x, r) => x + r.stars, 0) / product.reviews.length)}<span>${number.format(product.reviews.length)} تقييم</span></a>` : "";
  get("product-details").innerHTML = `
    <div class="pp pp4">
    <div class="pp-media"><div id="variant-photo"></div>${badge ? `<span class="pp-badge">${badge}</span>` : ""}</div>
    <div class="pp-main">
      <h2 id="product-title">${product.name}</h2>
      ${rating}
      <div class="pp-size-row">
        <span class="pp-sizes-label" id="sizes-label">${many ? "الحجم" : "العبوة"}</span>
        <div class="pp-sizes" role="radiogroup" aria-labelledby="sizes-label">${product.options.map(option => `<button type="button" class="pp-size" role="radio" aria-checked="false" data-sku="${skuFor(product, option)}">${option[0]}</button>`).join("")}</div>
      </div>
      <div class="pp-price-card">
        <div class="pp-price"><strong id="variant-price" class="price"></strong><s id="variant-old" hidden></s><span class="pp-save" id="variant-save" hidden></span></div>
        <p class="pp-unit" id="variant-unit"></p>
      </div>
      ${intro ? `<div class="pp-intro"><p class="product-intro" id="pp-intro-text">${intro}</p><button type="button" class="pp-more" id="pp-more" aria-expanded="false" aria-controls="pp-intro-text" hidden>اقرأ أكتر</button></div>` : ""}
    </div>
    <div class="pp-lower">
      <div class="pp-info">
        ${content?.highlights?.length ? section("مميزات المنتج", list(content.highlights), true) : ""}
        ${content?.uses?.length ? section("أفكار للاستخدام", list(content.uses), false) : ""}
        ${section("المواصفات", `<dl class="product-facts"><div><dt>العبوة</dt><dd id="spec-size"></dd></div>${product.allergen ? `<div><dt>الحساسية</dt><dd>${product.allergen}</dd></div>` : ""}</dl>`, false)}
        ${content?.note ? section("تفاصيل الاستخدام", `<p>${content.note}</p>`, false) : ""}
        ${content?.sources?.length ? section("اعرف أكتر عن المكوّن", `<p class="pp-fine">معلومات عامة عن المكوّن؛ مواصفات العبوة هي المرجع لتركيبة المنتج وطريقة استخدامه.</p><ul class="pp-list">${content.sources.map(([label, url]) => `<li><a href="${url}" target="_blank" rel="noopener">${label} ↗</a></li>`).join("")}</ul>`, false) : ""}
      </div>
      <div id="swap-slot" class="swap-slot"></div>
      <div class="pp-rx-host">${window.recipeStrip ? latinDigits(window.recipeStrip(product.id)) : ""}</div>
      <span id="pp-reviews-anchor"></span>${reviewsBlock(product)}
    </div>
    <div class="pp-cta" role="group" aria-label="اطلب المنتج">
      <div class="pp-qty" role="group" aria-label="الكمية">
        <button type="button" class="pp-qbtn" data-pp-q="1" aria-label="زوّد الكمية">+</button>
        <output id="pp-qty" aria-live="polite">1</output>
        <button type="button" class="pp-qbtn" data-pp-q="-1" aria-label="قلّل الكمية" disabled>−</button>
      </div>
      <button type="button" class="pp-add" id="add-product">${cartIcon}<span>أضف للسلة</span><b id="pp-add-total" class="price"></b></button>
      <a class="pp-wa" id="pp-wa" href="${whatsappLink("عايز أطلب " + product.name)}" target="_blank" rel="noopener" aria-label="اطلب على واتساب">${waIcon}<span>اطلب على واتساب</span></a>
    </div>
    </div>`;
  const root = get("product-details");
  const sizeButtons = [...root.querySelectorAll(".pp-size")];
  let selectedSku = selectedOption ? skuFor(product, selectedOption) : skuFor(product, product.options[0]);
  let qty = 1;
  const qtyOut = get("pp-qty");
  const syncQty = () => {
    qtyOut.textContent = number.format(qty);
    root.querySelector('[data-pp-q="-1"]').disabled = qty <= 1;
    root.querySelector('[data-pp-q="1"]').disabled = qty >= 20;
    get("pp-add-total").textContent = money(variants.get(selectedSku).option[1] * qty);
  };
  const updateVariant = () => {
    const option = variants.get(selectedSku).option;
    const [label, price, , , variantPhoto] = option;
    const slot = get("swap-slot");
    if (slot && window.swapNoteFor) { slot.innerHTML = window.swapNoteFor(product.id, option); slot.classList.remove("swap-in"); void slot.offsetWidth; slot.classList.add("swap-in"); }
    sizeButtons.forEach(button => {
      const on = button.dataset.sku === selectedSku;
      button.setAttribute("aria-checked", String(on));
      button.classList.toggle("on", on);
    });
    const image = variantPhoto ?? product.image;
    get("variant-photo").innerHTML = image
      ? photo(image, product.components ? "detail-photo detail-offer-photo" : "detail-photo") + (product.imageNote ? `<p class="photo-note">${product.imageNote}</p>` : "")
      : product.category === "honey" ? photo(null) : "";
    const gallery = [...new Set([image, ...(product.gallery ?? [])].filter(Boolean))];
    if (gallery.length > 1) {
      get("variant-photo").insertAdjacentHTML("beforeend", `<div class="product-gallery" role="group" aria-label="صور المنتج">${gallery.map((name, i) => `<button type="button" data-gallery-image="${name}" aria-label="صورة ${number.format(i + 1)} من ${attr(product.name)}" aria-pressed="${i === 0}">${photo(name)}</button>`).join("")}</div>`);
      get("variant-photo").querySelectorAll("[data-gallery-image]").forEach(button => button.addEventListener("click", () => {
        get("variant-photo").querySelector(".detail-photo").src = "assets/" + button.dataset.galleryImage + ".webp";
        get("variant-photo").querySelectorAll("[data-gallery-image]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      }));
    }
    const priceEl = get("variant-price");
    priceEl.textContent = money(price);
    priceEl.classList.remove("pp-tick"); void priceEl.offsetWidth; priceEl.classList.add("pp-tick");
    const old = option[5];
    get("variant-old").hidden = !old || old <= price;
    get("variant-save").hidden = get("variant-old").hidden;
    if (!get("variant-old").hidden) {
      get("variant-old").textContent = money(old);
      get("variant-save").textContent = "وفّرت " + money(old - price);
    }
    get("variant-unit").textContent = unitPrice(label, price);
    get("spec-size").textContent = label;
    get("pp-wa").href = whatsappLink("عايز أطلب " + product.name + " (" + label + ")");
    syncQty();
  };
  sizeButtons.forEach(button => button.addEventListener("click", () => {
    selectedSku = button.dataset.sku;
    history.replaceState(null, "", optionHash(product, variants.get(selectedSku).option));
    updateVariant();
  }));
  root.querySelectorAll("[data-pp-q]").forEach(button => button.addEventListener("click", () => {
    qty = Math.max(1, Math.min(20, qty + Number(button.dataset.ppQ)));
    syncQty();
    qtyOut.classList.remove("bump"); void qtyOut.offsetWidth; qtyOut.classList.add("bump");
  }));
  /* الوصف الطويل: 3 سطور وزر "اقرأ أكتر" */
  const introText = get("pp-intro-text"), more = get("pp-more");
  if (introText && more) requestAnimationFrame(() => {
    introText.classList.add("clamp");
    if (introText.scrollHeight > introText.clientHeight + 4) {
      more.hidden = false;
      more.addEventListener("click", () => {
        const open = introText.classList.toggle("clamp") === false;
        more.setAttribute("aria-expanded", String(open));
        more.textContent = open ? "اقرأ أقل" : "اقرأ أكتر";
      });
    } else introText.classList.remove("clamp");
  });
  get("add-product").addEventListener("click", event => {
    const button = event.currentTarget;
    const have = cart[selectedSku] ?? 0;
    const add = Math.min(qty, 99 - have);
    if (add < 1) { toast("وصلت للحد الأقصى من المنتج ده في السلة"); return; }
    changeQuantity(selectedSku, add);
    window.bhFlyToCart?.(button);
    button.classList.remove("done"); void button.offsetWidth; button.classList.add("done");
    toast("اتضاف للسلة: " + (add > 1 ? number.format(add) + " × " : "") + product.name);
    setTimeout(() => { if (get("product-dialog").open && displayedProduct === product.id) get("product-dialog").close(); }, 650);
  });
  updateVariant();
  if (!get("product-dialog").open) get("product-dialog").showModal();
  root.closest("dialog").scrollTop = 0;
}

function currentLines() {
  return Object.entries(cart).flatMap(([key, quantity]) => {
    const variant = variants.get(key);
    if (!variant) return [];
    const {product, option:[label, price, weight, sku]} = variant;
    return [{key, name:product.name, label, price, weight, sku, quantity}];
  });
}

function changeQuantity(key, change) {
  const quantity = currentLines().find(line => line.key === key)?.quantity ?? 0;
  const next = Math.min(quantity + change, 99);
  if (next > 0) cart[key] = next;
  else delete cart[key];
  saveCart();
}

function saveCart() {
  try { localStorage.setItem(storageKey, JSON.stringify(cart)); } catch {}
  renderCart();
}

function addCartSelection(keys) {
  if (keys.some(key => !variants.has(key) || (cart[key] ?? 0) >= 99)) return false;
  for (const key of keys) cart[key] = (cart[key] ?? 0) + 1;
  saveCart();
  return true;
}

function summarize(lines) {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const zone = zones[get("shipping-zone").value];
  const weight = lines.reduce((sum, line) => sum + (line.weight ?? 0) * line.quantity, 0);
  const needsConfirmation = lines.some(line => line.weight === null) || weight >= 2000;
  const shipping = zone && lines.length && !needsConfirmation ? zone[1] : null;
  return {subtotal, zone, needsConfirmation, shipping};
}

function renderCart() {
  const lines = currentLines();
  const {subtotal, zone, needsConfirmation, shipping} = summarize(lines);
  const totalQty = lines.reduce((sum, line) => sum + line.quantity, 0);
  get("cart-count").textContent = number.format(totalQty);
  get("cart-count").toggleAttribute("data-zero", !totalQty);
  /* السلة في الهيدر بس: نطّة صغيرة لما عدد المنتجات يزيد */
  if (totalQty > (renderCart.lastQty ?? totalQty)) {
    const trigger = get("open-cart");
    trigger.classList.remove("bump"); void trigger.offsetWidth; trigger.classList.add("bump");
  }
  renderCart.lastQty = totalQty;
  get("open-cart").setAttribute("aria-label", totalQty ? "السلة، فيها " + number.format(totalQty) + (totalQty === 1 ? " منتج" : " منتجات") : "السلة فاضية");
  updateFreeShip(subtotal);
  const upsell = get("cart-upsell");
  if (upsell) upsell.innerHTML = window.cartUpsell ? window.cartUpsell(lines, subtotal) : "";
  const gift = window.swapGiftFor ? window.swapGiftFor(subtotal) : null;
  const thumb = key => { const v = variants.get(key); return v ? (v.option[4] ?? v.product.image ?? null) : null; };
  get("cart-lines").innerHTML = lines.map(line => `
    <div class="cart-line">${photo(thumb(line.key), "cl-thumb")}
    <div class="cl-info"><strong>${line.name}</strong><small>${line.label}</small>
    <div class="quantity"><button type="button" data-quantity="${line.key}" data-change="-1" aria-label="${line.quantity === 1 ? "شيل" : "تقليل كمية"} ${line.name}">${line.quantity === 1 ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>' : "−"}</button><span aria-live="polite">${number.format(line.quantity)}</span><button type="button" data-quantity="${line.key}" data-change="1" aria-label="زيادة كمية ${line.name}">+</button></div></div>
    <b class="cl-total price">${money(line.price * line.quantity)}</b></div>`).join("") || `<div class="cart-empty"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 14h7l6 28h26l5-20H20" fill="none" stroke="#0F3D3E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="26" cy="50" r="3.5" fill="#C9822F"/><circle cx="45" cy="50" r="3.5" fill="#C9822F"/></svg><p>سلتك فاضية لسه.</p><a class="cta-honey" href="#shop" data-close-cart>ابدأ التسوق</a></div>`;
  const csCount = get("cs-count");
  if (csCount) csCount.textContent = totalQty ? number.format(totalQty) : "";
  const csTotal = get("cs-total");
  if (csTotal) csTotal.textContent = money(subtotal);
  const csTotal2 = get("cs-total2");
  if (csTotal2) csTotal2.textContent = money(subtotal + (shipping ?? 0));
  get("cart-dialog").classList.toggle("is-empty", !lines.length);
  get("shipping-info").textContent = zone && lines.length
    ? (needsConfirmation ? "هنأكد سعر الشحن على واتساب بعد مراجعة الوزن بالتغليف." : "مدة التوصيل: " + zone[2] + " · التقدير بيتأكد بعد وزن الشحنة بالتغليف.")
    : (lines.length ? "اختار المنطقة عشان تشوف تقدير الشحن." : "");
  get("cart-totals").innerHTML = `
    <div><dt>المنتجات</dt><dd>${money(subtotal)}</dd></div>
    <div><dt>تقدير الشحن</dt><dd>${shipping !== null ? money(shipping) : (zone && lines.length ? "يتأكد على واتساب" : "—")}</dd></div>
    <div><dt>${shipping !== null ? "الإجمالي التقديري" : "إجمالي المنتجات قبل الشحن"}</dt><dd>${money(subtotal + (shipping ?? 0))}</dd></div>`;
  const link = get("send-order");
  link.hidden = !lines.length || get("cart-dialog").dataset.step !== "checkout";
  get("order-note").hidden = !lines.length;
  get("order-fallback").hidden = !lines.length;
  get("copy-order-status").textContent = "";
  if (!lines.length) {
    link.removeAttribute("href");
    return;
  }
  const summary = [
    "أهلًا، عايز أطلب من متجر بيت الهنا.",
    ...lines.map(line => `• ${number.format(line.quantity)} × ${line.name} (${line.label}${line.sku === null ? "" : " · كود " + number.format(line.sku)}) — ${money(line.price * line.quantity)}`),
    ...(gift ? [`🎁 هدية الباقة: ${gift.title} (${gift.note})`] : []),
    ...(window.quizWinLine?.() ? [window.quizWinLine()] : []),
    ...checkoutLines(),
    "المنتجات: " + money(subtotal),
    "المنطقة: " + (zone?.[0] ?? "تتحدد عند التأكيد"),
    "الشحن: " + (shipping === null ? "يتأكد مع فريق بيت الهنا" : money(shipping) + " تقديريًا"),
    ...(shipping === null ? [] : ["الإجمالي التقديري: " + money(subtotal + shipping)]),
    "يرجى تأكيد التوفر والإجمالي النهائي."
  ].join("\n");
  link.href = whatsappLink(summary);
  get("order-summary").value = summary;
}

function syncProductFromUrl() {
  const hash = location.hash;
  const variant = /^#sku=\d+$/.test(hash) ? variants.get("sku-" + hash.slice(5)) : null;
  const product = variant?.product ?? (hash.startsWith("#product=") ? catalog.get(hash.slice(9)) : null);
  const dialog = get("product-dialog");
  if (product && (!dialog.open || displayedProduct !== product.id || variant)) {
    showProduct(product, variant?.option);
  } else if (!product && dialog.open) {
    dialog.close();
  }
}
function isProductHash(hash) {
  return hash.startsWith("#product=") || hash.startsWith("#sku=");
}
get("product-dialog").addEventListener("close", () => {
  if (get("product-dialog").open) return;
  displayedProduct = undefined;
  if (isProductHash(location.hash)) {
    history.replaceState(null, "", location.pathname + location.search + returnHash);
  }
});
window.addEventListener("hashchange", syncProductFromUrl);

get("category-grid").innerHTML = categories.map(([id, label, image]) =>
  `<button type="button" class="category" data-category="${id}"><div class="cat-circle">${(image ? photo(image) : `<div class="category-placeholder" aria-hidden="true"></div>`)}</div><span>${label}</span></button>`).join("");
/* أقسام المتجر: كروت بصور، وأول واحد "كل المنتجات" */
get("filters").innerHTML = [["all","كل المنتجات",null], ...shopCategories].map(([id,label,image]) =>
  `<button type="button" class="cat-chip" data-filter="${id}" aria-pressed="false"><span class="cc-ph">${id === "all"
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>`
    : photo(image)}</span><span class="cc-label">${label}</span></button>`).join("");
for (const [id, [label]] of Object.entries(zones)) get("shipping-zone").add(new Option(label,id));

document.addEventListener("click", event => {
  const productLink = event.target.closest("a[data-product]");
  if (productLink && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    returnHash = isProductHash(location.hash) ? "" : location.hash;
    history.pushState(null, "", productLink.hash);
    syncProductFromUrl();
    return;
  }
  const data = event.target.closest("button")?.dataset;
  if (!data) return;
  if (data.category) selectCategory(data.category, true);
  if (data.filter) selectCategory(data.filter, false, true);
  if (data.close) get(data.close).close();
  if (data.quantity) {
    changeQuantity(data.quantity, Number(data.change));
    const replacement = [...get("cart-lines").querySelectorAll("button")].find(button =>
      button.dataset.quantity === data.quantity && button.dataset.change === data.change);
    (replacement ?? (get("to-checkout")?.offsetParent ? get("to-checkout") : get("cart-dialog").querySelector("[data-close]"))).focus();
  }
});

document.addEventListener("click", event => { if (event.target.closest("[data-close-cart]")) get("cart-dialog").close(); });
function openCart() {
  setCartStep("cart");
  renderCart();
  if (!get("cart-dialog").open) get("cart-dialog").showModal();
}
get("open-cart").addEventListener("click", openCart);
get("shipping-zone").addEventListener("change", renderCart);
get("search").addEventListener("input", renderCatalog);
get("catalog-sort").addEventListener("change", renderCatalog);
get("cart-update").hidden = !reviewedOldCart;
renderFeatured();
renderHoneyOffers();
renderCatalog();
renderCart();
syncProductFromUrl();
/* لو recipes-ui.js ضاف الوصفات تحت الصورة (فتح مباشر من الرابط)، ننقلها لمكانها بعد المنتجات المكملة */
document.addEventListener("DOMContentLoaded", () => {
  const host = document.querySelector("#product-dialog .pp-rx-host");
  if (!host) return;
  const strip = document.querySelector("#product-dialog .pp-media .pp-rx");
  if (strip) { host.replaceChildren(strip); strip.innerHTML = latinDigits(strip.innerHTML); }
  else if (!host.children.length && window.recipeStrip && displayedProduct) host.innerHTML = latinDigits(window.recipeStrip(displayedProduct));
});

function openBudget() {
  get("budget-dialog").showModal();
  get("budget-amount").focus();
}
get("open-budget")?.addEventListener("click", openBudget);
document.querySelectorAll('a[href="#budget"]').forEach(link => link.addEventListener("click", event => {
  event.preventDefault();
  openBudget();
}));

get("copy-order").addEventListener("click", async () => {
  const summary = get("order-summary");
  try {
    await navigator.clipboard.writeText(summary.value);
    get("copy-order-status").textContent = "تم نسخ ملخص الطلب. ابعته في محادثة بيت الهنا على واتساب.";
  } catch {
    get("order-fallback").querySelector("details").open = true;
    summary.focus();
    summary.select();
    get("copy-order-status").textContent = "اضغط نسخ من القائمة لنسخ الملخص المحدد، وابعت الرسالة على الرقم الظاهر.";
  }
});


/* ===== Added on branch: facts the owner must supply (leave null until he does) ===== */

function toast(message) {
  get("status").textContent = message;
  get("status").hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { get("status").hidden = true; }, 2600);
}

function updateFreeShip(subtotal) {
  const box = get("free-ship");
  if (typeof FREE_SHIPPING_MIN !== "number" || !subtotal) { box.hidden = true; return; }
  const left = Math.max(0, FREE_SHIPPING_MIN - subtotal);
  box.hidden = false;
  get("free-ship-text").textContent = left > 0
    ? "باقيلك " + money(left) + " للشحن المجاني"
    : "الشحن مجاني على طلبك";
  get("free-ship-fill").style.width = Math.min(100, subtotal / FREE_SHIPPING_MIN * 100) + "%";
}

/* add to cart straight from a product card */
document.addEventListener("click", event => {
  const button = event.target.closest("button[data-add-card]");
  if (!button) return;
  const key = button.dataset.addCard;
  const variant = variants.get(key);
  if (!variant || !addCartSelection([key])) return;
  window.bhFlyToCart?.(button.closest(".pc3")?.querySelector(".pc3-photo img") ?? button);
  toast("اتضاف للسلة: " + variant.product.name);
});

/* instant search suggestions */
const suggBox = get("search-sugg");
function renderSuggestions() {
  const terms = searchTokens(get("search").value);
  if (!terms.length) { suggBox.hidden = true; suggBox.innerHTML = ""; return; }
  const hits = products
    .map(product => ({product, options: matchingOptions(product, terms)}))
    .filter(({options}) => options.length);
  if (!hits.length) {
    suggBox.innerHTML = '<p class="sugg-empty">مفيش منتج بالاسم ده. جرّب كلمة تانية أو اسأل على واتساب.</p>';
    suggBox.hidden = false;
    return;
  }
  suggBox.innerHTML = hits.slice(0, 6).map(({product, options}) => {
    const cheapest = Math.min(...options.map(([, price]) => price));
    const href = options.length === 1 ? optionHash(product, options[0]) : productHash(product.id);
    const image = options.find(option => option[4])?.[4] ?? product.image;
    return `<a role="option" class="sugg-item" data-product="${product.id}" href="${href}">${image ? `<img src="assets/${image}.webp" alt="" loading="lazy">` : `<span class="sugg-noimg"></span>`}<span class="sugg-name">${product.name}</span><span class="sugg-price">${options.length > 1 ? "من " : ""}${money(cheapest)}</span></a>`;
  }).join("") + (hits.length > 6 ? `<a class="sugg-all" href="#shop">شوف كل النتائج (${number.format(hits.length)})</a>` : "");
  suggBox.hidden = false;
}
get("search").addEventListener("input", renderSuggestions);
get("search").addEventListener("focus", renderSuggestions);
get("search").addEventListener("keydown", event => { if (event.key === "Escape") suggBox.hidden = true; });
document.addEventListener("click", event => {
  if (event.target.closest(".sugg-item, .sugg-all")) { suggBox.hidden = true; return; }
  if (!event.target.closest(".searchbar")) suggBox.hidden = true;
});

/* ===== خطوة بيانات الطلب (checkout) قبل واتساب =====
   الاسم والموبايل والعنوان بيتحفظوا محليًا بس (localStorage + bhData provider "none")،
   والمنطقة هي نفس #shipping-zone اللي بيحسب الشحن (مفيش state تانية). */
var CHECKOUT_KEY = "bh-checkout-v1";
function ckPhone(v) {
  return String(v).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776)
    .replace(/[\s\-()]/g, "").replace(/^\+?20(?=1)/, "0");
}
function checkoutValues() {
  return {
    name: (get("ck-name")?.value ?? "").trim().replace(/\s+/g, " "),
    phone: ckPhone(get("ck-phone")?.value ?? ""),
    address: (get("ck-address")?.value ?? "").trim().replace(/\s+/g, " ")
  };
}
function checkoutLines() {
  const {name, phone, address} = checkoutValues();
  return [
    ...(name ? ["الاسم: " + name] : []),
    ...(phone ? ["الموبايل: " + phone] : []),
    ...(address ? ["العنوان: " + address] : [])
  ];
}
function setCartStep(step) {
  const dlg = get("cart-dialog");
  dlg.dataset.step = step;
  get("cs-title-text").textContent = step === "checkout" ? "بيانات الطلب" : "سلتك";
  get("send-order").hidden = step !== "checkout" || !currentLines().length;
}
function checkoutErrors() {
  const {name, phone, address} = checkoutValues();
  return {
    "ck-name": name.length < 2 ? "اكتب اسمك (حرفين على الأقل)." : "",
    "ck-phone": !phone ? "اكتب رقم الموبايل." : !/^01[0125]\d{8}$/.test(phone) ? "الرقم لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015." : "",
    "ck-address": address.length < 8 ? "اكتب العنوان بالتفصيل (الشارع ورقم العمارة)." : "",
    "shipping-zone": get("shipping-zone").value ? "" : "اختار المنطقة عشان نحسب الشحن."
  };
}
function showCheckoutErrors(only) {
  const errors = checkoutErrors();
  let first = null;
  for (const [id, msg] of Object.entries(errors)) {
    if (only && id !== only) continue;
    const input = get(id), box = get(id === "shipping-zone" ? "ck-zone-err" : id + "-err");
    box.textContent = msg;
    if (msg) { input.setAttribute("aria-invalid", "true"); first ??= input; }
    else input.removeAttribute("aria-invalid");
  }
  return first;
}
function saveCheckoutDraft() {
  const {name, phone, address} = checkoutValues();
  try { localStorage.setItem(CHECKOUT_KEY, JSON.stringify({name, phone, address})); } catch {}
}
function prefillCheckout() {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(CHECKOUT_KEY) || "null"); } catch {}
  const user = window.bhUser?.();
  const fill = (id, value) => { const el = get(id); if (el && !el.value && value) el.value = value; };
  fill("ck-name", draft?.name || user?.name);
  fill("ck-phone", draft?.phone || user?.phone);
  fill("ck-address", draft?.address);
}
get("to-checkout")?.addEventListener("click", () => {
  if (!currentLines().length) return;
  prefillCheckout();
  setCartStep("checkout");
  renderCart();
  get("cart-dialog").querySelector(".cs-step-checkout").scrollTop = 0;
  const empty = ["ck-name", "ck-phone", "ck-address", "shipping-zone"].map(get).find(el => !el.value);
  (empty ?? get("send-order")).focus({preventScroll: true});
});
get("cs-back")?.addEventListener("click", () => { setCartStep("cart"); get("to-checkout").focus(); });
get("checkout-form")?.addEventListener("input", event => {
  if (event.target.getAttribute("aria-invalid")) showCheckoutErrors(event.target.id);
  saveCheckoutDraft();
  renderCart();
});
get("checkout-form")?.addEventListener("focusout", event => {
  if (event.target.matches("input,textarea") && event.target.value) showCheckoutErrors(event.target.id);
});
get("checkout-form")?.addEventListener("submit", event => event.preventDefault());
get("send-order").addEventListener("click", event => {
  const first = showCheckoutErrors();
  if (first) {
    event.preventDefault();
    first.focus();
    const form = get("checkout-form");
    form.classList.remove("shake"); void form.offsetWidth; form.classList.add("shake");
    return;
  }
  renderCart();
  const lines = currentLines();
  const {subtotal, zone, shipping} = summarize(lines);
  const {name, phone, address} = checkoutValues();
  window.bhData?.save("order", {
    id: crypto.randomUUID?.() ?? String(Date.now()), created_at: new Date().toISOString(),
    name, phone, address, zone: get("shipping-zone").value, zone_label: zone?.[0] ?? "",
    items: lines.map(({name, label, sku, price, quantity}) => ({name, label, sku, price, quantity})),
    subtotal, shipping, total: subtotal + (shipping ?? 0),
    gift: window.swapGiftFor?.(subtotal)?.title ?? "", quiz_gift: window.quizWin?.()?.giftTitle ?? ""
  });
  saveCheckoutDraft();
});
get("cart-dialog").addEventListener("close", () => setCartStep("cart"));
