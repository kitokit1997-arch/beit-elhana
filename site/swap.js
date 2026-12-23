// بدّل واكسب: بطاقات الاستبدال + شريط الباقة بالوش المتغيّر + هدية عند 2000 ج
// يعتمد على متغيرات shop.js العامة: variants, cart, addCartSelection, money, number, get, photo, toast, openCart

const GIFT_MIN = 2000;
const SLIDER_MAX = 5000;
const giftKey = "bayt-elhana-gift-v1";

// المنتجات العشرة: sku = مفتاح العبوة في الكتالوج
const swaps = [
  {sku: "sku-3", short: "المارجرين",  from: "المارجرين والسمنة النباتية", icon: "🧈", why: "رشّة على الإفطار والسلطة بطعم أغنى، ومكوّن واحد فقط.", pair: ["sku-23", "sku-65"]},
  {sku: "sku-4", short: "الزيت المكرر",  from: "زيت عباد الشمس والذرة المكرر", icon: "🌻", why: "للطهي اليومي: زيت زيتون بدلًا من الزيوت المكررة.", pair: ["sku-66", "sku-23"]},
  {sku: "sku-20", short: "النوتيلا", from: "النوتيلا وسبريدات الشوكولاتة", icon: "🍫", why: "متعة الشوكولاتة نفسها على الخبز، باختيار أبسط.", pair: ["sku-65", "sku-39"]},
  {sku: "sku-31", short: "المربى", from: "المربى والسكر على الإفطار", icon: "🍓", why: "حلاوة طبيعية للإفطار والزبادي والشوفان.", pair: ["sku-65", "sku-48"]},
  {sku: "sku-39", short: "الشوكولاتة", from: "الشوكولاتة والبارات", icon: "🍬", why: "وجبة خفيفة حلوة تحملها في حقيبتك أو علبة الغداء.", pair: ["sku-48", "sku-23"]},
  {sku: "sku-48", short: "الشيبسي", from: "الشيبسي والمقرمشات", icon: "🥔", why: "مقرمش ومشبع، للمشاهدة والمذاكرة والضيوف.", pair: ["sku-39", "sku-31"]},
  {sku: "sku-65", short: "الكورن فليكس", from: "الكورن فليكس السكري", icon: "🥣", why: "إفطار دافئ في 5 دقائق، تحلّيه بالعسل أو التمر.", pair: ["sku-31", "sku-39"]},
  {sku: "sku-66", short: "البقسماط", from: "البقسماط الجاهز", icon: "🍞", why: "لتغطية الدجاج والكفتة وللعجين في المنزل.", pair: ["sku-4", "sku-65"]},
  {sku: "sku-23", short: "المايونيز", from: "المايونيز والصوصات الجاهزة", icon: "🥫", why: "صوص طحينة في دقيقة: طحينة وليمون وماء.", pair: ["sku-3", "sku-66"]},
  {sku: "sku-76", short: "السكر الأبيض", from: "السكر الأبيض", icon: "🧂", why: "حلِّ الشاي والقهوة والحلويات دون سكر أبيض.", pair: ["sku-65", "sku-20"]},
].filter(swap => variants.has(swap.sku));
const swapBySku = new Map(swaps.map(swap => [swap.sku, swap]));
const swapsByProduct = new Map();
for (const swap of swaps) {
  const id = variants.get(swap.sku).product.id;
  swapsByProduct.set(id, [...(swapsByProduct.get(id) ?? []), swap]);
}

// الهدايا حسب قيمة الطلب (طلب المالك، 22 ديسمبر):
// 500 ج: هدية من 3 · 1,000 ج: هدية من 3 أو توصيل مجاني · 2,000 ج: توصيل مجاني + هدية من 3
// كل مرحلة بتحل محل اللي قبلها (مش بتتجمّع). الحساب النهائي في قاعدة البيانات (site_place_order).
const giftProducts = [
  {id: "tea",   sku: "sku-68", title: "شاي الأنوثة"},
  {id: "oats",  sku: "sku-65", title: "شوفان كامل الحبة"},
  {id: "honey", sku: "sku-29", title: "عسل البردقوش"},
].filter(item => variants.has(item.sku));
const SHIP = {id: "ship", title: "توصيل مجاني", ship: true};
const giftOption = id => id === "ship" ? SHIP : giftProducts.find(item => item.id === id) ?? null;
/* هدية خلصت من المخزن مش بتتعرض */
const giftReady = id => id === "ship" || (!!giftOption(id) && !variants.get(giftOption(id).sku).option.hidden);
const packs = giftProducts.map(item => item.id);
const gifts = [
  {id: "t500",  min: 500,  art: "t500",  short: "هدية تختارها",         title: "هدية تختارها",            options: packs,             freeShip: false},
  {id: "t1000", min: 1000, art: "t1000", short: "توصيل مجاني",          title: "هدية أو توصيل مجاني",      options: [...packs, "ship"], freeShip: false},
  {id: "t2000", min: 2000, art: "t2000", short: "هدية + توصيل مجاني",   title: "توصيل مجاني + هدية تختارها", options: packs,             freeShip: true},
];
const FIRST_GIFT = Math.min(...gifts.map(gift => gift.min));
const unlockedGifts = subtotal => gifts.filter(gift => subtotal >= gift.min);
const nextGift = subtotal => gifts.find(gift => subtotal < gift.min) ?? null;
const truckSVG = '<svg class="gift-truck" viewBox="0 0 48 48" aria-hidden="true"><path d="M4 14h24v18H4zM28 20h9l7 7v5H28z" fill="var(--c-olive-wash)" stroke="var(--c-olive)" stroke-width="2.4" stroke-linejoin="round"/><circle cx="13" cy="34" r="4.2" fill="#fff" stroke="var(--c-olive)" stroke-width="2.4"/><circle cx="36" cy="34" r="4.2" fill="#fff" stroke="var(--c-olive)" stroke-width="2.4"/><path d="M9 20h10M9 25h6" stroke="var(--c-honey)" stroke-width="2.4" stroke-linecap="round"/></svg>';
/* علبة هدية عليها فيونكة */
const bowSVG = '<svg class="gift-bow" viewBox="0 0 48 48" aria-hidden="true"><g stroke="var(--c-honey-text)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><rect x="8" y="23" width="32" height="21" rx="3" fill="var(--c-gold)"/><rect x="5" y="16" width="38" height="9" rx="2.5" fill="var(--c-gold)"/><path d="M20.5 16h7v28h-7z" fill="var(--c-honey)"/><path d="M24 16C20 6 11 4 11 10s8 6 13 6z" fill="var(--c-honey)"/><path d="M24 16c4-10 13-12 13-6s-8 6-13 6z" fill="var(--c-honey)"/></g></svg>';
/* علامة كل مرحلة: 500 علبة هدية · 1000 عربية · 2000 علبة + عربية */
const tierIcons = {t500: bowSVG, t1000: truckSVG, t2000: bowSVG + truckSVG};
/* صورة الخيار: منتج أو عربية توصيل */
/* على الخلفية الزيتي (كارت العروض) بنستخدم صورة العبوة مقصوصة من غير خلفية (assets/cut/) */
const cutImages = new Set(["white-catalog-sku-68", "marjoram-250-white", "pack-65"]);
const giftArt = (id, cls = "gift-photo") => {
  if (tierIcons[id]) return `<span class="${cls} tier-art${id === "t2000" ? " is-both" : ""}">${tierIcons[id]}</span>`;
  if (id === "ship") return `<span class="${cls} gift-ship">${truckSVG}</span>`;
  const name = imageOf(giftOption(id).sku);
  if (cls.includes("go-img") && cutImages.has(name)) return `<img class="${cls} go-cut" data-src="assets/cut/${name}.webp" alt="">`;
  return photo(name, cls);
};
window.giftTiers = {gifts, unlocked: unlockedGifts, next: nextGift, products: giftProducts, option: giftOption, art: giftArt};

