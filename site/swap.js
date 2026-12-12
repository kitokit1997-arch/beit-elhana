// بدّل واكسب: بطاقات الاستبدال + شريط الباقة بالوش المتغيّر + هدية عند 2000 ج
// يعتمد على متغيرات shop.js العامة: variants, cart, addCartSelection, money, number, get, photo, toast, openCart

const GIFT_MIN = 2000;
const SLIDER_MAX = 3000;
const giftKey = "bayt-elhana-gift-v1";

// المنتجات العشرة: sku = مفتاح العبوة في الكتالوج
const swaps = [
  {sku: "sku-3", short: "المارجرين",  from: "المارجرين والسمنة النباتية", icon: "🧈", why: "رشّة على الفطار والسلطة بطعم أغنى، ومكوّن واحد بس.", pair: ["sku-23", "sku-65"]},
  {sku: "sku-4", short: "الزيت المكرر",  from: "زيت عباد الشمس والذرة المكرر", icon: "🌻", why: "للطبخة اليومية: زيت زيتون بدل الزيوت المكررة.", pair: ["sku-66", "sku-23"]},
  {sku: "sku-20", short: "النوتيلا", from: "النوتيلا وسبريدات الشوكولاتة", icon: "🍫", why: "نفس متعة الشوكولاتة على العيش، باختيار أبسط.", pair: ["sku-65", "sku-39"]},
  {sku: "sku-31", short: "المربى", from: "المربى والسكر على الفطار", icon: "🍓", why: "حلاوة طبيعية للفطار والزبادي والشوفان.", pair: ["sku-65", "sku-48"]},
  {sku: "sku-39", short: "الشوكولاتة", from: "الشوكولاتة والبارات", icon: "🍬", why: "سناك حلو تشيله في شنطتك أو اللانش بوكس.", pair: ["sku-48", "sku-23"]},
  {sku: "sku-48", short: "الشيبسي", from: "الشيبسي والمقرمشات", icon: "🥔", why: "مقرمش ومشبّع، للفرجة والمذاكرة والضيوف.", pair: ["sku-39", "sku-31"]},
  {sku: "sku-65", short: "الكورن فليكس", from: "الكورن فليكس السكري", icon: "🥣", why: "فطار دافي في 5 دقايق، تحليه بالعسل أو التمر.", pair: ["sku-31", "sku-39"]},
  {sku: "sku-66", short: "البقسماط", from: "البقسماط الجاهز", icon: "🍞", why: "لتغطية الفراخ والكفتة وللعجين في البيت.", pair: ["sku-4", "sku-65"]},
  {sku: "sku-23", short: "المايونيز", from: "المايونيز والصوصات الجاهزة", icon: "🥫", why: "صوص طحينة في دقيقة: طحينة ولمون وميّة.", pair: ["sku-3", "sku-66"]},
  {sku: "sku-76", short: "السكر الأبيض", from: "السكر الأبيض", icon: "🧂", why: "حلّي الشاي والقهوة والحلويات من غير سكر أبيض.", pair: ["sku-65", "sku-20"]},
].filter(swap => variants.has(swap.sku));
const swapBySku = new Map(swaps.map(swap => [swap.sku, swap]));
const swapsByProduct = new Map();
for (const swap of swaps) {
  const id = variants.get(swap.sku).product.id;
  swapsByProduct.set(id, [...(swapsByProduct.get(id) ?? []), swap]);
}

// الهدايا: عبوات موجودة في الكتالوج، والعدد بيتكتب في رسالة الطلب
const gifts = [
  {id: "tea",   min: 500,  sku: "sku-68", qty: 1, title: "شاي الأنوثة",       note: "علبة شاي أعشاب هدية"},
  {id: "honey", min: 1000, sku: "sku-29", qty: 1, title: "عسل صغير",          note: "عسل البردقوش 300 جم"},
  {id: "olive", min: 2000, sku: "sku-2",  qty: 1, title: "زيت زيتون صغير",    note: "زجاجة 250 مل"},
].filter(gift => variants.has(gift.sku));
const FIRST_GIFT = Math.min(...gifts.map(gift => gift.min));
const unlockedGifts = subtotal => gifts.filter(gift => subtotal >= gift.min);
const nextGift = subtotal => gifts.find(gift => subtotal < gift.min) ?? null;
window.giftTiers = {gifts, unlocked: unlockedGifts, next: nextGift};

