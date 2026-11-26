const zones = {
  cairo:["القاهرة والجيزة",74,"١–٢ يوم"],
  shorouk:["الشروق",81,"المدة بتتأكد حسب العنوان"],
  suburbs:["باقي ضواحي القاهرة والجيزة",81,"المدة بتتأكد حسب العنوان"],
  alex:["الإسكندرية",92,"المدة بتتأكد حسب العنوان"],
  canal:["مدن القناة",99,"٢–٣ أيام"],
  delta:["الدلتا",106,"٢–٣ أيام"],
  upper:["شمال الصعيد",123,"٣–٥ أيام"],
  south:["قنا والأقصر وأسوان",147,"٣–٥ أيام"],
  borders:["المحافظات الحدودية",164,"٥–٧ أيام"],
  sinai:["جنوب سيناء",196,"المدة بتتأكد حسب العنوان"]
};

const get = id => document.getElementById(id);
const number = new Intl.NumberFormat("ar-EG");
const money = value => number.format(value) + " ج.م.";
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

function renderHoneyOffers() {
  get("offer-grid").innerHTML = honeyOffers.map(offer => {
    const price = offer.options[0][1];
    const original = offerOriginal(offer);
    const href = productHash(offer.id);
    return `
    <article class="product-card offer-card">
      <a class="offer-photo" data-product="${offer.id}" href="${href}" aria-label="تفاصيل ${offer.name}">${photo(offer.image)}</a>
      <div class="offer-copy">
        <h3>${offer.name}</h3>
        <p>${offer.description}</p>
        <div class="offer-price"><strong>${money(price)}</strong><del aria-label="سعر العبوات منفردة">${money(original)}</del><span>وفر ${money(original - price)}</span></div>
        <a class="primary" data-product="${offer.id}" href="${href}">شوف العرض</a>
      </div>
    </article>`;
  }).join("");
}

function renderCatalog() {
  const terms = searchTokens(get("search").value);
  const minRaw = get("price-min").value.trim();
  const maxRaw = get("price-max").value.trim();
  const minPrice = minRaw === "" ? null : Number(minRaw);
  const maxPrice = maxRaw === "" ? null : Number(maxRaw);
  const visible = products
    .filter(product => activeCategory === "all" || activeCategory === product.category)
    .map(product => ({product, options: matchingOptions(product, terms).filter(([, price]) =>
      (minPrice === null || price >= minPrice) && (maxPrice === null || price <= maxPrice))}))
    .filter(({options}) => options.length);
  const sort = get("catalog-sort").value;
  if (sort) {
    const direction = sort === "price-low" ? 1 : -1;
    visible.sort((a,b) => direction * (Math.min(...a.options.map(option => option[1])) -
      Math.min(...b.options.map(option => option[1]))));
  }
  get("products").innerHTML = visible.map(({product, options}) => {
    const cheapest = Math.min(...options.map(([, price]) => price));
    const priceLabel = (options.length > 1 ? "من " : "") + money(cheapest);
    const href = options.length === 1 ? optionHash(product, options[0]) : productHash(product.id);
    const image = options.find(option => option[4])?.[4] ?? product.image;
    return `
    <article class="product-card${product.components ? " catalog-offer" : ""}">
      <a class="product-photo" data-product="${product.id}" href="${href}" aria-label="تفاصيل ${product.name}">${photo(image)}</a>
      <div class="product-copy"><h3>${product.name}</h3>${product.content ? `<p class="card-description">${product.content.intro}</p>` : ""}<p>${options.map(([label]) => label).join(" / ")}</p>
      <div class="product-action"><strong>${priceLabel}</strong><a class="secondary" data-product="${product.id}" href="${href}">${options.length > 1 ? "اختار العبوة" : "اطلب المنتج"}</a></div></div>
    </article>`;
  }).join("");
  const visibleSkuCount = visible.reduce((count, {options}) => count + options.filter(option => option[3] !== null).length, 0);
  get("catalog-count").textContent = activeCategory === "all" && !terms.length
    ? `${number.format(catalogSize)} عبوة في ${number.format(categories.length)} أقسام، بالإضافة للباكدجات`
    : `${number.format(visible.length)} نتيجة${visibleSkuCount ? " · " + number.format(visibleSkuCount) + " عبوة" : ""}`;
  get("no-results").hidden = !!visible.length;
}