// مراحل الوش: الحد الأدنى لكل مرحلة
const moods = [
  {min: 0,        id: "start", gift: null,    title: "لنبدأ! 👋",            text: "حرّك السهم: كلما كبرت باقتك، كسبت هدية أكبر."},
  {min: 500,      id: "tea",   gift: "t500",  title: "مبروك! اختر هديتك 🎁", text: "وعند 1,000 ج.م. يمكنك اختيار توصيل مجاني بدلًا من الهدية."},
  {min: 1000,     id: "honey", gift: "t1000", title: "مبروك! هدية أو توصيل مجاني 🍯", text: "اختر ما يناسبك. وعند 2,000 ج.م. تحصل على الاثنين."},
  {min: GIFT_MIN, id: "won",   gift: "t2000", title: "لقد كسبت معنا! 🎉",        text: "توصيل مجاني + هدية تختارها من الأسفل."},
];
const moodFor = value => [...moods].reverse().find(mood => value >= mood.min);

const priceOf = sku => variants.get(sku).option[1];
const nameOf = sku => variants.get(sku).product.name;
const sizeOf = sku => variants.get(sku).option[0];
const imageOf = sku => {
  const {product, option} = variants.get(sku);
  return option[4] ?? product.image ?? fallbackImages[product.id] ?? null;
};
const fallbackImages = {dates: "dates"};
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function loadChoices() {
  try { const v = JSON.parse(localStorage.getItem(giftKey) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
function loadGift(tierId) { return loadChoices()[tierId] ?? null; }
function saveGift(tierId, optionId) {
  const all = loadChoices(); all[tierId] = all.last = optionId;
  try { localStorage.setItem(giftKey, JSON.stringify(all)); } catch {}
}
/* آخر اختيار للعميل بيكمّل معاه في كل المراحل اللي ينفع فيها. من غير اختيار = null ونطلب منه يختار */
const chosenOption = tier => {
  const all = loadChoices(), ok = id => tier.options.includes(id) && giftReady(id);
  return ok(all.last) ? all.last : ok(all[tier.id]) ? all[tier.id] : null;
};
/* الهدية اللي هتتكتب في الطلب: أعلى مرحلة اتفتحت + الاختيار بتاعها */
function giftLine(subtotal) {
  const open = unlockedGifts(subtotal);
  if (!open.length) return null;
  const tier = open[open.length - 1];
  const pick = giftOption(chosenOption(tier));
  const freeShip = tier.freeShip || pick?.ship === true;
  const title = [tier.freeShip ? "توصيل مجاني" : "", pick?.title ?? ""].filter(Boolean).join(" + ");
  const note = [pick && !pick.ship ? `${pick.title} ${sizeOf(pick.sku)} هدية` : "", freeShip ? "التوصيل على حسابنا" : ""].filter(Boolean).join(" و");
  return {id: tier.id, tier, pick, sku: pick?.sku ?? null, title, note, freeShip};
}
window.swapGiftFor = giftLine;
window.GIFT_MIN = GIFT_MIN;

/* ---------- 1) قايمة المنتجات المختارة (منتج واحد لكل صنف) ---------- */
const uniqueBy = (list, key) => list.filter((item, i) => list.findIndex(other => key(other) === key(item)) === i);
const productOf = sku => variants.get(sku).product.id;
const listSkus = uniqueBy(swaps.map(swap => swap.sku), productOf);

function productCard(sku, index) {
  const {product, option} = variants.get(sku);
  return `<article class="pl-card" style="--i:${index}">
    <a class="pl-photo" data-product="${product.id}" href="#sku=${option[3] ?? ""}" aria-label="تفاصيل ${product.name}">${photo(imageOf(sku), "pl-img", "(min-width: 900px) 240px, 40vw")}</a>
    <div class="pl-copy"><h3>${product.name}</h3><small>${sizeOf(sku)}</small><strong class="price">${money(priceOf(sku))}</strong></div>
    <button type="button" class="pl-add" data-swap-add="${sku}"><span>أضفه إلى السلة</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
  </article>`;
}

/* قايمة "اختيارات بيت الهنا" اتشالت من صفحة المنتجات بطلب المالك؛ الدالة بتخرج لو مفيش #swap-grid */
function renderSwaps() {
  const grid = get("swap-grid");
  if (!grid) return;
  grid.innerHTML = listSkus.map(productCard).join("");
  grid.addEventListener("click", event => {
    const button = event.target.closest("[data-swap-add]");
    if (!button) return;
    const sku = button.dataset.swapAdd;
    if (!addCartSelection([sku])) return;
    const card = button.closest(".pl-card");
    button.classList.add("done");
    button.querySelector("span").textContent = "أُضيف ✓";
    setTimeout(() => { button.classList.remove("done"); button.querySelector("span").textContent = "أضفه إلى السلة"; }, 1600);
    window.bhFlyToCart?.(card.querySelector(".pl-img"));
    toast("أُضيف إلى السلة: " + nameOf(sku));
  });
}

function updateSwapCounter() {
  const el = get("swap-count");
  if (!el) return;
  const count = swaps.filter(swap => cart[swap.sku]).length;
  el.textContent = number.format(count) + " من " + number.format(swaps.length);
  const bar = get("swap-count-bar");
  if (bar) bar.style.setProperty("--p", (count / swaps.length).toFixed(3));
}

/* ---------- 2) المتسوّق السريع: أقسام البيت + الميزانية + الباقة ---------- */
/* أقسام البيت: كل قسم ليه صورة أكل حقيقية (assets/cats/) ومنتجات الباقة بتاعته. دوسة على القسم بتشيله من الباقة (✕ كبيرة على الصورة) ودوسة تانية بترجّعه. */
const needs = [
  {id: "breakfast", label: "إفطار", skus: ["sku-65", "sku-31", "sku-20"]},
  {id: "snacks", label: "سناكس", skus: ["sku-48", "sku-49"]},
  {id: "cooking", label: "طبخ", skus: ["sku-4", "sku-23", "sku-3", "sku-66"]},
  {id: "sweets", label: "حلويات", skus: ["sku-39", "sku-76"]},
  {id: "drinks", label: "مشروبات", skus: ["sku-79", "sku-71"]},
  {id: "spices", label: "توابل", skus: ["sku-80", "sku-82", "sku-83"]},
].map(need => ({...need, skus: need.skus.filter(sku => variants.has(sku))})).filter(need => need.skus.length);
const offNeeds = new Set();
const needsKey = "bh-quick-off";
try { (JSON.parse(sessionStorage.getItem(needsKey) || "[]")).forEach(id => offNeeds.add(id)); } catch {}
/* تعديلات العميل على الباقة المقترحة:
   ✕ = المنتج يتشال ويفضل متشال وانت بتحرّك الشريط (الميزانية بتروح لمنتجات تانية)، لحد ما تغيّر الأقسام أو تدوس "رجّع".
   + = عبوة زيادة فوق الاقتراح، وبتترجع للاقتراح لما تحرّك الشريط أو تغيّر الأقسام. */
const removedSkus = new Set();
const extraSkus = new Map();
const clearBasketEdits = (all = true) => { extraSkus.clear(); if (all) removedSkus.clear(); };

// اقتراح باقة من الأقسام المفعّلة: بالدور قسم قسم، بحد أقصى عبوتين من كل منتج (من غير اللي العميل شاله)
function suggestBasket(target) {
  const on = needs.filter(need => !offNeeds.has(need.id));
  const order = [];
  for (let i = 0; i < Math.max(0, ...on.map(need => need.skus.length)); i++) for (const need of on) if (need.skus[i] && !removedSkus.has(need.skus[i])) order.push(need.skus[i]);
  const picks = new Map();
  let total = 0;
  for (let round = 0; round < 2; round++) {
    for (const sku of order) {
      const price = priceOf(sku);
      if (total + price <= target) {
        picks.set(sku, (picks.get(sku) ?? 0) + 1);
        total += price;
      }
    }
  }
  // لو الميزانية وصلت لمرحلة هدية (500 / 1,000 / 2,000) والباقة نقصت شوية، نكمّلها لحد الهدية
  const goal = [...gifts].reverse().find(g => target >= g.min)?.min;
  if (order.length && goal && total < goal) {
    const filler = [...order].sort((a, b) => priceOf(a) - priceOf(b)).find(sku => total + priceOf(sku) >= goal)
      ?? order.reduce((a, b) => priceOf(a) > priceOf(b) ? a : b);
    picks.set(filler, (picks.get(filler) ?? 0) + 1);
    total += priceOf(filler);
  }
  return {picks, total};
}

function setupNeeds() {
  const list = get("need-icons");
  if (!list) return;
  list.innerHTML = needs.map(need => `<li><button type="button" class="qs-need" data-need="${need.id}" aria-pressed="${!offNeeds.has(need.id)}"><span class="qs-need-ic"><img data-src="assets/cats/${need.id}.webp" alt="" width="120" height="120" decoding="async"><i class="qs-x" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></i></span><small>${need.label}</small></button></li>`).join("");
  /* الشريط بيتسحب: باللمس (سكرول عادي) وبالماوس (سحب). السحب ما يعتبرش دوسة. */
  let drag = null, moved = false;
  list.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    drag = {x: event.clientX, left: list.scrollLeft}; moved = false;
  });
  window.addEventListener("pointermove", event => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 5) { moved = true; list.classList.add("is-dragging"); }
    if (moved) list.scrollLeft = drag.left - dx;
  });
  window.addEventListener("pointerup", () => { if (!drag) return; drag = null; list.classList.remove("is-dragging"); });
  const syncEdges = () => {
    const max = list.scrollWidth - list.clientWidth;
    const pos = Math.abs(list.scrollLeft);
    list.parentElement.classList.toggle("can-start", pos > 4);
    list.parentElement.classList.toggle("can-end", max - pos > 4);
  };
  list.addEventListener("scroll", syncEdges, {passive: true});
  window.addEventListener("resize", syncEdges, {passive: true});
  requestAnimationFrame(syncEdges);
  /* كل قسم بيتفتح ويتقفل لوحده بأي ترتيب */
  list.addEventListener("click", event => {
    if (moved) { moved = false; event.preventDefault(); return; }
    const button = event.target.closest("[data-need]");
    if (!button) return;
    const id = button.dataset.need;
    const on = offNeeds.has(id);
    if (!on && offNeeds.size >= needs.length - 1) { toast("اترك قسمًا واحدًا على الأقل في الباقة"); button.classList.remove("nope"); void button.offsetWidth; button.classList.add("nope"); return; }
    on ? offNeeds.delete(id) : offNeeds.add(id);
    button.setAttribute("aria-pressed", String(on));
    try { sessionStorage.setItem(needsKey, JSON.stringify([...offNeeds])); } catch {}
    clearBasketEdits();
    renderBasket(Number(get("swap-range").value));
  });
}