// مراحل الوش: الحد الأدنى لكل مرحلة
const moods = [
  {min: 0,        id: "start", gift: null,    title: "يلا نبدأ! 👋",            text: "حرّك السهم: كل ما باقتك تكبر، بتكسب هدية أكبر."},
  {min: 500,      id: "tea",   gift: "tea",   title: "كسبت علبة شاي الأنوثة! 🎁", text: "كمّل لحد 1,000 ج.م. وتفتح هدية العسل."},
  {min: 1000,     id: "honey", gift: "honey", title: "الله! كسبت عسل كمان 🍯",    text: "فاضل لحد 2,000 ج.م. وتكسب زيت زيتون."},
  {min: GIFT_MIN, id: "won",   gift: "olive", title: "إنت كسبت معانا! 🎉",       text: "زيت الزيتون اتفتح لك. اختار هديتك من تحت."},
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

function loadGift() {
  try { return localStorage.getItem(giftKey); } catch { return null; }
}
function saveGift(id) {
  try { id ? localStorage.setItem(giftKey, id) : localStorage.removeItem(giftKey); } catch {}
}
function giftLine(subtotal) {
  const open = unlockedGifts(subtotal);
  if (!open.length) return null;
  return open.find(item => item.id === loadGift()) ?? open[open.length - 1];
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
    <a class="pl-photo" data-product="${product.id}" href="#sku=${option[3] ?? ""}" aria-label="تفاصيل ${product.name}">${photo(imageOf(sku), "pl-img")}</a>
    <div class="pl-copy"><h3>${product.name}</h3><small>${sizeOf(sku)}</small><strong class="price">${money(priceOf(sku))}</strong></div>
    <button type="button" class="pl-add" data-swap-add="${sku}"><span>ضيفه للسلة</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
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
    button.querySelector("span").textContent = "اتضاف ✓";
    setTimeout(() => { button.classList.remove("done"); button.querySelector("span").textContent = "ضيفه للسلة"; }, 1600);
    window.bhFlyToCart ? window.bhFlyToCart(card.querySelector(".pl-img")) : flyToCart(card.querySelector(".pl-img"));
    toast("اتضاف للسلة: " + nameOf(sku));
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
/* أقسام البيت: كل قسم ليه منتجات الباقة بتاعته. دوسة على القسم بتشيله من الباقة (✕) ودوسة تانية بترجّعه. */
const needs = [
  {id: "breakfast", label: "فطار", tone: "#E0A85C", skus: ["sku-65", "sku-31", "sku-20"], svg: '<path d="M6 13h20a10 9 0 0 1-20 0z" fill="currentColor"/><path d="M11 10c0-2 2-2 2-4M16 10c0-2 2-2 2-4M21 10c0-2 2-2 2-4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>'},
  {id: "snacks", label: "سناكس", tone: "#B9772E", skus: ["sku-48", "sku-49"], svg: '<path d="M16 5c6 0 9 5 9 11s-4 11-9 11-9-5-9-11 3-11 9-11z" fill="currentColor"/><path d="M16 8c-2 4-2 12 0 16" stroke="#fff" stroke-opacity=".55" stroke-width="1.6" fill="none" stroke-linecap="round"/>'},
  {id: "cooking", label: "طبخ", tone: "#3E7D5A", skus: ["sku-4", "sku-23", "sku-3", "sku-66"], svg: '<path d="M5 13h22v3a8 8 0 0 1-8 8h-6a8 8 0 0 1-8-8z" fill="currentColor"/><path d="M3 13h26M12 9c0-2 2-2 2-4M18 9c0-2 2-2 2-4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>'},
  {id: "sweets", label: "حلويات", tone: "#C9822F", skus: ["sku-39", "sku-76"], svg: '<path d="M8 16h16l-2 10H10z" fill="currentColor"/><path d="M7 16c0-6 4-9 9-9s9 3 9 9z" fill="currentColor" opacity=".7"/><circle cx="16" cy="6" r="2.2" fill="currentColor"/>'},
  {id: "drinks", label: "مشروبات", tone: "#2E8B7E", skus: ["sku-79", "sku-71"], svg: '<path d="M6 11h16v7a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z" fill="currentColor"/><path d="M22 13h2a3 3 0 0 1 0 6h-2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 8c0-2 2-2 2-4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>'},
  {id: "spices", label: "توابل", tone: "#7A8F3A", skus: ["sku-80", "sku-82", "sku-83"], svg: '<path d="M16 27V13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M16 17c-6 0-8-4-8-9 5 0 8 3 8 9zM16 14c0-6 3-9 8-9 0 5-2 9-8 9z" fill="currentColor"/>'},
].map(need => ({...need, skus: need.skus.filter(sku => variants.has(sku))})).filter(need => need.skus.length);
const offNeeds = new Set();
const needsKey = "bh-quick-off";
try { (JSON.parse(sessionStorage.getItem(needsKey) || "[]")).forEach(id => offNeeds.add(id)); } catch {}

// اقتراح باقة من الأقسام المفعّلة: بالدور قسم قسم، بحد أقصى عبوتين من كل منتج
function suggestBasket(target) {
  const on = needs.filter(need => !offNeeds.has(need.id));
  const order = [];
  for (let i = 0; i < Math.max(0, ...on.map(need => need.skus.length)); i++) for (const need of on) if (need.skus[i]) order.push(need.skus[i]);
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
  // لو العميل وصل 2000 بالسهم، نكمّل الباقة لحد ما توصل للهدية
  if (order.length && target >= GIFT_MIN && total < GIFT_MIN) {
    const filler = [...order].sort((a, b) => priceOf(a) - priceOf(b)).find(sku => total + priceOf(sku) >= GIFT_MIN)
      ?? order.reduce((a, b) => priceOf(a) > priceOf(b) ? a : b);
    picks.set(filler, (picks.get(filler) ?? 0) + 1);
    total += priceOf(filler);
  }
  return {picks, total};
}

function setupNeeds() {
  const list = get("need-icons");
  if (!list) return;
  list.innerHTML = needs.map(need => `<li><button type="button" class="qs-need" data-need="${need.id}" aria-pressed="${!offNeeds.has(need.id)}" style="--tone:${need.tone}"><span class="qs-need-ic"><svg viewBox="0 0 32 32" aria-hidden="true">${need.svg}</svg><i class="qs-x" aria-hidden="true">✕</i></span><small>${need.label}</small></button></li>`).join("");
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
    if (!on && offNeeds.size >= needs.length - 1) { toast("خلّي قسم واحد على الأقل في الباقة"); button.classList.remove("nope"); void button.offsetWidth; button.classList.add("nope"); return; }
    on ? offNeeds.delete(id) : offNeeds.add(id);
    button.setAttribute("aria-pressed", String(on));
    try { sessionStorage.setItem(needsKey, JSON.stringify([...offNeeds])); } catch {}
    renderBasket(Number(get("swap-range").value));
  });
}

