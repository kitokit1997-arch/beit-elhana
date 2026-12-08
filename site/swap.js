// بدّل واكسب: بطاقات الاستبدال + شريط الباقة بالوش المتغيّر + هدية عند ٢٠٠٠ ج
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
  {sku: "sku-65", short: "الكورن فليكس", from: "الكورن فليكس السكري", icon: "🥣", why: "فطار دافي في ٥ دقايق، تحليه بالعسل أو التمر.", pair: ["sku-31", "sku-39"]},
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
  {id: "honey", min: 1000, sku: "sku-29", qty: 1, title: "عسل صغير",          note: "عسل البردقوش ٣٠٠ جم"},
  {id: "olive", min: 2000, sku: "sku-2",  qty: 1, title: "زيت زيتون صغير",    note: "زجاجة ٢٥٠ مل"},
].filter(gift => variants.has(gift.sku));
const FIRST_GIFT = Math.min(...gifts.map(gift => gift.min));
const unlockedGifts = subtotal => gifts.filter(gift => subtotal >= gift.min);
const nextGift = subtotal => gifts.find(gift => subtotal < gift.min) ?? null;
window.giftTiers = {gifts, unlocked: unlockedGifts, next: nextGift};

// مراحل الوش: الحد الأدنى لكل مرحلة
const moods = [
  {min: 0,        id: "start", gift: null,    title: "يلا نبدأ! 👋",            text: "حرّك السهم: كل ما باقتك تكبر، بتكسب هدية أكبر."},
  {min: 500,      id: "tea",   gift: "tea",   title: "كسبت علبة شاي الأنوثة! 🎁", text: "كمّل لحد ١٠٠٠ ج.م. وتفتح هدية العسل."},
  {min: 1000,     id: "honey", gift: "honey", title: "الله! كسبت عسل كمان 🍯",    text: "فاضل لحد ٢٠٠٠ ج.م. وتكسب زيت زيتون."},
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

/* ---------- ١) بطاقات بدّل بدل ما ---------- */
function swapCard(swap, index) {
  const sku = swap.sku;
  const {product} = variants.get(sku);
  return `<article class="swap-card reveal" style="--i:${index}" data-swap="${sku}">
    <div class="swap-from"><span class="swap-icon" aria-hidden="true">${swap.icon}</span><span><small>بدل</small><s>${swap.from}</s></span></div>
    <div class="swap-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 12H5m6-6-6 6 6 6"/></svg></div>
    <a class="swap-to" data-product="${product.id}" href="#sku=${variants.get(sku).option[3] ?? ""}">
      ${photo(imageOf(sku), "swap-photo")}
      <span class="swap-name"><strong>${product.name}</strong><em>${sizeOf(sku)}</em></span>
    </a>
    <p class="swap-why">${swap.why}</p>
    <div class="swap-foot"><strong>${money(priceOf(sku))}</strong><button type="button" class="swap-add" data-swap-add="${sku}">بدّل دلوقتي <span aria-hidden="true">↺</span></button></div>
  </article>`;
}

function renderSwaps() {
  const grid = get("swap-grid");
  if (!grid) return;
  grid.innerHTML = swaps.map(swapCard).join("");
  grid.addEventListener("click", event => {
    const button = event.target.closest("[data-swap-add]");
    if (!button) return;
    const sku = button.dataset.swapAdd;
    if (!addCartSelection([sku])) return;
    const card = button.closest(".swap-card");
    card.classList.remove("swapped");
    void card.offsetWidth;
    card.classList.add("swapped");
    button.innerHTML = "اتبدّل ✓";
    setTimeout(() => { button.innerHTML = 'بدّل دلوقتي <span aria-hidden="true">↺</span>'; }, 1800);
    flyToCart(card.querySelector(".swap-photo"));
    toast("تمام! بدّلت " + swapBySku.get(sku).from + " بـ " + nameOf(sku));
    updateSwapCounter();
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

/* ---------- ٢) شريط الباقة والوش ---------- */
// اقتراح باقة قريبة من القيمة من منتجات البدايل، بحد أقصى عبوتين من كل صنف
function suggestBasket(target) {
  const picks = new Map();
  let total = 0;
  for (let round = 0; round < 2; round++) {
    for (const swap of swaps) {
      const price = priceOf(swap.sku);
      if (total + price <= target) {
        picks.set(swap.sku, (picks.get(swap.sku) ?? 0) + 1);
        total += price;
      }
    }
  }
  // لو العميل وصل ٢٠٠٠ بالسهم، نكمّل الباقة لحد ما توصل للهدية
  if (target >= GIFT_MIN && total < GIFT_MIN) {
    const filler = [...swaps].sort((a, b) => priceOf(a.sku) - priceOf(b.sku))
      .find(swap => total + priceOf(swap.sku) >= GIFT_MIN) ?? swaps.reduce((a, b) => priceOf(a.sku) > priceOf(b.sku) ? a : b);
    picks.set(filler.sku, (picks.get(filler.sku) ?? 0) + 1);
    total += priceOf(filler.sku);
  }
  return {picks, total};
}

function faceSVG() {
  return `<svg class="face" viewBox="0 0 120 120" aria-hidden="true">
    <circle class="face-bg" cx="60" cy="60" r="54"/>
    <g class="face-cheeks"><ellipse cx="32" cy="72" rx="9" ry="5"/><ellipse cx="88" cy="72" rx="9" ry="5"/></g>
    <g class="face-eyes"><ellipse class="eye" cx="42" cy="50" rx="5.5" ry="7"/><ellipse class="eye" cx="78" cy="50" rx="5.5" ry="7"/></g>
    <g class="face-stars"><path d="M42 41l3 6 6.5 1-4.7 4.6 1.1 6.4L42 56l-5.9 3 1.1-6.4-4.7-4.6 6.5-1z"/><path d="M78 41l3 6 6.5 1-4.7 4.6 1.1 6.4L78 56l-5.9 3 1.1-6.4-4.7-4.6 6.5-1z"/></g>
    <path class="face-brow" d="M32 42 Q40 36 50 35 M88 42 Q80 36 70 35"/>
    <path class="face-mouth" d="M38 82 Q60 74 82 82"/>
  </svg>`;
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
  const t = Math.min(value / GIFT_MIN, 1);
  meter.style.setProperty("--t", t.toFixed(3));
  const mood = moodFor(value);
  if (mood.id === lastMood) return;
  const rising = lastMood !== null && moods.findIndex(m => m.id === mood.id) > moods.findIndex(m => m.id === lastMood);
  meter.dataset.mood = mood.id;
  get("mood-title").textContent = mood.title;
  get("mood-text").textContent = mood.text;
  const say = meter.querySelector(".hanno-say");
  say.classList.remove("in"); void say.offsetWidth; say.classList.add("in");
  const pop = get("gift-pop");
  const gift = mood.gift && gifts.find(g => g.id === mood.gift);
  pop.innerHTML = gift ? `${photo(imageOf(gift.sku), "gift-pop-photo")}<b>${gift.title}</b>` : "";
  pop.classList.remove("in"); void pop.offsetWidth; if (gift) pop.classList.add("in");
  const stage = meter.querySelector(".meter-stage");
  stage.classList.remove("hop", "cheer"); void stage.offsetWidth;
  stage.classList.add(rising ? "cheer" : "hop");
  if (mood.id === "won" && rising) celebrate(meter);
  lastMood = mood.id;
}

function renderBasket(value) {
  const {picks, total} = suggestBasket(value);
  const lines = [...picks].map(([sku, qty]) => `<li>${photo(imageOf(sku), "basket-photo")}<b>${nameOf(sku)}</b><small>${sizeOf(sku)}${qty > 1 ? " × " + number.format(qty) : ""}</small><em>${money(priceOf(sku) * qty)}</em></li>`).join("");
  get("basket-lines").innerHTML = lines || `<li class="empty">حرّك السهم وشوف الباقة بتتكوّن قدامك</li>`;
  get("basket-total").textContent = money(total);
  const remaining = Math.max(GIFT_MIN - total, 0);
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
      <span class="gift-card">${photo(imageOf(gift.sku), "gift-photo")}<b>${gift.title}</b><small>${locked ? "تتفتح من " + money(gift.min) : gift.note}</small><em>قيمتها ${money(priceOf(gift.sku) * gift.qty)}</em></span>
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

/* ---------- ٣) احتفال + طيران للسلة ---------- */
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

/* ---------- ٤) ظهور عند التمرير ---------- */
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

/* ---------- ٥) بيع متقاطع: بدّل في صفحة المنتج + كمّلها في السلة ---------- */
// تستدعيها shop.js جوه صفحة المنتج
window.swapNoteFor = (productId, option) => {
  const list = swapsByProduct.get(productId);
  const optionSku = option && option[3] !== null ? "sku-" + option[3] : null;
  const swap = list ? (list.find(item => item.sku === optionSku) ?? list[0]) : null;
  const picks = window.complementsFor ? window.complementsFor(productId, option, swap ? swap.pair : []) : [];
  const chips = picks.map(sku => `
    <button type="button" class="pair-chip" data-pair-add="${sku}">${photo(imageOf(sku), "pair-photo")}<span><b>${nameOf(sku)}</b><small>${sizeOf(sku)} · ${money(priceOf(sku))}</small></span><i aria-hidden="true">+</i></button>`).join("");
  return `${swap ? `<div class="swap-note"><span class="swap-icon" aria-hidden="true">${swap.icon}</span><p><b>بدّل بدل ما:</b> استخدمه بدل ${swap.from}. ${swap.why}</p></div>` : ""}
    ${chips ? `<div class="pair-block"><h4>منتجات بتكمّل معاه</h4><div class="pair-list">${chips}</div></div>` : ""}`;
};

// اقتراحات في السلة توصّل العميل للهدية
window.cartUpsell = (lines, subtotal) => {
  queueMicrotask(syncGiftPicker);
  window.giftBarUpdate?.(subtotal);
  const inCart = new Set(lines.map(line => line.key));
  const upcoming = nextGift(subtotal);
  const remaining = upcoming ? upcoming.min - subtotal : 0;
  const got = giftLine(subtotal);
  const meter = `<div class="gift-progress">
    <p>${upcoming ? `باقي <b>${money(remaining)}</b> وتكسب <b>${upcoming.title}</b> هدية 🎁` : `إنت كسبت معانا! 🎉`}${got ? ` · هديتك: <b>${got.title}</b> <a href="#gift-picker" data-goto-gift>غيّرها</a>` : ""}</p>
  </div>`;
  if (!lines.length) return "";
  const ideas = swaps.filter(swap => !inCart.has(swap.sku))
    .sort((a, b) => Math.abs(priceOf(a.sku) - Math.max(remaining, 0)) - Math.abs(priceOf(b.sku) - Math.max(remaining, 0)))
    .slice(0, 3);
  const list = ideas.length && remaining > 0 ? `<div class="pair-block"><h4>بدّل كمان حاجة</h4><div class="pair-list">${ideas.map(swap => `
    <button type="button" class="pair-chip" data-pair-add="${swap.sku}">${photo(imageOf(swap.sku), "pair-photo")}<span><b>${nameOf(swap.sku)}</b><small>بدل ${swap.short} · ${money(priceOf(swap.sku))}</small></span><i aria-hidden="true">+</i></button>`).join("")}</div></div>` : "";
  return meter + list;
};

document.addEventListener("click", event => {
  const chip = event.target.closest("[data-pair-add]");
  if (chip) {
    if (addCartSelection([chip.dataset.pairAdd])) {
      chip.classList.add("added");
      const inCart = chip.closest("#cart-upsell");
      if (inCart) requestAnimationFrame(() => (inCart.querySelector(".pair-chip") ?? get("cart-lines"))?.focus?.());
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