let lastMood = null;
let lastBasketTotal = 0;
/* إجمالي المنتجات من غير العروض: هو اللي بيتحسب في الهدايا */
const cartSubtotal = () => window.bhGiftBase();
function syncGiftPicker() {
  const picker = get("gift-picker");
  const level = Math.max(lastBasketTotal, cartSubtotal());
  if (picker) { picker.hidden = false; renderGiftPicker(level); }
}
function updateFace(value) {
  const meter = get("swap-meter");
  meter.style.setProperty("--t", Math.min(value / GIFT_MIN, 1).toFixed(3));
  const mood = moodFor(value);
  if (mood.id === lastMood) return;
  const rising = lastMood !== null && moods.findIndex(m => m.id === mood.id) > moods.findIndex(m => m.id === lastMood);
  meter.dataset.mood = mood.id;
  get("mood-title").textContent = mood.title;
  get("mood-text").textContent = mood.text;
  const emblem = meter.querySelector(".qs-emblem");
  if (emblem && rising && !reduceMotion()) { emblem.classList.remove("hop"); void emblem.offsetWidth; emblem.classList.add("hop"); }
  if (mood.id === "won" && rising) celebrate(meter);
  lastMood = mood.id;
}

const trashIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
// الباقة المعروضة = الاقتراح + العبوات اللي العميل زوّدها بـ +
function basketPicks(value) {
  const {picks} = suggestBasket(value);
  for (const [sku, more] of extraSkus) if (!removedSkus.has(sku)) picks.set(sku, Math.max(1, (picks.get(sku) ?? 0) + more));
  const total = [...picks].reduce((sum, [sku, qty]) => sum + priceOf(sku) * qty, 0);
  return {picks, total};
}
// السطر اللي تحت الإجمالي: "فاضل لك N ج.م. على …" بالرقم كبير، أو احتفال لو كل الهدايا اتفتحت
function renderHint(total, bump) {
  const hint = get("basket-hint");
  const up = !total ? null : window.giftTiers?.next ? window.giftTiers.next(total) : nextGift(total);
  const remain = up ? Math.max(0, (up.min ?? 0) - total) : 0;
  hint.classList.toggle("qs-won", !!total && !up);
  hint.innerHTML = !total ? "" : up
    ? `يتبقى لك <b class="qs-left price">${money(remain)}</b> على <b class="qs-next">${up.short}</b>`
    : `<span class="qs-done">🎉 أحسنت! باقتك حصلت على كل الهدايا</span>`;
  if (bump && !reduceMotion()) {
    const pill = hint.querySelector(".qs-left, .qs-done");
    pill?.classList.add("qs-pop");
  }
}