let lastMood = null;
let lastBasketTotal = 0;
const cartSubtotal = () => currentLines().reduce((sum, line) => sum + line.price * line.quantity, 0);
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

function renderBasket(value) {
  const {picks, total} = suggestBasket(value);
  const lines = [...picks].map(([sku, qty]) => `<li class="qs-item">${photo(imageOf(sku), "qs-ph")}${qty > 1 ? `<span class="qs-qty">×${number.format(qty)}</span>` : ""}<b>${nameOf(sku)}</b><em class="price">${money(priceOf(sku) * qty)}</em></li>`).join("");
  get("basket-lines").innerHTML = lines || `<li class="empty">${offNeeds.size ? "زوّد الميزانية أو رجّع قسم عشان الباقة تتكوّن" : "حرّك السهم وشوف الباقة بتتكوّن قدامك"}</li>`;
  get("basket-total").textContent = money(total);
  const up = nextGift(total), got = unlockedGifts(total);
  get("basket-hint").innerHTML = !total ? "" : up
    ? `${got.length ? `معاها <b>${got[got.length - 1].title}</b> هدية · ` : ""}باقي <b>${money(up.min - total)}</b> على <b>${up.title}</b>`
    : "الباقة دي بتكسّبك <b>زيت زيتون هدية</b> 🎁";
  get("basket-add").disabled = !picks.size;
  get("basket-add").dataset.picks = JSON.stringify([...picks]);
  lastBasketTotal = total;
  syncGiftPicker();
}

