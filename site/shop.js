/* مناطق الشحن حسب جدول شركة الشحن. المصدر الأساسي قاعدة البيانات (الكاشير ← مناطق الشحن)،
   والجدول ده احتياطي لو القاعدة مش متاحة. zones: اسم المكان ← [المكان، السعر، المدة، كود المجموعة، اسم المجموعة] */
const zoneGroups = {
  cairo:   {label:"القاهرة والجيزة", fee:74, eta:"1–2 يوم عمل", areas:["القاهرة","الجيزة"]},
  suburbs: {label:"ضواحي القاهرة والجيزة", fee:81, eta:"1–2 يوم عمل", areas:["مدينتي","الرحاب","الشروق","العبور","بدر","المستقبل","الحوامدية","البدرشين","الصف","العياط","أطفيح"]},
  alex:    {label:"الإسكندرية", fee:92, eta:"2–3 أيام عمل", areas:["الإسكندرية"]},
  canal:   {label:"محافظات القناة", fee:99, eta:"2–3 أيام عمل", areas:["الإسماعيلية","بورسعيد","السويس"]},
  delta:   {label:"محافظات الدلتا", fee:106, eta:"2–3 أيام عمل", areas:["القليوبية","المنوفية","الغربية","الشرقية","الدقهلية","كفر الشيخ","دمياط","البحيرة"]},
  upper:   {label:"محافظات شمال الصعيد", fee:123, eta:"3–5 أيام عمل", areas:["الفيوم","بني سويف","المنيا","أسيوط","سوهاج"]},
  south:   {label:"محافظات جنوب الصعيد", fee:147, eta:"3–5 أيام عمل", areas:["قنا","الأقصر","أسوان"]},
  borders: {label:"المحافظات الحدودية", fee:164, eta:"5–7 أيام عمل", areas:["الوادي الجديد","مرسى مطروح","الساحل الشمالي","البحر الأحمر"]},
  sinai:   {label:"جنوب سيناء", fee:196, eta:"5–7 أيام عمل", areas:["شرم الشيخ","دهب","طور سيناء"]}
};
const zones = {};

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
/* صور مصغّرة (tools/thumbs.py): assets/s بعرض 224 و t بعرض 360 و m بعرض 720، والأصل لصفحة المنتج والوصفة بس.
   sizes هو عرض المكان على الشاشة، والمتصفح بيختار المقاس. التحميل نفسه في lazy.js.
   صورة ملهاش مصغّرة (مرفوعة جديد) بنرجع لأصلها. */
const imgSrc = (src, sizes = "100px") => {
  const t = String(src).replace(/^assets\/(?=(recipes\/)?[^/]+\.webp$)/, "assets/t/");
  return t !== src ? `sizes="${sizes}" data-srcset="${t.replace("/t/", "/s/")} 224w, ${t} 360w, ${t.replace("/t/", "/m/")} 720w" data-src="${t}"` : `data-src="${t}"`;
};
document.addEventListener("error", event => {
  const img = event.target, small = img.tagName === "IMG" && (img.currentSrc || img.src).match(/\/assets\/[stm]\/(.+)$/);
  if (!small) return;
  img.removeAttribute("srcset");
  img.src = "assets/" + small[1];
}, true);
const CARD_SIZES = "(min-width: 900px) 290px, 45vw";
/* اسم صورة من assets، أو صورة مرفوعة من وضع التعديل (لينك كامل) */
const assetUrl = name => /^https:\/\/[\w./%-]+$/.test(name) ? name : `assets/${String(name).replace(/[^\w./-]/g, "")}.webp`;
const photo = (name, className = "", sizes) => name
  ? `<img class="${className}" ${imgSrc(assetUrl(name), sizes)} alt="">`
  : `<div class="photo-pending ${className}"><span>الصورة قريبًا</span></div>`;
let whatsapp = "https://wa.me/201556099092";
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
  return product.options.filter(option => {
    const [size, , , sku] = option;
    return !option.hidden && matches(terms, [...name, ...searchTokens(size + (sku === null ? "" : " SKU " + sku))]);
  });
}
const optionHash = (product, option) => option[3] === null ? productHash(product.id) : "#sku=" + option[3];
const offerOriginal = offer => offer.components.reduce((sum, sku) => sum + variants.get("sku-" + sku).option[1], 0);

function renderFeatured() {
  const featured = ["sku-33", "sku-21", "sku-65", "sku-23", "sku-3", "sku-51"]
    .filter(key => variants.get(key) && !variants.get(key).option.hidden && !variants.get(key).product.hidden);
  get("featured-products").innerHTML = featured.map(key => {
    const {product, option} = variants.get(key);
    const [size, price, , , variantPhoto] = option;
    const image = variantPhoto ?? (product.options.length === 1 ? product.image : null);
    return `<article class="product-card">
      <a class="featured-link" data-product="${product.id}" href="${optionHash(product, option)}">
        ${photo(image, "featured-photo")}
        <div class="featured-copy"><h3>${product.name}</h3><p>${size}</p><strong>${money(price)}</strong><span class="card-cta">عرض المنتج ←</span></div>
      </a>
    </article>`;
  }).join("");
}

/* صفحة العروض: كل مجموعة عروض من نفس النوع في صف واحد بيتسحب يمين وشمال (قاعدة الموقع كله).
   العسل في صف، والباكدجات في صف، وأي عرض جديد بيدخل في مجموعته لوحده. */