function renderBasket(value, bump = false) {
  const {picks, total} = basketPicks(value);
  const lines = [...picks].map(([sku, qty]) => {
    const name = nameOf(sku);
    return `<li class="qs-item" data-sku="${sku}">
      ${photo(imageOf(sku), "qs-ph")}<b>${name}</b><em class="price">${money(priceOf(sku) * qty)}</em>
      <span class="qs-ctl"><button type="button" class="qs-less${qty === 1 ? " is-trash" : ""}" data-qs-less="${sku}" aria-label="${qty === 1 ? `حذف ${name} من الباقة` : `تقليل عبوة ${name}`}">${qty === 1 ? trashIcon : "−"}</button><span class="qs-n" title="الكمية">×${number.format(qty)}</span><button type="button" class="qs-plus" data-qs-add="${sku}" aria-label="زيادة عبوة ${name}">+</button></span>
    </li>`;
  }).join("");
  const restore = removedSkus.size ? `<li class="qs-restore"><button type="button" data-qs-restore>استعادة ما حذفته (${number.format(removedSkus.size)})</button></li>` : "";
  get("basket-lines").innerHTML = (lines || `<li class="empty">${offNeeds.size || removedSkus.size ? "زد الميزانية أو أعد تفعيل قسم لتتكوّن الباقة" : "حرّك السهم وشاهد الباقة تتكوّن أمامك"}</li>`) + restore;
  get("basket-total").textContent = money(total);
  renderHint(total, bump);
  get("basket-add").disabled = !picks.size;
  get("basket-add").dataset.picks = JSON.stringify([...picks]);
  lastBasketTotal = total;
  syncGiftPicker();
  lightNeeds(picks);
  burstIfNewTier(total);
}