let giftToast;
function renderGiftPicker(level = Math.max(lastBasketTotal, cartSubtotal())) {
  const saved = loadGift();
  const chosen = saved && unlockedGifts(level).some(g => g.id === saved) ? saved : null;
  const box = get("gift-options");
  box.innerHTML = gifts.map(gift => {
    const locked = level < gift.min;
    return `<label class="gift-option${locked ? " locked" : ""}">
      <input type="radio" name="gift" value="${gift.id}" ${gift.id === chosen ? "checked" : ""} ${locked ? "disabled" : ""}>
      <span class="gift-card">${photo(imageOf(gift.sku), "gift-photo")}<b>${gift.title}</b><small>${locked ? "🔒 من " + money(gift.min) : "قيمتها " + money(priceOf(gift.sku) * gift.qty)}</small></span>
    </label>`;
  }).join("");
}
function setupGiftPicker() {
  get("gift-options").addEventListener("change", event => {
    if (event.target.name !== "gift") return;
    saveGift(event.target.value);
    clearTimeout(giftToast);
    giftToast = setTimeout(() => toast("اخترت هديتك: " + gifts.find(gift => gift.id === loadGift()).title), 700);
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
  const ticks = get("swap-ticks");
  ticks.innerHTML = moods.map(mood => `<span style="--at:${(mood.min / SLIDER_MAX).toFixed(3)}">${number.format(mood.min)}</span>`).join("");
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
  range.addEventListener("input", onInput);
  meter.querySelectorAll("[data-jump]").forEach(button => button.addEventListener("click", () => {
    animateRange(range, Number(button.dataset.jump), onInput);
  }));
  get("basket-add").addEventListener("click", () => {
    const picks = JSON.parse(get("basket-add").dataset.picks || "[]");
    const keys = picks.flatMap(([sku, qty]) => Array(qty).fill(sku));
    if (!keys.length || !addCartSelection(keys)) return;
    toast("الباقة اتضافت للسلة " + (giftLine(sumPicks(picks)) ? "ومعاها هديتك 🎁" : ""));
    updateSwapCounter();
    openCart();
  });
  renderGiftPicker();
  onInput();
}
const sumPicks = picks => picks.reduce((sum, [sku, qty]) => sum + priceOf(sku) * qty, 0);

// حركة الشريط لقيمة معيّنة في حوالي ثانية
function animateRange(range, target, onStep) {
  const start = Number(range.value);
  if (reduceMotion()) { range.value = target; onStep(); return; }
  const begin = performance.now();
  const step = now => {
    const k = Math.min((now - begin) / 900, 1);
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

function flyToCart(source) {
  const target = get("open-cart");
  if (!source || !target || reduceMotion()) return bumpCart();
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const ghost = source.cloneNode(true);
  ghost.className = "fly-ghost";
  Object.assign(ghost.style, {left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px"});
  document.body.append(ghost);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  ghost.animate([
    {transform: "translate(0,0) scale(1)", opacity: 1},
    {transform: `translate(${dx}px,${dy}px) scale(.12)`, opacity: .4},
  ], {duration: 800, easing: "cubic-bezier(.5,0,.2,1)"}).finished.then(() => { ghost.remove(); bumpCart(); });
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
  const picks = window.complementsFor ? window.complementsFor(productId, option, swap ? swap.pair : []) : [];
  const cards = picks.map(sku => {
    const qty = cart[sku] ?? 0, {product, option: o} = variants.get(sku);
    const href = o[3] === null ? "#product=" + encodeURIComponent(product.id) : "#sku=" + o[3];
    return `<div class="cx-card${qty ? " in" : ""}" data-cx="${sku}">
      <button type="button" class="cx-btn cx-dec" data-cx-dec="${sku}" aria-label="شيل واحد ${nameOf(sku)} من السلة" ${qty ? "" : "disabled"}>−</button>
      <button type="button" class="cx-btn cx-inc" data-cx-inc="${sku}" aria-label="أضف ${nameOf(sku)} للسلة">+</button>
      <span class="cx-qty" aria-live="polite" ${qty ? "" : "hidden"}>${number.format(qty)} في السلة</span>
      <a class="cx-body" data-product="${product.id}" href="${href}">${photo(imageOf(sku), "cx-ph")}<b>${nameOf(sku)}</b><small class="price">${money(priceOf(sku))}</small></a>
    </div>`;
  }).join("");
  return `${swap ? `<div class="swap-note"><span class="swap-icon" aria-hidden="true">${swap.icon}</span><p><b>بدّل بدل ما:</b> استخدمه بدل ${swap.from}. ${swap.why}</p></div>` : ""}
    ${cards ? `<div class="cx-block"><h3 class="cx-title">منتجات مكملة</h3><div class="cx-row">${cards}</div>
      <button type="button" class="cx-all" data-cx-all="${picks.join(",")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>أضف الـ${number.format(picks.length)} للسلة · <span class="price">${money(picks.reduce((sum, sku) => sum + priceOf(sku), 0))}</span></button></div>` : ""}`;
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
  if (inc) { if (addCartSelection([inc.dataset.cxInc])) { toast("اتضاف: " + nameOf(inc.dataset.cxInc)); window.bhFlyToCart ? window.bhFlyToCart(inc.closest(".cx-card")?.querySelector(".cx-ph") ?? inc) : bumpCart(); } }
  if (dec) { changeQuantity(dec.dataset.cxDec, -1); toast("اتشال واحد: " + nameOf(dec.dataset.cxDec)); }
  if (all) {
    const keys = all.dataset.cxAll.split(",");
    if (addCartSelection(keys)) { toast("اتضافوا الـ" + number.format(keys.length) + " للسلة"); window.bhFlyToCart ? window.bhFlyToCart(all) : bumpCart(); }
  }
  refreshCx();
  const card = (inc || dec)?.closest(".cx-card");
  if (card && !reduceMotion()) { card.classList.remove("tick"); void card.offsetWidth; card.classList.add("tick"); }
});

// السلة: الهدايا بالصور (بتنوّر لما تتفتح) + "منتجات ممكن تعجبك" من غير تكرار ومن غير حاجة موجودة في السلة
const upsellPool = () => {
  const extra = typeof products === "undefined" ? [] : products.filter(p => !p.components && p.options.some(o => o[3] !== null))
    .map(p => skuFor(p, p.options.find(o => o[3] !== null)));
  return uniqueBy([...swaps.map(swap => swap.sku), ...extra].filter(sku => variants.has(sku)), productOf);
};
window.cartUpsell = (lines, subtotal) => {
  queueMicrotask(syncGiftPicker);
  window.giftBarUpdate?.(subtotal);
  if (!lines.length) return "";
  const inCartProducts = new Set(lines.map(line => productOf(line.key)));
  const upcoming = nextGift(subtotal);
  const remaining = upcoming ? upcoming.min - subtotal : 0;
  const got = giftLine(subtotal);
  const pct = Math.min(subtotal / GIFT_MIN, 1);
  const giftBlock = `<div class="cg">
    <p class="cg-line">${upcoming ? `باقي <b class="price">${money(remaining)}</b> على <b>${upcoming.title}</b>` : `كسبت كل الهدايا 🎉`}</p>
    <div class="cg-row" style="--p:${pct.toFixed(3)}"><i class="cg-track" aria-hidden="true"></i>${gifts.map(gift => `
      <span class="cg-gift${subtotal >= gift.min ? " on" : ""}${got && got.id === gift.id ? " chosen" : ""}">${photo(imageOf(gift.sku), "cg-photo")}<small>${number.format(gift.min)}</small></span>`).join("")}</div>
    ${got ? `<p class="cg-chosen">هديتك: <b>${got.title}</b> <a href="#gift-picker" data-goto-gift>غيّرها</a></p>` : ""}
  </div>`;
  const ideas = upsellPool().filter(sku => !inCartProducts.has(productOf(sku)))
    .sort((a, b) => Math.abs(priceOf(a) - Math.max(remaining, 250)) - Math.abs(priceOf(b) - Math.max(remaining, 250)))
    .slice(0, 6);
  const list = ideas.length ? `<div class="cu"><h3>منتجات ممكن تعجبك</h3><div class="cu-row">${ideas.map(sku => `
    <button type="button" class="cu-card" data-pair-add="${sku}" aria-label="أضف ${nameOf(sku)} للسلة">${photo(imageOf(sku), "cu-photo")}<b>${nameOf(sku)}</b><small class="price">${money(priceOf(sku))}</small><i aria-hidden="true">+</i></button>`).join("")}</div></div>` : "";
  return giftBlock + list;
};

document.addEventListener("click", event => {
  const chip = event.target.closest("[data-pair-add]");
  if (chip) {
    if (addCartSelection([chip.dataset.pairAdd])) {
      chip.classList.add("added");
      const inCart = chip.closest("#cart-upsell");
      if (inCart) requestAnimationFrame(() => (inCart.querySelector(".cu-card") ?? get("cart-lines").querySelector("button"))?.focus?.());
      toast("اتضاف: " + nameOf(chip.dataset.pairAdd));
      bumpCart();
      updateSwapCounter();
    }
    return;
  }
  const goto = event.target.closest("[data-goto-gift]");
  if (goto) {
    event.preventDefault();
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