function selectCategory(id, scroll) {
  activeCategory = id;
  get("catalog-category").value = id;
  if (scroll) {
    get("search").value = "";
  }
  get("filters").querySelectorAll("button").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.filter === id));
  });
  renderCatalog();
  if (scroll) {
    get("shop").scrollIntoView();
    get("filters").querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
  }
}

let displayedProduct;
let returnHash = "";
function showProduct(product, selectedOption) {
  displayedProduct = product.id;
  get("product-details").innerHTML = `
    <h2 id="product-title">${product.name}</h2>
    <div id="variant-photo"></div>
    ${product.content ? `<p class="product-intro">${product.content.intro}</p>` : (product.description ? `<p>${product.description}</p>` : "")}
    <dl class="product-facts">
      <div><dt>التوفر</dt><dd>بيتأكد مع الفريق على واتساب</dd></div>
      ${product.allergen ? `<div><dt>الحساسية</dt><dd>${product.allergen}</dd></div>` : ""}
      <div id="variant-sku-row"><dt>كود العبوة</dt><dd id="variant-sku"></dd></div>
    </dl>
    <label for="variant">${product.options.length > 1 ? "اختار حجم العبوة" : "العبوة"}</label>
    <select id="variant">${product.options.map(option => `<option value="${skuFor(product, option)}">${option[0]} · ${money(option[1])}</option>`).join("")}</select>
    <div class="detail-actions"><button type="button" class="primary" id="add-product">أضف للسلة</button>
      <strong id="variant-price"></strong></div>
    ${product.content ? `<div class="product-editorial">
      <section><h3>مميزات المنتج</h3><ul>${product.content.highlights.map(text => `<li>${text}</li>`).join("")}</ul></section>
      <section><h3>أفكار للاستخدام</h3><ul>${product.content.uses.map(text => `<li>${text}</li>`).join("")}</ul></section>
      ${product.content.note ? `<details class="product-use-details"><summary>تفاصيل الاستخدام</summary><p>${product.content.note}</p></details>` : ""}
      ${product.content.sources.length ? `<details class="content-sources"><summary>اعرف أكثر عن المكوّن</summary><p>معلومات عامة عن المكوّن؛ مواصفات العبوة هي المرجع لتركيبة المنتج وطريقة استخدامه.</p><ul>${product.content.sources.map(([label, url]) => `<li><a href="${url}" target="_blank" rel="noopener">${label} ↗</a></li>`).join("")}</ul></details>` : ""}
    </div>` : ""}`;
  const select = get("variant");
  if (selectedOption) select.value = skuFor(product, selectedOption);
  const updateVariant = () => {
    const option = variants.get(select.value).option;
    const [, price, , sku, variantPhoto] = option;
    const image = variantPhoto ?? product.image;
    get("variant-photo").innerHTML = image
      ? photo(image, product.components ? "detail-photo detail-offer-photo" : "detail-photo") + (product.imageNote ? `<p class="photo-note">${product.imageNote}</p>`
        : product.options.length > 1 && !variantPhoto
          ? '<p class="photo-note">الصورة للتعريف بالمنتج. اختار حجم العبوة من القائمة.</p>' : "")
      : product.category === "honey" ? photo(null) : "";
    const gallery = [...new Set([image, ...(product.gallery ?? [])].filter(Boolean))];
    if (gallery.length > 1) {
      get("variant-photo").insertAdjacentHTML("beforeend", `<div class="product-gallery" role="group" aria-label="صور المنتج">${gallery.map((name, i) => `<button type="button" data-gallery-image="${name}" aria-label="صورة ${number.format(i + 1)} من ${product.name}" aria-pressed="${i === 0}">${photo(name)}</button>`).join("")}</div>`);
      get("variant-photo").querySelectorAll("[data-gallery-image]").forEach(button => button.addEventListener("click", () => {
        get("variant-photo").querySelector(".detail-photo").src = "assets/" + button.dataset.galleryImage + ".webp";
        get("variant-photo").querySelectorAll("[data-gallery-image]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      }));
    }
    get("variant-price").textContent = money(price);
    get("variant-sku-row").hidden = sku === null;
    get("variant-sku").textContent = sku === null ? "" : number.format(sku);
  };
  select.addEventListener("change", () => {
    history.replaceState(null, "", optionHash(product, variants.get(select.value).option));
    updateVariant();
  });
  get("add-product").addEventListener("click", () => {
    changeQuantity(select.value, 1);
    get("product-dialog").close();
    get("status").textContent = "اتضاف للسلة: " + product.name;
    get("status").hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { get("status").hidden = true; }, 2600);
  });
  updateVariant();
  if (!get("product-dialog").open) get("product-dialog").showModal();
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
  get("cart-count").textContent = number.format(lines.reduce((sum, line) => sum + line.quantity, 0));
  get("cart-lines").innerHTML = lines.map(line => `
    <div class="cart-line"><div><strong>${line.name}</strong><small>${line.label} · ${money(line.price * line.quantity)}</small></div>
    <div class="quantity"><button type="button" data-quantity="${line.key}" data-change="-1" aria-label="تقليل كمية ${line.name}">−</button><span>${number.format(line.quantity)}</span><button type="button" data-quantity="${line.key}" data-change="1" aria-label="زيادة كمية ${line.name}">+</button></div></div>`).join("") || "<p>السلة فاضية.</p>";
  get("shipping-info").textContent = zone && lines.length
    ? (needsConfirmation ? "هنأكد سعر الشحن على واتساب بعد مراجعة الوزن بالتغليف." : "مدة التوصيل: " + zone[2] + " · التقدير بيتأكد بعد وزن الشحنة بالتغليف.")
    : (lines.length ? "اختار المنطقة عشان تشوف تقدير الشحن." : "");
  get("cart-totals").innerHTML = `
    <div><dt>المنتجات</dt><dd>${money(subtotal)}</dd></div>
    <div><dt>تقدير الشحن</dt><dd>${shipping !== null ? money(shipping) : (zone && lines.length ? "يتأكد على واتساب" : "—")}</dd></div>
    <div><dt>${shipping !== null ? "الإجمالي التقديري" : "إجمالي المنتجات قبل الشحن"}</dt><dd>${money(subtotal + (shipping ?? 0))}</dd></div>`;
  const link = get("send-order");
  link.hidden = !lines.length;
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
get("filters").innerHTML = [["all","الكل"], ...categories].map(([id,label]) =>
  `<button type="button" data-filter="${id}" aria-pressed="${id === "all"}">${label}</button>`).join("");
get("catalog-category").replaceChildren(...[["all", "كل الأقسام"], ...categories].map(([id, label]) => new Option(label, id)));
get("catalog-category").addEventListener("change", event => selectCategory(event.target.value, false));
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
  if (data.filter) selectCategory(data.filter, false);
  if (data.close) get(data.close).close();
  if (data.quantity) {
    changeQuantity(data.quantity, Number(data.change));
    const replacement = [...get("cart-lines").querySelectorAll("button")].find(button =>
      button.dataset.quantity === data.quantity && button.dataset.change === data.change);
    (replacement ?? get("shipping-zone")).focus();
  }
});

function openCart() {
  renderCart();
  get("cart-dialog").showModal();
}
get("open-cart").addEventListener("click", openCart);
get("shipping-cart").addEventListener("click", openCart);
get("shipping-zone").addEventListener("change", renderCart);
get("search").addEventListener("input", renderCatalog);
get("catalog-sort").addEventListener("change", renderCatalog);
get("price-min").addEventListener("input", renderCatalog);
get("price-max").addEventListener("input", renderCatalog);
get("clear-filters").addEventListener("click", () => {
  get("search").value = "";
  get("price-min").value = "";
  get("price-max").value = "";
  get("catalog-sort").value = "";
  selectCategory("all", false);
});
get("cart-update").hidden = !reviewedOldCart;
renderFeatured();
renderHoneyOffers();
renderCatalog();
renderCart();
syncProductFromUrl();

function openBudget() {
  get("budget-dialog").showModal();
  get("budget-amount").focus();
}
get("open-budget").addEventListener("click", openBudget);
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