/* الأقسام باهتة، وأي قسم ليه منتجات في الباقة بينوّر (طلب المالك) */
function lightNeeds(picks) {
  for (const button of document.querySelectorAll("#need-icons [data-need]")) {
    const need = needs.find(n => n.id === button.dataset.need);
    const lit = !!need && need.skus.some(sku => picks.has(sku));
    if (lit && !button.classList.contains("lit") && !reduceMotion()) { button.classList.remove("lit-pop"); void button.offsetWidth; button.classList.add("lit-pop"); }
    button.classList.toggle("lit", lit);
  }
}
/* انفجار هدايا "مبروك كسبت" لما الباقة توصل مرحلة هدية جديدة */
let burstTier;
function burstIfNewTier(total) {
  const tier = unlockedGifts(total).pop() ?? null;
  const rank = t => t ? gifts.indexOf(t) : -1;
  if (burstTier !== undefined && rank(tier) > rank(burstTier)) window.bhGiftBurst?.(tier);
  burstTier = tier;
}

// − (وسلة مهملات لو العدد 1) و + و "رجّع" جوه الباقة
function setupBasketEdits() {
  const list = get("basket-lines");
  list.addEventListener("click", event => {
    const less = event.target.closest("[data-qs-less]"), add = event.target.closest("[data-qs-add]"), back = event.target.closest("[data-qs-restore]");
    if (!less && !add && !back) return;
    const value = Number(get("swap-range").value);
    if (less) {
      const sku = less.dataset.qsLess;
      if ((basketPicks(value).picks.get(sku) ?? 0) > 1) extraSkus.set(sku, (extraSkus.get(sku) ?? 0) - 1);
      else { removedSkus.add(sku); extraSkus.delete(sku); toast("حُذف من الباقة: " + nameOf(sku)); }
    }
    if (add) {
      const sku = add.dataset.qsAdd;
      if ((basketPicks(value).picks.get(sku) ?? 0) >= 20) return;
      extraSkus.set(sku, (extraSkus.get(sku) ?? 0) + 1);
    }
    if (back) removedSkus.clear();
    renderBasket(value, true);
    /* الفوكس يفضل في مكان منطقي بعد إعادة الرسم */
    const again = add ? list.querySelector(`[data-qs-add="${add.dataset.qsAdd}"]`) : less && list.querySelector(`[data-qs-less="${less.dataset.qsLess}"]`);
    (again ?? list.querySelector("[data-qs-less], [data-qs-restore]") ?? get("basket-add")).focus({preventScroll: true});
    if (again && !reduceMotion()) again.closest(".qs-item")?.classList.add("qs-tick");
  });
}

/* ---------- نافذة "مبروك! اختار هديتك" + سطر الهدية في السلة ---------- */
const pickButtons = (tier, pick) => tier.options.filter(giftReady).map(id => {
  const item = giftOption(id);
  return `<button type="button" class="gift-option${item.ship ? " is-ship" : ""}" data-gift-pick="${id}" aria-pressed="${id === pick}"><span class="gift-card">${giftArt(id)}<b>${item.ship ? "أو " : ""}${item.title}</b>${item.ship ? "" : `<small>${sizeOf(item.sku)}</small>`}</span></button>`;
}).join("");
let afterGift = null;
function openGiftDialog(then = null) {
  const got = giftLine(cartSubtotal());
  if (!got) return;
  let dialog = get("gift-dialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "gift-dialog"; dialog.className = "gift-dialog";
    dialog.setAttribute("aria-labelledby", "gd-title");
    document.body.append(dialog);
    /* دوسة بره النافذة بتقفلها، و"اختر هديتك" بتفضل ظاهرة في السلة */
    dialog.addEventListener("click", event => {
      if (event.target === dialog || event.target.closest("[data-gd-close]")) { dialog.close(); return; }
      if (event.target.closest("[data-gd-skip]")) { const go = afterGift; afterGift = null; dialog.close(); go?.(); }
    });
    dialog.addEventListener("close", () => { afterGift = null; });
  }
  afterGift = then;
  dialog.innerHTML = `<div class="gd-box"><button type="button" class="gd-x" data-gd-close aria-label="إغلاق">×</button>
    <p class="gd-won">مبروك! 🎉</p><h2 id="gd-title">اختر <span class="em-a">هديتك</span></h2>
    <p class="gd-sub">${got.tier.freeShip ? "التوصيل علينا، ومعه هدية من هذه الهدايا:" : got.tier.id === "t1000" ? "هدية من هذه الهدايا، أو توصيل مجاني:" : "طلبك وصل 500 ج.م.، والهدية علينا:"}</p>
    <div class="gt-opts">${pickButtons(got.tier, got.pick?.id)}</div>
    ${then ? `<button type="button" class="gd-skip" data-gd-skip>المتابعة دون هدية</button>` : ""}</div>`;
  if (!dialog.open) dialog.showModal();
}
/* بتتنادى لما السلة توصل مرحلة جديدة: لو محتاج يختار نفتح النافذة، وإلا احتفال بس */
window.bhGiftPrompt = tier => {
  if (chosenOption(tier) && (tier.id !== "t1000" || loadGift("t1000"))) return false;
  setTimeout(() => openGiftDialog(), 350);
  return true;
};
/* هدايا العميل في السلة: سطر صغير تحت بار الهدايا، ودواير بنفس مقاس الترشيحات، والاختيار بيفضل متعلّم لحد الفاتورة */
const cartGifts = got => {
  if (!got) return "";
  const ids = got.tier.options.filter(giftReady), packs = ids.filter(id => !giftOption(id).ship).length;
  const ask = packs ? `اختر واحدة من ${packs === 3 ? "الثلاث" : number.format(packs)}` : "";
  return `<section class="cl-pick" aria-labelledby="cl-pick-t"><p id="cl-pick-t"><b>هديتك:</b> ${got.tier.freeShip ? `<span class="cl-truck">${truckSVG}</span> توصيل مجاني${ask ? " + " + ask : ""}` : ask + (ids.includes("ship") ? " أو توصيل مجاني" : "")}</p>
    <div class="cl-opts">${ids.map(id => {
      const item = giftOption(id);
      return `<button type="button" class="cu-card cl-opt" data-gift-pick="${id}" aria-pressed="${id === got.pick?.id}"><span class="cu-ring">${giftArt(id, "cu-photo")}</span><b>${item.title}</b></button>`;
    }).join("")}</div></section>`;
};
document.addEventListener("click", event => {
  const button = event.target.closest("[data-gift-pick]");
  if (button) {
    const got = giftLine(cartSubtotal());
    if (!got) return;
    saveGift(got.tier.id, button.dataset.giftPick);
    toast("اخترت هديتك: " + giftOption(button.dataset.giftPick).title);
    const go = afterGift; afterGift = null;
    get("gift-dialog")?.close();
    const inCart = !!button.closest("#cart-upsell");
    renderCart();
    if (inCart) document.querySelector(`#cart-upsell [data-gift-pick="${button.dataset.giftPick}"]`)?.focus({preventScroll: true});
    go?.();
    return;
  }
  /* تكملة الطلب من غير اختيار: بنسأله تاني قبل صفحة البيانات */
  const next = event.target.closest("#to-checkout");
  if (!next || next.dataset.ok) return;
  const got = giftLine(cartSubtotal());
  if (!got || got.pick || !got.tier.options.some(giftReady)) return;
  event.preventDefault(); event.stopImmediatePropagation();
  openGiftDialog(() => { next.dataset.ok = "1"; next.click(); delete next.dataset.ok; });
}, true);