const offerTitles = {honey: "عروض العسل", bundles: "باكدجات بيت الهنا"};
const offerGroups = () => {
  const list = products.filter(product => isOffer(product) && !product.hidden);
  const groups = [
    {id: "honey", title: offerTitles.honey, items: list.filter(p => p.components && p.components.every(sku => variants.get("sku-" + sku)?.product.category === "honey" && !variants.get("sku-" + sku)?.option.hidden))},
  ];
  const used = new Set(groups[0].items);
  groups.push({id: "bundles", title: offerTitles.bundles, items: list.filter(p => !used.has(p) && !(p.components || []).some(sku => variants.get("sku-" + sku)?.option.hidden))});
  return groups.filter(group => group.items.length);
};
function offerCard(offer, index) {
  const price = offer.options[0][1];
  const original = offer.components ? offerOriginal(offer) : 0;
  const href = optionHash(offer, offer.options[0]);
  const image = offer.options[0][4] ?? offer.image;
  return `
    <article class="offer-big oc-card" style="--i:${index}">
      <a class="ob-photo" data-product="${offer.id}" href="${href}" tabindex="-1" aria-hidden="true">${photo(image, "", "(min-width: 900px) 520px, 100vw")}</a>
      <div class="ob-over"><h3>${offer.name}</h3></div>
      <div class="ob-foot">
        <div class="ob-price"><strong class="price">${money(price)}</strong>${original > price ? `<del aria-label="سعر العبوات منفردة">${money(original)}</del><span class="ob-save">وفّر ${money(original - price)}</span>` : ""}</div>
        <a class="cta-honey ob-cta" data-product="${offer.id}" href="${href}">عرض التفاصيل</a>
      </div>
    </article>`;
}
function renderHoneyOffers() {
  get("offer-grid").innerHTML = offerGroups().map(group => `
    <div class="oc-group" data-group="${group.id}">
      <div class="oc-head"><h3 id="oc-${group.id}">${group.title}</h3><span class="oc-n">${group.items.length === 1 ? "عرض واحد" : group.items.length === 2 ? "عرضان" : number.format(group.items.length) + " عروض"}</span></div>
      <div class="oc-wrap">
        <button type="button" class="oc-arrow oc-prev" data-oc="-1" aria-label="العرض السابق"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        <div class="oc-row" tabindex="0" role="region" aria-labelledby="oc-${group.id}" aria-roledescription="شريط متحرك">${group.items.map(offerCard).join("")}</div>
        <button type="button" class="oc-arrow oc-next" data-oc="1" aria-label="العرض التالي"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      </div>
    </div>`).join("");
}

let shopProducts = products.filter(product => !isOffer(product));
let shopCategories = categories.filter(([id]) => shopProducts.some(product => product.category === id));
const shopSize = shopProducts.reduce((count, product) => count + product.options.filter(option => option[3] !== null).length, 0);
/* كروت المنتجات اللي بتتضاف من صفحة الإدارة: بنعيد بناء القوايم من جديد بعد ما تتضاف */
window.bhRebuildShop = () => {
  shopProducts = products.filter(product => !isOffer(product));
  shopCategories = categories.filter(([id]) => shopProducts.some(product => product.category === id));
  variants.clear();
  for (const product of products) catalog.set(product.id, product);
  for (const product of products) for (const option of product.options) variants.set(skuFor(product, option), {product, option});
};
window.bhRenderShop = () => { renderFeatured(); renderHoneyOffers(); renderCatalog(); renderCart(); };
const attr = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/* كارت المنتج: صورة + اسم + سعر + أحجام صغيرة + زرار + للسلة (الدوسة على الكارت بتفتح صفحة المنتج) */
const productCard3 = ({product, options}) => {
    const name = attr(product.name);
    const first = options[0];
    const imageOf3 = option => option[4] ?? product.image ?? options.find(o => o[4])?.[4] ?? null;
    const img = image => image ? photo(image, "", CARD_SIZES) : `<div class="photo-pending"><span>الصورة قريبًا</span></div>`;
    const badge = badgeFor(product);
    return `
    <article class="pc3">
      <a class="pc3-photo" data-product="${product.id}" href="${optionHash(product, first)}" aria-label="${name}، ${attr(first[0])}">${img(imageOf3(first))}${badge ? `<span class="pc3-badge">${badge}</span>` : ""}</a>
      <h3 class="pc3-name">${product.name}</h3>
      <div class="pc3-meta"><strong class="pc3-price price">${money(first[1])}</strong>${options.length === 1 ? `<span class="pc3-size">${first[0]}</span>` : ""}</div>
      ${options.length > 1 ? `<div class="pc3-sizes" role="group" aria-label="حجم ${name}">${options.map((option, i) => `<button type="button" class="pc3-pill" aria-pressed="${i === 0}" data-pc-sku="${skuFor(product, option)}" data-pc-price="${money(option[1])}" data-pc-img="${imageOf3(option) ?? ""}" data-pc-href="${optionHash(product, option)}" data-pc-label="${attr(option[0])}">${option[0]}</button>`).join("")}</div>` : ""}
      <button type="button" class="pc3-add" data-add-card="${skuFor(product, first)}" aria-label="أضف ${name} ${attr(first[0])} إلى السلة"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>أضف إلى السلة</span></button>
    </article>`;
  };