let giftToast;
function renderGiftPicker(level = Math.max(lastBasketTotal, cartSubtotal())) {
  const box = get("gift-options");
  const current = unlockedGifts(level).pop();
  /* طلب المالك: هدية واحدة بس ظاهرة، مرحلة الطلب الحالية (أو أول مرحلة لو لسه ما وصلش 500) */
  const shown = current ?? gifts[0];
  box.innerHTML = [shown].map(tier => {
    const locked = level < tier.min, live = current && current.id === tier.id;
    const pick = chosenOption(tier);
    const opts = tier.options.filter(giftReady).map(id => {
      const item = giftOption(id);
      return `<label class="gift-option${locked ? " locked" : ""}${item.ship ? " is-ship" : ""}">
        <input type="radio" name="gift-${tier.id}" value="${id}" ${live && id === pick ? "checked" : ""} ${live ? "" : "disabled"}>
        <span class="gift-card">${giftArt(id)}<b>${item.ship ? "أو " : ""}${item.title}</b>${item.ship ? "" : `<small>${sizeOf(item.sku)}</small>`}</span>
      </label>`;
    }).join("");
    return `<div class="gift-tier${locked ? " locked" : ""}${live ? " live" : ""}" role="radiogroup" aria-label="هدية طلب ${number.format(tier.min)} ج.م.">
      <p class="gt-head">${live ? `<b class="gt-won">مبروك! 🎉</b> ` : ""}<span class="gt-min">${locked ? "🔒 " : "✓ "}من <bdi>${money(tier.min)}</bdi></span> <b>${tier.title}</b></p>
      ${tier.freeShip ? `<p class="gt-ship">${truckSVG}<b>توصيل مجاني</b> + اختر هدية:</p>` : ""}
      <div class="gt-opts">${opts}</div>
    </div>`;
  }).join("");
}
function setupGiftPicker() {
  get("gift-options").addEventListener("change", event => {
    if (!event.target.name.startsWith("gift-")) return;
    const tierId = event.target.name.slice(5);
    saveGift(tierId, event.target.value);
    clearTimeout(giftToast);
    giftToast = setTimeout(() => toast("اخترت هديتك: " + giftOption(event.target.value).title), 700);
    renderCart();
  });
}

function setupMeter() {
  const meter = get("swap-meter");
  if (!meter) return;
  meter.querySelector(".hanno-wrap").innerHTML = window.hannoSVG();
  setupNeeds();
  const range = get("swap-range");
  range.max = SLIDER_MAX;
  setupBasketEdits();
  let frame;
  const onInput = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const value = Number(range.value);
      range.style.setProperty("--p", (value / SLIDER_MAX).toFixed(4));
      get("swap-value").textContent = money(value);
      range.setAttribute("aria-valuetext", money(value) + "، " + moodFor(value).title);
      updateFace(value);
      renderBasket(value);
    });
  };
  /* تحريك الميزانية بيعيد بناء الاقتراح: العبوات الزيادة بترجع، واللي اتشال يفضل متشال */
  range.addEventListener("input", () => { clearBasketEdits(false); onInput(); });
  meter.querySelectorAll("[data-jump]").forEach(button => button.addEventListener("click", () => {
    clearBasketEdits(false);
    animateRange(range, Number(button.dataset.jump), onInput);
  }));
  get("basket-add").addEventListener("click", () => {
    const picks = JSON.parse(get("basket-add").dataset.picks || "[]");
    const keys = picks.flatMap(([sku, qty]) => Array(qty).fill(sku));
    if (!keys.length || !addCartSelection(keys)) return;
    toast("أُضيفت الباقة إلى السلة " + (giftLine(sumPicks(picks)) ? "ومعها هديتك 🎁" : ""));
    updateSwapCounter();
    /* من غير ما السلة تفتح: العميل يكمل تصفح والصور بتطير للسلة */
    const shots = [...get("swap-meter").querySelectorAll("img")].filter(img => img.getBoundingClientRect().width).slice(-3);
    if (!window.bhFlyToCart) bumpCart();
    else if (shots.length) shots.forEach((img, i) => setTimeout(() => window.bhFlyToCart(img), i * 130));
    else window.bhFlyToCart(get("basket-add"));
  });
  renderGiftPicker();
  onInput();
}
const sumPicks = picks => picks.reduce((sum, [sku, qty]) => sum + priceOf(sku) * qty, 0);

// حركة الشريط لقيمة معيّنة في حوالي نص ثانية
function animateRange(range, target, onStep) {
  const start = Number(range.value);
  if (reduceMotion()) { range.value = target; onStep(); return; }
  const begin = performance.now();
  const step = now => {
    const k = Math.min((now - begin) / 450, 1);
    const eased = 1 - Math.pow(1 - k, 3);
    range.value = Math.round(start + (target - start) * eased);
    onStep();
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- 3) احتفال + طيران للسلة ---------- */
function celebrate(host) {
  if (reduceMotion()) return;
  const layer = document.createElement("div");
  layer.className = "confetti";
  layer.setAttribute("aria-hidden", "true");
  const colors = ["var(--c-honey)", "var(--c-olive)", "var(--c-cream-deep)", "#fff"];
  for (let i = 0; i < 36; i++) {
    const bit = document.createElement("i");
    bit.style.setProperty("--x", (Math.random() * 2 - 1).toFixed(2));
    bit.style.setProperty("--r", Math.round(Math.random() * 720 - 360) + "deg");
    bit.style.setProperty("--d", (Math.random() * 0.25).toFixed(2) + "s");
    bit.style.background = colors[i % colors.length];
    layer.append(bit);
  }
  host.append(layer);
  setTimeout(() => layer.remove(), 1600);
}

function bumpCart() {
  const target = get("open-cart");
  target.classList.remove("bump");
  void target.offsetWidth;
  target.classList.add("bump");
}

/* ---------- 4) ظهور عند التمرير ---------- */
function setupReveal() {
  const items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window) || reduceMotion()) {
    items.forEach(item => item.classList.add("in"));
    return;
  }
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add("in");
    observer.unobserve(entry.target);
  }), {rootMargin: "0px 0px -8% 0px"});
  items.forEach(item => observer.observe(item));
}