function renderCatalog() {
  const terms = searchTokens(get("search").value);
  const hasFilter = showAll || activeCategory !== "all" || terms.length;
  const idle = get("catalog-idle");
  if (idle) idle.hidden = !!hasFilter;
  const visible = !hasFilter ? [] : shopProducts
    .filter(product => !product.hidden)
    .filter(product => activeCategory === "all" || activeCategory === product.category)
    .map(product => ({product, options: matchingOptions(product, terms)}))
    .filter(({options}) => options.length);
  const sort = get("catalog-sort").value;
  if (sort) {
    const direction = sort === "price-low" ? 1 : -1;
    visible.sort((a,b) => direction * (Math.min(...a.options.map(option => option[1])) -
      Math.min(...b.options.map(option => option[1]))));
  }
  /* كل المنتجات من غير بحث: كل قسم في صف واحد بيتسحب يمين وشمال، وكل ما تنزل تلاقي قسم جديد.
     قسم واحد أو بحث: شبكة عادية. */
  const grouped = activeCategory === "all" && !terms.length;
  const box = get("products");
  box.classList.toggle("pc-rows", grouped && visible.length > 0);
  box.innerHTML = !grouped ? visible.map(productCard3).join("") : shopCategories.map(([id, label]) => {
    const items = visible.filter(({product}) => product.category === id);
    if (!items.length) return "";
    return `<section class="pc-row" aria-labelledby="pcr-${id}">
      <div class="pc-row-head"><h3 id="pcr-${id}">${label}</h3><span class="pc-row-n">${number.format(items.length)} ${items.length > 10 || items.length < 3 ? "منتج" : "منتجات"}</span><button type="button" class="pc-row-all" data-filter="${id}">عرض الكل</button></div>
      <div class="pc-row-wrap">
        <button type="button" class="pc-arrow pc-prev" data-pcr="-1" aria-label="المنتجات السابقة" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        <div class="pc-track">${items.map(productCard3).join("")}</div>
        <button type="button" class="pc-arrow pc-next" data-pcr="1" aria-label="المنتجات التالية"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      </div>
    </section>`;
  }).join("");
  const visibleSkuCount = visible.reduce((count, {options}) => count + options.filter(option => option[3] !== null).length, 0);
  get("catalog-count").textContent = !hasFilter ? "" : activeCategory === "all" && !terms.length
    ? `${number.format(shopSize)} عبوة في ${number.format(shopCategories.length)} أقسام`
    : `${visible.length === 1 ? "نتيجة واحدة" : visible.length === 2 ? "نتيجتان" : number.format(visible.length) + (visible.length <= 10 ? " نتائج" : " نتيجة")}${visibleSkuCount ? " · " + number.format(visibleSkuCount) + " عبوة" : ""}`;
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

function badgeFor(product) {
  if (product.badge) return product.badge;
  if (product.components) return "عرض";
  return "";
}
function starRow(value) {
  const full = Math.round(value);
  return `<span class="stars" aria-hidden="true">${"★".repeat(full)}${"☆".repeat(5 - full)}</span>`;
}
/* آراء العملاء الحقيقية بس: المدير بيضيفها من الكاشير (آراء العملاء)، وreviews.js بيحمّلها هنا.
   المنتج اللي مالوش رأي لسه، القسم بتاعه مش بيظهر */
const realReviews = new Map();
const reviewsOf = product => realReviews.get(product.id) ?? [];
const safeUrl = url => /^https?:\/\//i.test(url ?? "") ? attr(url) : "";
function reviewCard(r) {
  const img = safeUrl(r.image), link = safeUrl(r.link), name = r.name || "عميل بيت الهنا";
  return `<li class="pp-rv">${img ? `<a class="rv-shot" href="${img}" target="_blank" rel="noopener"><img data-src="${img}" alt="صورة تعليق ${attr(name)}"></a>` : ""}
    ${r.name || r.body || r.stars ? `<div class="pp-rv-top"><span class="pp-rv-av" aria-hidden="true">${attr(name.charAt(0))}</span><span class="pp-rv-who"><b>${attr(name)}</b></span>${r.stars ? `${starRow(r.stars)}<span class="sr-only">${r.stars} من 5</span>` : ""}</div>` : ""}
    ${r.body ? `<p>${attr(r.body)}</p>` : ""}${link ? `<a class="pp-link rv-link" href="${link}" target="_blank" rel="noopener">عرض التعليق الأصلي</a>` : ""}</li>`;
}
const reviewCount = n => n === 1 ? "تقييم واحد" : n === 2 ? "تقييمان" : number.format(n) + (n <= 10 ? " تقييمات" : " تقييم");
function reviewsBlock(product) {
  const reviews = reviewsOf(product);
  if (!reviews.length) return "";
  const rated = reviews.filter(r => r.stars), avg = rated.reduce((sum, r) => sum + r.stars, 0) / rated.length;
  return `<section class="pp-reviews" id="pp-reviews" aria-labelledby="pp-reviews-title"><h3 id="pp-reviews-title">آراء <b>عملاء بيت الهنا</b></h3>
    ${rated.length ? `<div class="pp-avg"><strong>${number.format(Math.round(avg * 10) / 10)}</strong>${starRow(avg)}<span>من ${reviewCount(rated.length)}</span></div>` : ""}
    <ul class="pp-rv-list">${reviews.map(reviewCard).join("")}</ul></section>`;
}
function ratingButton(product) {
  const rated = reviewsOf(product).filter(r => r.stars);
  return rated.length ? `<button type="button" class="pp-rating" data-pp-jump="pp-reviews">${starRow(rated.reduce((x, r) => x + r.stars, 0) / rated.length)}<span>${reviewCount(rated.length)}</span></button>` : "";
}
/* "وصفات بتستخدم المنتج ده": الوصفات اللي المنتج متربط بيها، أو مكتوب اسمه في مكوّن مش متربط بمنتج تاني */
const rxNorm = s => String(s).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ٰٟ]/g, "");
const rxDrop = new Set(["زجاج", "بلاستيك", "عالي", "الجوده", "طبيعي", "خشن", "ناعم", "محمص", "مملح", "ساده", "كامل", "الحبه", "مل", "جم", "معصور", "علي", "البارد", "الرطب", "الملكي", "جامبو", "عرايشي", "كريمي", "مطحون", "بودر"]);
function productRecipes(product) {
  if (typeof recipes === "undefined" || !Array.isArray(recipes)) return [];
  const idOf = key => variants.get(key)?.product.id ?? (catalog.has(key) ? key : null);
  const direct = recipes.filter(r => (r.products ?? []).some(key => idOf(key) === product.id));
  const words = rxNorm(product.name).replace(/\(.*?\)/g, "").split(/\s+/).filter(w => w && !/\d/.test(w) && !rxDrop.has(w));
  const core = words.join(" ");
  const byText = core && (words.length > 1 || ["spices", "pantry", "olive-oil"].includes(product.category)) && !isOffer(product)
    ? recipes.filter(r => !direct.includes(r) && (r.ings ?? []).some(i => i.sku == null && rxNorm(i.t).includes(core))) : [];
  return [...direct, ...byText];
}
/* لو مفيش وصفة بتستخدم المنتج مباشرة: وصفات فيها منتجات من نفس القسم، أو فيها كلمة من اسمه، وإلا اختيارات ثابتة للمنتج ده */
function relatedRecipes(product) {
  if (typeof recipes === "undefined" || !Array.isArray(recipes) || isOffer(product)) return [];
  const catOf = key => (variants.get(key)?.product ?? catalog.get(key))?.category;
  const sameCat = recipes.filter(r => (r.products ?? []).some(key => catOf(key) === product.category));
  const words = rxNorm(product.name).replace(/\(.*?\)/g, "").split(/\s+/).filter(w => w.length >= 2 && !/\d/.test(w) && !rxDrop.has(w));
  const byWord = recipes.filter(r => !sameCat.includes(r) && (r.ings ?? []).some(i => words.some(w => rxNorm(i.t ?? "").split(/\s+/).includes(w))));
  let list = [...byWord, ...sameCat];
  if (list.length < 4) {
    let seed = [...product.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    const rest = recipes.filter(r => !list.includes(r));
    while (list.length < 6 && rest.length) list.push(rest.splice(seed++ % rest.length, 1)[0]);
  }
  return list;
}
function recipesRow(product) {
  const direct = productRecipes(product);
  const list = direct.length ? direct : relatedRecipes(product);
  if (!list.length) return "";
  return `<section class="pp-rx2" aria-labelledby="pp-rx2-title"><h3 id="pp-rx2-title">${direct.length ? "وصفات <b>تستخدم هذا المنتج</b>" : "وصفات <b>تناسبه</b>"} <span class="pp-rx2-n">${number.format(Math.min(list.length, 10))}</span></h3>
    <div class="pp-rx2-row">${list.slice(0, 10).map(r => `<button type="button" class="pp-rx2-card" data-recipe="${attr(r.id)}"><img ${imgSrc(attr(r.photo), "230px")} alt="" width="160" height="120"><b>${attr(latinDigits(r.title))}</b>${r.time ? `<small>${attr(latinDigits(String(r.time).replace(/\.$/, "")))}</small>` : ""}</button>`).join("")}</div></section>`;
}
/* دايرة منتج في الشريط البرتقاني (صفحة المنتج، مكونات الباكدج، الوصفة): + والصورة و− والاسم والسعر */
function stepChip(key, attrs, {why = "", plus, minus, qty}) {
  const variant = variants.get(key);
  if (!variant) return "";
  const {product: item, option} = variant;
  return `<div class="st" role="listitem" ${attrs}="${key}">
    <a class="st-open" data-product="${item.id}" href="${optionHash(item, option)}" title="${attr(item.name + (why ? "، " + why : ""))}" aria-label="${attr([item.name, option[0], money(option[1]), why].filter(Boolean).join("، "))}">${photo(option[4] ?? item.image ?? null, "st-ph")}<span class="st-name">${item.name}</span><b class="st-price price">${money(option[1])}</b></a>
    <div class="st-q" role="group" aria-label="كمية ${attr(item.name)}"><button type="button" class="st-b" ${minus} aria-label="تقليل ${attr(item.name)}"${qty ? "" : " disabled"}>−</button><output class="st-n">${number.format(qty)}</output><button type="button" class="st-b" ${plus} aria-label="زيادة ${attr(item.name)}">+</button></div></div>`;
}
/* منتج بيزيد ويقل في السلة على طول */
const cartChip = window.cartChip = ({key, why}) => stepChip(key, "data-cart-key", {why, plus: "data-step-q=\"1\"", minus: "data-step-q=\"-1\"", qty: cart[key] ?? 0});
function syncSteps() {
  document.querySelectorAll("[data-cart-key]").forEach(chip => {
    const n = cart[chip.dataset.cartKey] ?? 0;
    chip.querySelector("output").textContent = number.format(n);
    chip.querySelector('[data-step-q="-1"]').disabled = !n;
  });
}
document.addEventListener("click", event => {
  const button = event.target.closest("[data-step-q]");
  if (!button) return;
  const chip = button.closest("[data-cart-key]"), key = chip.dataset.cartKey, name = variants.get(key)?.product.name;
  if (!name) return;
  if (button.dataset.stepQ === "1") {
    if (!addCartSelection([key])) { toast("وصلت إلى الحد الأقصى من هذا المنتج في السلة"); return; }
    window.bhFlyToCart?.(chip.querySelector("img") ?? button);
    toast("أُضيف إلى السلة: " + name);
    if (chip.closest(".rx-bar")) window.hannoSay?.(`رائع! ${name} في السلة`);
  } else {
    changeQuantity(key, -1);
    toast("حُذفت قطعة من السلة: " + name);
    if (button.disabled) chip.querySelector('[data-step-q="1"]').focus({preventScroll: true});
  }
});
let displayedProduct;
let returnHash = "", returnScroll = null;
const cartIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>';
/* صفحة المنتج: صورة بتلف (سحب يمين وشمال) ← الاسم وجنبه السعر ← الأحجام ← وصف ← أقسام مفتوحة بعناوين ← وصفات بتستخدمه ← آراء العملاء،
   وتحت شريط طلب لاصق فوقه ٣ منتجات مكمّلة صغيرة */
let ppRerender = null;
/* مكونات الباكدج: كل منتج لوحده، والعميل يزوّد أو يقلّل منه */
const bundleParts = product => {
  const list = (product.components ?? (product.id === "breakfast" ? [65, 21, 33, 80] : [])).map(sku => "sku-" + sku);
  return list.length && list.every(key => variants.has(key)) ? list : [];
};
const spinIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg>';
/* إبراز الكلمة المهمة في كل سطر: بولد وأكبر ولونها مختلف (طلب المالك).
   بنختار كلمة من قايمة كلمات مهمة لو موجودة، وإلا أطول كلمة "معنى" في السطر (مش حروف جر وكلام عام) */
const EMPH_STOP = new Set("من في على عن مع إلى الى أو او و ثم كل بعد قبل حسب لكل ده دي اللي التي الذي هو هي هذا هذه ممكن يمكن بيتم يتم لما عشان علشان بدل غير زي مثل بين جدا كمان".split(" "));
const EMPH_KEYS = /طبيعي|طبيعية|صحي|صحية|طاقة|مشبع|يشبع|ألياف|بروتين|فيتامين|معادن|خام|نقي|بكر|عسل|زيت|زيتون|سكر|حلاوة|إفطار|للإفطار|سناك|سلطة|طبخ|قرمش|طعم|نكهة|مضاد|هضم|مناعة|قلب|دهون|خفيف|غني|غنية|سريع|سهل|بيتي|أطفال|ريجيم/;
function emph(text, _n, cls) {
  if (!text || /<[a-z]/i.test(text)) return text ?? "";
  const words = String(text).split(" ");
  if (words.length < 3) return text;
  const core = w => w.replace(/[.,،:؛!؟()"«»\-]/g, "");
  const ok = words.map((w, i) => ({w, i, c: core(w)})).filter(x => x.i < words.length - 1 && x.c.length >= 3 && !EMPH_STOP.has(x.c) && !/^\d/.test(x.c));
  if (!ok.length) return text;
  const pick = ok.find(x => EMPH_KEYS.test(x.c)) ?? ok.reduce((a, b) => b.c.length > a.c.length ? b : a);
  const w = words[pick.i], lead = w.match(/^[(«"]*/)[0], tail = w.slice(lead.length).match(/[.,،:؛!؟)"»]*$/)[0];
  words[pick.i] = `${lead}<b class="${cls}">${w.slice(lead.length, w.length - tail.length)}</b>${tail}`;
  return words.join(" ");
}
function showProduct(product, selectedOption) {
  displayedProduct = product.id;
  get("wa-float-product").href = whatsappLink("أود الاستفسار عن " + product.name);
  const badge = badgeFor(product);
  const content = product.content;
  const intro = content ? content.intro : (product.description ?? "");
  const many = product.options.length > 1;
  const section = (title, body) => `<section class="pp-sec"><h3 class="pp-sec-h">${title}</h3><div class="pp-sec-body">${body}</div></section>`;
  const list = items => `<ul class="pp-list">${items.map((text, i) => `<li>${emph(text, 2, "em-a")}</li>`).join("")}</ul>`;
  get("product-details").innerHTML = `
    <div class="pp pp4">
    <div class="pp-media" id="pp-media"><div id="variant-photo"></div>${badge ? `<span class="pp-badge">${badge}</span>` : ""}<p class="pp-spin-hint" aria-hidden="true">${spinIcon}<span>اسحب الصورة <b>يمينًا ويسارًا</b> لتراه من كل جهة</span></p></div>
    <div class="pp-main">
      <div class="pp-head">
        <h2 id="product-title">${product.name}</h2>
        <div class="pp-hprice"><strong id="variant-price" class="price"></strong><s id="variant-old" hidden></s><span class="pp-save" id="variant-save" hidden></span></div>
      </div>
      <div id="pp-rating-host">${ratingButton(product)}</div>
      <div class="pp-size-row">
        <span class="pp-sizes-label" id="sizes-label">${many ? "الحجم" : "العبوة"}</span>
        <div class="pp-sizes" role="radiogroup" aria-labelledby="sizes-label">${product.options.map(option => `<button type="button" class="pp-size" role="radio" aria-checked="false" data-sku="${skuFor(product, option)}">${option[0]}</button>`).join("")}</div>
      </div>
      <div class="pp-rx-host pp-rx-top" id="pp-rx-host">${recipesRow(product)}</div>
      ${intro ? `<div class="pp-intro"><p class="product-intro">${emph(intro, 3, "em-a")}</p></div>` : ""}
    </div>
    <div class="pp-lower">
      <div class="pp-info">
        ${content?.highlights?.length ? section("مميزات <b>المنتج</b>", list(content.highlights)) : ""}
        ${content?.uses?.length ? section("أفكار <b>للاستخدام</b>", list(content.uses)) : ""}
        <span id="spec-size" hidden></span>
        ${content?.note ? section("تفاصيل <b>الاستخدام</b>", `<p>${emph(content.note, 3, "em-a")}</p>`) : ""}
      </div>
      <div id="swap-slot" class="swap-slot"></div>
      <div id="pp-rv-host">${reviewsBlock(product)}</div>
    </div>
    <div class="pp-dock">
      ${bundleParts(product).length ? `<section class="pp-parts" aria-label="مكونات الباكدج"><div class="st-row" role="list">${bundleParts(product).map(key => stepChip(key, "data-part", {plus: 'data-part-q="1"', minus: 'data-part-q="-1"', qty: 1})).join("")}</div><button type="button" class="pp-i" id="pp-i" aria-label="كيف يُحسب سعر الباكدج؟" aria-expanded="false" aria-controls="pp-i-text">i</button><p class="pp-i-text" id="pp-i-text" role="status" hidden>سعر الباكدج يشمل كل المكونات، وأي زيادة تُحسب بسعرها العادي. وإذا أزلت أحد المكونات، تُحسب بقية المنتجات بسعرها العادي.</p></section>` : ""}
      <section class="pp-recs" id="pp-recs" aria-label="منتجات تكمّل اختيارك" hidden><div class="st-row" id="pp-chips" role="list"></div></section>
      <div class="pp-cta" role="group" aria-label="طلب المنتج">
        <div class="pp-qty" role="group" aria-label="الكمية">
          <button type="button" class="pp-qbtn" data-pp-q="1" aria-label="زيادة الكمية">+</button>
          <output id="pp-qty" aria-live="polite">1</output>
          <button type="button" class="pp-qbtn" data-pp-q="-1" aria-label="تقليل الكمية" disabled>−</button>
        </div>
        <button type="button" class="pp-add" id="add-product">${cartIcon}<span>أضف إلى السلة</span><b id="pp-add-total" class="price"></b></button>
      </div>
    </div>
    </div>`;
  const root = get("product-details");
  const sizeButtons = [...root.querySelectorAll(".pp-size")];
  let selectedSku = selectedOption ? skuFor(product, selectedOption) : skuFor(product, product.options[0]);
  let qty = 1;
  const qtyOut = get("pp-qty");
  /* كل المكونات موجودة = سعر الباكدج + الزيادات بسعرها. لو مكوّن اتشال، الباقي بيتحسب بسعره العادي */
  const parts = new Map(bundleParts(product).map(key => [key, 1]));
  const order = () => {
    if (!parts.size) return [[selectedSku, qty]];
    const whole = [...parts.values()].every(n => n > 0);
    return [...(whole ? [[selectedSku, qty]] : []), ...[...parts].map(([key, n]) => [key, (whole ? n - 1 : n) * qty])].filter(([, n]) => n > 0);
  };
  const syncParts = () => {
    if (!parts.size) return;
    const values = [...parts.values()], sum = values.reduce((a, b) => a + b, 0);
    root.querySelectorAll("[data-part]").forEach(row => {
      const n = parts.get(row.dataset.part);
      row.classList.toggle("off", !n);
      row.querySelector("output").textContent = number.format(n);
      row.querySelector('[data-part-q="-1"]').disabled = !n || sum === 1;
      row.querySelector('[data-part-q="1"]').disabled = n >= 10 || !!variants.get(row.dataset.part).option.hidden;
    });
  };
  const syncQty = () => {
    qtyOut.textContent = number.format(qty);
    root.querySelector('[data-pp-q="-1"]').disabled = qty <= 1;
    root.querySelector('[data-pp-q="1"]').disabled = qty >= 20;
    get("pp-add-total").textContent = money(order().reduce((sum, [key, n]) => sum + variants.get(key).option[1] * n, 0));
    syncParts();
  };
  const updateVariant = () => {
    const option = variants.get(selectedSku).option;
    const [label, price, , , variantPhoto] = option;
    const slot = get("swap-slot");
    if (slot && window.swapNoteFor) {
      slot.innerHTML = window.swapNoteFor(product.id, option);
      /* المنتجات المكمّلة بقت شرايح فوق شريط الطلب، فبنشيل قايمتها وزرار "أضف الـ3 للسلة" من جوه الصفحة */
      slot.querySelectorAll(".cx-block").forEach(block => block.remove());
      if (!slot.textContent.trim()) slot.innerHTML = "";
      slot.classList.remove("swap-in"); void slot.offsetWidth; slot.classList.add("swap-in");
    }
    const chips = get("pp-chips");
    const picks = window.complementPicks ? window.complementPicks([selectedSku]) : [];
    chips.innerHTML = picks.map(cartChip).join("");
    get("pp-recs").hidden = !chips.children.length;
    sizeButtons.forEach(button => {
      const on = button.dataset.sku === selectedSku;
      button.setAttribute("aria-checked", String(on));
      button.classList.toggle("on", on);
    });
    const image = variantPhoto ?? product.image;
    const offerPhoto = !!product.components;
    get("variant-photo").innerHTML = image
      ? `<div class="pp-stage"><img class="detail-photo${offerPhoto ? " detail-offer-photo" : ""}" src="${assetUrl(image)}" alt=""><span class="pp-ground" aria-hidden="true"></span></div>` + (product.imageNote ? `<p class="photo-note">${product.imageNote}</p>` : "")
      : product.category === "honey" ? photo(null) : "";
    get("pp-media").classList.toggle("pp-still", !image || offerPhoto);
    const gallery = [...new Set([image, ...(product.gallery ?? [])].filter(Boolean))];
    if (gallery.length > 1) {
      get("variant-photo").insertAdjacentHTML("beforeend", `<div class="product-gallery" role="group" aria-label="صور المنتج">${gallery.map((name, i) => `<button type="button" data-gallery-image="${name}" aria-label="صورة ${number.format(i + 1)} من ${attr(product.name)}" aria-pressed="${i === 0}">${photo(name)}</button>`).join("")}</div>`);
      get("variant-photo").querySelectorAll("[data-gallery-image]").forEach(button => button.addEventListener("click", () => {
        get("variant-photo").querySelector(".detail-photo").src = assetUrl(button.dataset.galleryImage);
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
    get("spec-size").textContent = label;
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
  const info = get("pp-i");
  if (info) {
    const show = on => { info.setAttribute("aria-expanded", String(on)); get("pp-i-text").hidden = !on; };
    info.addEventListener("click", event => { event.stopPropagation(); show(info.getAttribute("aria-expanded") !== "true"); });
    root.querySelector(".pp4").addEventListener("click", () => show(false));
  }
  root.querySelectorAll("[data-part-q]").forEach(button => button.addEventListener("click", () => {
    const key = button.closest("[data-part]").dataset.part;
    parts.set(key, Math.max(0, parts.get(key) + Number(button.dataset.partQ)));
    syncQty();
  }));
  get("add-product").addEventListener("click", event => {
    const button = event.currentTarget;
    if (parts.size) {
      const list = order();
      if (list.some(([key, n]) => (cart[key] ?? 0) + n > 99)) { toast("وصلت إلى الحد الأقصى من هذا المنتج في السلة"); return; }
      addCartSelection(list.flatMap(([key, n]) => Array(n).fill(key)));
      window.bhFlyToCart?.(root.querySelector(".detail-photo") ?? button);
      toast("أُضيف إلى السلة: " + product.name);
      setTimeout(() => { if (get("product-dialog").open && displayedProduct === product.id) get("product-dialog").close(); }, 650);
      return;
    }
    const have = cart[selectedSku] ?? 0;
    const add = Math.min(qty, 99 - have);
    if (add < 1) { toast("وصلت إلى الحد الأقصى من هذا المنتج في السلة"); return; }
    changeQuantity(selectedSku, add);
    window.bhFlyToCart?.(root.querySelector(".detail-photo") ?? button);
    button.classList.remove("done"); void button.offsetWidth; button.classList.add("done");
    toast("أُضيف إلى السلة: " + (add > 1 ? number.format(add) + " × " : "") + product.name);
    setTimeout(() => { if (get("product-dialog").open && displayedProduct === product.id) get("product-dialog").close(); }, 650);
  });
  ppRerender = () => {
    if (displayedProduct !== product.id) return;
    const host = get("pp-rx-host");
    if (host && !host.children.length) host.innerHTML = recipesRow(product);
    get("pp-rating-host").innerHTML = ratingButton(product);
    get("pp-rv-host").innerHTML = reviewsBlock(product);
    updateVariant();
  };
  setupTilt(get("pp-media"));
  updateVariant();
  if (!get("product-dialog").open) get("product-dialog").showModal();
  root.closest("dialog").scrollTop = 0;
}

/* "لف المنتج": صورة واحدة بس، فبنعمل إحساس 3D بإمالة الصورة مع السحب يمين وشمال، وبترجع مكانها بنطّة خفيفة لما تسيب */
function setupTilt(media) {
  if (!media || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let drag = null;
  const clamp = value => Math.max(-1, Math.min(1, value));
  const set = (t, tx) => {
    media.style.setProperty("--t", t.toFixed(3));
    media.style.setProperty("--tx", tx.toFixed(3));
    media.style.setProperty("--ta", Math.abs(t).toFixed(3));
  };
  media.addEventListener("dragstart", event => { if (event.target.closest(".pp-stage")) event.preventDefault(); });
  media.addEventListener("pointerdown", event => {
    if (media.classList.contains("pp-still") || !event.target.closest(".pp-stage") || event.button > 0) return;
    drag = {x: event.clientX, y: event.clientY, id: event.pointerId, w: media.clientWidth || 320, on: false};
  });
  media.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dx) < 6) { if (Math.abs(dy) > 10) drag = null; return; }
      drag.on = true;
      media.classList.add("tilting", "touched");
      try { media.setPointerCapture(event.pointerId); } catch {}
    }
    set(clamp(dx / (drag.w * .55)), clamp(dy / (drag.w * .9)));
  });
  const end = event => {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    drag = null;
    media.classList.remove("tilting");
    set(0, 0);
  };
  media.addEventListener("pointerup", end);
  media.addEventListener("pointercancel", end);
  media.addEventListener("lostpointercapture", end);
}
get("product-details").addEventListener("click", event => {
  const jump = event.target.closest("[data-pp-jump]");
  if (jump) {
    get(jump.dataset.ppJump)?.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start"});
    return;
  }
});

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

/* العروض والباكدجات ليها خانة لوحدها في السلة ومش بتتحسب في هدايا الطلب (ونفس الحساب في قاعدة البيانات) */
const lineIsOffer = line => isOffer(variants.get(line.key).product);
const linesTotal = lines => lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
const giftBase = (lines = currentLines()) => linesTotal(lines.filter(line => !lineIsOffer(line)));
window.bhGiftBase = giftBase;

function summarize(lines) {
  const subtotal = linesTotal(lines), base = giftBase(lines);
  const zone = zones[get("shipping-zone").value];
  /* هدية التوصيل المجاني (من 1,000 لو اختارها، ومن 2,000 دايمًا) */
  const freeShip = !!(lines.length && window.swapGiftFor?.(base)?.freeShip);
  const shipping = freeShip ? 0 : zone && lines.length ? zone[1] : null;
  const {discount = 0, cashback = 0} = lines.length ? window.bhOrderExtras?.(subtotal, shipping ?? 0) ?? {} : {};
  return {subtotal, base, zone, shipping, discount, cashback, total: Math.max(0, subtotal + (shipping ?? 0) - discount - cashback)};
}
/* بيانات الفاتورة من السلة الحالية (قبل التأكيد) */
window.bhInvoiceDraft = () => {
  const lines = currentLines(), sum = summarize(lines), gift = window.swapGiftFor?.(sum.base) ?? null, quiz = window.quizWinLine?.();
  return {...sum, ...checkoutValues(), zone: sum.zone?.[0] ?? "", date: new Date(),
    items: lines.map(line => ({name: line.name, size: line.label, qty: line.quantity, price: line.price, offer: lineIsOffer(line)})),
    gifts: [gift?.pick && !gift.pick.ship ? gift.pick.title : "", quiz ?? ""].filter(Boolean)};
};

function renderCart() {
  const lines = currentLines();
  const {subtotal, base, zone, shipping, discount, cashback, total} = summarize(lines);
  const totalQty = lines.reduce((sum, line) => sum + line.quantity, 0);
  get("cart-count").textContent = number.format(totalQty);
  get("cart-count").toggleAttribute("data-zero", !totalQty);
  get("open-cart").setAttribute("aria-label", totalQty ? "السلة، فيها " + number.format(totalQty) + (totalQty === 1 ? " منتج" : " منتجات") : "السلة فارغة");
  updateFreeShip(subtotal);
  syncSteps();
  const upsell = get("cart-upsell");
  if (upsell) {
    /* شريط الترشيحات بيفضل واقف مكانه بعد الإضافة */
    const at = upsell.querySelector(".cu-row")?.scrollLeft ?? 0;
    upsell.innerHTML = window.cartUpsell ? window.cartUpsell(lines, base) : "";
    const row = upsell.querySelector(".cu-row");
    if (row && at) row.scrollLeft = at;
  }
  const thumb = key => { const v = variants.get(key); return v ? (v.option[4] ?? v.product.image ?? null) : null; };
  const row = line => `
    <div class="cart-line">${photo(thumb(line.key), "cl-thumb")}
    <div class="cl-info"><strong>${line.name}</strong><small>${line.label}</small>
    <div class="quantity"><button type="button" data-quantity="${line.key}" data-change="-1" aria-label="${line.quantity === 1 ? "حذف" : "تقليل كمية"} ${line.name}">${line.quantity === 1 ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>' : "−"}</button><span aria-live="polite">${number.format(line.quantity)}</span><button type="button" data-quantity="${line.key}" data-change="1" aria-label="زيادة كمية ${line.name}">+</button></div></div>
    <b class="cl-total price">${money(line.price * line.quantity)}</b></div>`;
  const goods = lines.filter(line => !lineIsOffer(line)), offers = lines.filter(lineIsOffer);
  get("cart-lines").innerHTML = !lines.length
    ? `<div class="cart-empty"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 14h7l6 28h26l5-20H20" fill="none" stroke="#0F3D3E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="26" cy="50" r="3.5" fill="#C9822F"/><circle cx="45" cy="50" r="3.5" fill="#C9822F"/></svg><p>سلتك فارغة حتى الآن.</p><a class="cta-honey" href="#shop" data-close-cart>ابدأ التسوق</a></div>`
    : goods.map(row).join("")
      + (offers.length ? `<section class="cl-offers" aria-labelledby="cl-offers-t"><h3 id="cl-offers-t">عروض <b>بيت الهنا</b></h3><p>أسعار العروض مخفّضة، لذلك لا تُحسب ضمن هدايا الطلب.</p>${offers.map(row).join("")}</section>` : "");
  get("cs-count").textContent = totalQty ? number.format(totalQty) : "";
  get("cs-total").textContent = money(subtotal);
  get("cart-dialog").classList.toggle("is-empty", !lines.length);
  get("shipping-info").textContent = zone && lines.length
    ? "التوصيل (" + zone[0] + ")" + (zone[2] ? " خلال " + zone[2] : "")
    : (lines.length ? "اختر المنطقة ليظهر سعر الشحن." : "");
  const gift = lines.length ? window.swapGiftFor?.(base) ?? null : null;
  const sums = [
    ["المنتجات", money(linesTotal(goods)), goods.length || !offers.length],
    ["العروض", money(linesTotal(offers)), offers.length],
    [zone && shipping !== 0 ? "التوصيل (" + zone[0] + ")" : "التوصيل", shipping === 0 ? "مجاني 🎁" : shipping !== null ? money(shipping) : "اختر المنطقة", true],
    ["خصم الكود", "− " + money(discount), discount],
    ["كاش باك", "− " + money(cashback), cashback],
    ["هديتك 🎁", gift?.pick && !gift.pick.ship ? gift.pick.title : "", gift?.pick && !gift.pick.ship],
    [shipping !== null ? "الإجمالي" : "الإجمالي قبل التوصيل", money(total), true]
  ];
  get("cart-totals").innerHTML = sums.filter(([, , on]) => on).map(([dt, dd]) => `<div${dt.startsWith("هديتك") ? ' class="ct-gift"' : ""}><dt>${dt}</dt><dd>${dd}</dd></div>`).join("");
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
    /* الرجوع في التاريخ بينطّ لأول القسم، فبنرجّع العميل لنفس المكان اللي كان واقف فيه */
    const y = returnScroll, view = document.body.dataset.view;
    returnScroll = null;
    if (y !== null) {
      const back = () => { history.scrollRestoration = "auto"; if (document.body.dataset.view === view && !isProductHash(location.hash)) scrollTo({top: y, behavior: "instant"}); };
      addEventListener("popstate", () => { back(); requestAnimationFrame(back); }, {once: true});
    }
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
function setZones(groups) {
  const select = get("shipping-zone"), before = select.value;
  for (const key of Object.keys(zones)) delete zones[key];
  select.querySelectorAll("optgroup, option:not([value=''])").forEach(el => el.remove());
  for (const [key, g] of Object.entries(groups).sort((a, b) => (a[1].sort ?? 0) - (b[1].sort ?? 0))) {
    /* مدن الضواحي بتتكتب كل واحدة لوحدها من غير كلمة "ضواحي" (طلب المالك) */
    const box = key === "suburbs" ? document.createDocumentFragment() : document.createElement("optgroup");
    if (key !== "suburbs") box.label = g.label;
    for (const area of g.areas?.length ? g.areas : [g.label]) {
      zones[area] = [area, Number(g.fee) || 0, g.eta ?? "", key, g.label];
      box.append(new Option(area, area));
    }
    select.append(box);
  }
  if (zones[before]) select.value = before;
}
setZones(zoneGroups);

document.addEventListener("click", event => {
  const productLink = event.target.closest("a[data-product]");
  if (productLink && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    /* من منتج لمنتج (شرايح المكمّلات): نفضل فاكرين الصفحة اللي فتحنا منها أول منتج */
    if (!isProductHash(location.hash)) { returnHash = location.hash; returnScroll = scrollY; history.scrollRestoration = "manual"; }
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
/* لو الأسعار وصلت قبل الرسم، نطبقها قبل أول رسم عشان مفيش وميض بسعر قديم */
try { applyDbPrices(); } catch {}
/* أسعار قاعدة البيانات المشتركة: بتتكتب على نفس كائنات الخيارات اللي الكارت وصفحة المنتج بيقروا منها */
function applyDbPrices() {
  const P = window.bhPrices;
  if (!P || !P.loaded) return false;
  const hidden = P.hidden || new Set();
  let changed = false;
  for (const product of products) {
    const byCode = product.code ? P.byCode.get(String(product.code)) : undefined;
    let anyOff = false, allOff = true;
    for (const option of product.options) {
      const sku = option[3];
      /* الباكدجات ملهاش sku رقمي: مفتاحها id المنتج نفسه (زي "breakfast") */
      const price = sku != null ? P.bySku.get("sku-" + sku) : (P.bySku.get(product.id) ?? byCode);
      if (typeof price === "number" && price > 0 && option[1] !== price) {
        option[1] = price;
        changed = true;
      }
      /* منتج متوقف في الكاشير: الخيار بيتشال، ولو كل خيارات المنتج وقفت المنتج نفسه يختفي */
      const off = !!product.siteHidden || (sku != null ? hidden.has("sku-" + sku) : (hidden.has(product.id) || (product.code ? hidden.has("code:" + String(product.code)) : false)));
      if (option.hidden !== off) { option.hidden = off; changed = true; }
      if (off) anyOff = true; else allOff = false;
    }
    const productHidden = anyOff && allOff;
    if (product.hidden !== productHidden) { product.hidden = productHidden; changed = true; }
  }
  return changed;
}
window.bhApplyDbPrices = applyDbPrices;
/* لو الأسعار وصلت بعد تحميل الملف ده، نعيد الرسم أول ما توصل */
addEventListener("bh-prices-ready", () => {
  if (!applyDbPrices()) return;
  renderFeatured();
  renderHoneyOffers();
  renderCatalog();
  renderCart();
  /* صفحة منتج مفتوحة من الرابط: نعيد رسمها بالسعر الجديد */
  if (get("product-dialog").open && displayedProduct) {
    displayedProduct = undefined;
    syncProductFromUrl();
  }
});

renderFeatured();
renderHoneyOffers();
renderCatalog();
renderCart();
syncProductFromUrl();
window.bhPrices?.ready?.then(() => {
  if (!applyDbPrices()) return;
  renderFeatured();
  renderHoneyOffers();
  renderCatalog();
  renderCart();
  if (get("product-dialog").open && displayedProduct) {
    displayedProduct = undefined;
    syncProductFromUrl();
  }
});
/* recipes.js و complement.js بيتحمّلوا بعد الملف ده: لو صفحة المنتج اتفتحت من الرابط، نكمّل الوصفات والمكمّلات بعد ما يجهزوا،
   ونشيل أي شريط وصفات قديم ضافه recipes-ui.js تحت الصورة */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("#product-dialog .pp-media .pp-rx").forEach(strip => strip.remove());
  if (get("product-dialog").open && displayedProduct) ppRerender?.();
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
    ? "يتبقى لك " + money(left) + " للشحن المجاني"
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
  toast("أُضيف إلى السلة: " + variant.product.name);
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
    suggBox.innerHTML = '<p class="sugg-empty">لا يوجد منتج بهذا الاسم. جرّب كلمة أخرى أو اسألنا عبر واتساب.</p>';
    suggBox.hidden = false;
    return;
  }
  suggBox.innerHTML = hits.slice(0, 6).map(({product, options}) => {
    const cheapest = Math.min(...options.map(([, price]) => price));
    const href = options.length === 1 ? optionHash(product, options[0]) : productHash(product.id);
    const image = options.find(option => option[4])?.[4] ?? product.image;
    return `<a role="option" class="sugg-item" data-product="${product.id}" href="${href}">${image ? photo(image) : `<span class="sugg-noimg"></span>`}<span class="sugg-name">${product.name}</span><span class="sugg-price">${options.length > 1 ? "من " : ""}${money(cheapest)}</span></a>`;
  }).join("") + (hits.length > 6 ? `<a class="sugg-all" href="#shop">عرض كل النتائج (${number.format(hits.length)})</a>` : "");
  suggBox.hidden = false;
}
get("search").addEventListener("input", renderSuggestions);
get("search").addEventListener("focus", renderSuggestions);
get("search").addEventListener("keydown", event => { if (event.key === "Escape") suggBox.hidden = true; });
document.addEventListener("click", event => {
  if (event.target.closest(".sugg-item, .sugg-all")) { suggBox.hidden = true; return; }
  if (!event.target.closest(".searchbar")) suggBox.hidden = true;
});

/* ===== خطوة بيانات الطلب (checkout) =====
   الطلب بيتسجل في قاعدة البيانات من account.js. الاسم والموبايل والعنوان بيتحفظوا محليًا للمرة الجاية،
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
function setCartStep(step) {
  const dlg = get("cart-dialog");
  dlg.dataset.step = step;
  get("cs-title-text").textContent = step === "checkout" ? "بيانات الطلب" : "سلتك";
}
function checkoutErrors() {
  const {name, phone, address} = checkoutValues();
  return {
    "ck-name": name.length < 2 ? "اكتب اسمك (حرفين على الأقل)." : "",
    "ck-phone": !phone ? "اكتب رقم الموبايل." : !/^01[0125]\d{8}$/.test(phone) ? "يجب أن يتكوّن الرقم من 11 رقمًا ويبدأ بـ 010 أو 011 أو 012 أو 015." : "",
    "ck-address": address.length < 8 ? "اكتب العنوان بالتفصيل (الشارع ورقم العمارة)." : "",
    "shipping-zone": get("shipping-zone").value ? "" : "اختر المنطقة لنحسب سعر الشحن."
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
  (empty ?? get("bh-place-order"))?.focus({preventScroll: true});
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
get("cart-dialog").addEventListener("close", () => setCartStep("cart"));