// عدّاد يتحرك لقيمته لما يظهر
function setupCounters() {
  document.querySelectorAll("[data-count]").forEach(el => {
    const target = Number(el.dataset.count);
    const run = () => {
      if (reduceMotion()) { el.textContent = number.format(target); return; }
      const begin = performance.now();
      const step = now => {
        const k = Math.min((now - begin) / 1000, 1);
        el.textContent = number.format(Math.round(target * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { run(); observer.disconnect(); }
    });
    observer.observe(el);
  });
}

/* ---------- 5) بيع متقاطع: بدّل في صفحة المنتج + كمّلها في السلة ---------- */
// تستدعيها shop.js جوه صفحة المنتج
window.swapNoteFor = (productId, option) => {
  const list = swapsByProduct.get(productId);
  const optionSku = option && option[3] !== null ? "sku-" + option[3] : null;
  const swap = list ? (list.find(item => item.sku === optionSku) ?? list[0]) : null;
  const picks = window.complementsFor ? window.complementsFor(productId, option) : [];
  const cards = picks.map(sku => {
    const qty = cart[sku] ?? 0, {product, option: o} = variants.get(sku);
    const href = o[3] === null ? "#product=" + encodeURIComponent(product.id) : "#sku=" + o[3];
    return `<div class="cx-card${qty ? " in" : ""}" data-cx="${sku}">
      <button type="button" class="cx-btn cx-dec" data-cx-dec="${sku}" aria-label="حذف قطعة ${nameOf(sku)} من السلة" ${qty ? "" : "disabled"}>−</button>
      <button type="button" class="cx-btn cx-inc" data-cx-inc="${sku}" aria-label="أضف ${nameOf(sku)} إلى السلة">+</button>
      <span class="cx-qty" aria-live="polite" ${qty ? "" : "hidden"}>${number.format(qty)} في السلة</span>
      <a class="cx-body" data-product="${product.id}" href="${href}">${photo(imageOf(sku), "cx-ph")}<b>${nameOf(sku)}</b><small class="price">${money(priceOf(sku))}</small></a>
    </div>`;
  }).join("");
  return `${swap ? `<div class="swap-note"><span class="swap-icon" aria-hidden="true">${swap.icon}</span><p><b>بديل عن:</b> استخدمه بدلًا من ${swap.from}. ${swap.why}</p></div>` : ""}
    ${cards ? `<div class="cx-block"><h3 class="cx-title">أكمل اختياراتك</h3><div class="cx-row">${cards}</div>
      <button type="button" class="cx-all" data-cx-all="${picks.join(",")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>أضف الـ${number.format(picks.length)} إلى السلة · <span class="price">${money(picks.reduce((sum, sku) => sum + priceOf(sku), 0))}</span></button></div>` : ""}`;
};
function refreshCx(root = document) {
  root.querySelectorAll(".cx-card").forEach(card => {
    const sku = card.dataset.cx, qty = cart[sku] ?? 0;
    card.classList.toggle("in", !!qty);
    card.querySelector(".cx-dec").disabled = !qty;
    const badge = card.querySelector(".cx-qty");
    badge.hidden = !qty;
    badge.textContent = number.format(qty) + " في السلة";
  });
}
document.addEventListener("click", event => {
  const inc = event.target.closest("[data-cx-inc]"), dec = event.target.closest("[data-cx-dec]"), all = event.target.closest("[data-cx-all]");
  if (!inc && !dec && !all) return;
  if (inc) { if (addCartSelection([inc.dataset.cxInc])) { toast("أُضيف: " + nameOf(inc.dataset.cxInc)); window.bhFlyToCart ? window.bhFlyToCart(inc.closest(".cx-card")?.querySelector(".cx-ph") ?? inc) : bumpCart(); } }
  if (dec) { changeQuantity(dec.dataset.cxDec, -1); toast("حُذفت قطعة: " + nameOf(dec.dataset.cxDec)); }
  if (all) {
    const keys = all.dataset.cxAll.split(",");
    if (addCartSelection(keys)) { toast("أُضيفت المنتجات الـ" + number.format(keys.length) + " إلى السلة"); window.bhFlyToCart ? window.bhFlyToCart(all) : bumpCart(); }
  }
  refreshCx();
  const card = (inc || dec)?.closest(".cx-card");
  if (card && !reduceMotion()) { card.classList.remove("tick"); void card.offsetWidth; card.classList.add("tick"); }
});

/* ترشيحات السلة: المكمّلات الأول، وبعدها منتج من كل قسم رئيسي بأسعار مختلفة، وبعدين لفّة تانية وتالتة للمزيد */
const IDEAS_STEP = 15;
let ideasShown = IDEAS_STEP;
function cartIdeas(lines) {
  const taken = new Set(lines.map(line => variants.get(line.key)?.product.id));
  const out = [];
  const push = (key, why = "") => {
    const id = variants.get(key)?.product.id;
    if (!id || taken.has(id)) return false;
    taken.add(id);
    out.push({key, why});
    return true;
  };
  (window.complementPicks?.(lines.map(line => line.key)) ?? []).forEach(pick => push(pick.key, pick.why));
  const groups = shopCategories.map(([category]) => shopProducts
    .filter(product => product.category === category && !product.hidden)
    .flatMap(product => {
      const option = product.options.find(item => !item.hidden && item[1] > 0);
      /* من غير صورة مايظهرش في الدواير */
      return option && imageOf(skuFor(product, option)) ? [skuFor(product, option)] : [];
    }).sort((a, b) => priceOf(a) - priceOf(b)));
  /* كل قسم بيبدأ من سعر مختلف (رخيص، متوسط، أعلى) عشان الأسعار تبقى متنوعة */
  groups.forEach((group, i) => { const start = Math.floor(group.length * (i % 3) / 3); groups[i] = group.slice(start).concat(group.slice(0, start)); });
  for (let round = 0; groups.some(group => group.length > round); round++) groups.forEach(group => group[round] && push(group[round]));
  return out;
}
document.addEventListener("click", event => {
  if (!event.target.closest("[data-cu-more]")) return;
  const first = ideasShown;
  ideasShown += IDEAS_STEP;
  renderCart();
  document.querySelectorAll("#cart-upsell [data-pair-add]")[first]?.focus({preventScroll: true});
});

// السلة: الهدايا بالصور (بتنوّر لما تتفتح) + "أكمل اختياراتك" حسب اللي في السلة
window.cartUpsell = (lines, subtotal) => {
  queueMicrotask(syncGiftPicker);
  window.giftBarUpdate?.(subtotal);
  if (!lines.length) { ideasShown = IDEAS_STEP; return ""; }
  const upcoming = nextGift(subtotal);
  const remaining = upcoming ? upcoming.min - subtotal : 0;
  const got = giftLine(subtotal);
  const pct = Math.min(subtotal / GIFT_MIN, 1);
  const giftBlock = `<div class="cg">
    <p class="cg-line">${upcoming ? `يتبقى لك <b class="cg-left">${money(remaining)}</b> على <b>${upcoming.short}</b>` : `كسبت كل الهدايا 🎉`}</p>
    <div class="cg-row" style="--p:${pct.toFixed(3)}"><i class="cg-track" aria-hidden="true"></i>${gifts.map(gift => `
      <span class="cg-gift${subtotal >= gift.min ? " on" : ""}${got && got.id === gift.id ? " chosen" : ""}">${giftArt(gift.art, "cg-photo")}<small>${number.format(gift.min)}</small></span>`).join("")}</div>
  </div>`;
  const ideas = cartIdeas(lines);
  const shown = ideas.slice(0, ideasShown);
  const list = shown.length ? `<div class="cu"><h3>أكمل اختياراتك</h3><div class="cu-row">${shown.map(({key: sku, why}) => `
    <button type="button" class="cu-card" data-pair-add="${sku}" aria-label="أضف ${nameOf(sku)} إلى السلة${why ? "، " + why : ""}، ${money(priceOf(sku))}"><span class="cu-ring">${photo(imageOf(sku), "cu-photo")}<i aria-hidden="true">+</i></span><b>${nameOf(sku)}</b><small class="price">${money(priceOf(sku))}</small></button>`).join("")}${ideas.length > shown.length ? `
    <button type="button" class="cu-card cu-more" data-cu-more><span class="cu-ring" aria-hidden="true">+${number.format(ideas.length - shown.length)}</span><b>المزيد</b></button>` : ""}</div></div>` : "";
  return giftBlock + cartGifts(got) + list;
};

document.addEventListener("click", event => {
  const chip = event.target.closest("[data-pair-add]");
  if (chip) {
    if (addCartSelection([chip.dataset.pairAdd])) {
      chip.classList.add("added");
      const inCart = chip.closest("#cart-upsell");
      if (inCart) requestAnimationFrame(() => (inCart.querySelector(".cu-card") ?? get("cart-lines").querySelector("button"))?.focus?.());
      toast("أُضيف: " + nameOf(chip.dataset.pairAdd));
      bumpCart();
      updateSwapCounter();
    }
    return;
  }
  const goto = event.target.closest("[data-goto-gift]");
  if (goto) {
    event.preventDefault();
    if (giftLine(cartSubtotal())) { openGiftDialog(); return; }
    goto.closest("dialog")?.close();
    syncGiftPicker();
    if (window.bhView && window.bhView() !== "shop") { location.hash = "#gift-picker"; return; }
    const picker = get("gift-picker");
    picker.scrollIntoView({behavior: reduceMotion() ? "auto" : "smooth", block: "center"});
    setTimeout(() => (picker.querySelector("input:checked") ?? picker.querySelector("input"))?.focus({preventScroll: true}), 500);
  }
});

function hideFloatOverMeter() {
  const float = document.querySelector(".wa-float");
  const meter = get("swap-meter");
  if (!float || !meter || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(([entry]) => float.classList.toggle("float-hidden", entry.isIntersecting), {threshold: .15}).observe(meter);
}

renderSwaps();
setupGiftPicker();
setupMeter();
hideFloatOverMeter();
updateSwapCounter();
setupReveal();
setupCounters();
renderCart();
// لو الصفحة اتفتحت على منتج، نعيد رسمه عشان يظهر جزء "بدّل بدل ما"
if (get("product-dialog")?.open) syncProductFromUrl();
