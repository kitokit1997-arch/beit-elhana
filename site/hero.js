/* هيرو بدّل: منتج عادي بملاحظاته ← يلف ← بديل بيت الهنا. بيتبدّل لوحده. */
(() => {
const root = document.getElementById("swap-hero");
if (!root || typeof variants === "undefined") return;

const SWAP_MS = 2600;
const motionOK = !matchMedia("(prefers-reduced-motion: reduce)").matches;

/* رسومات عامة بدون ماركات، رمادي باهت علشان تبان "قبل" */
const ink = "#8C8678", fill = "#E7E1D3", lid = "#CFC8B6";
const glyphs = {
  bottle: `<path d="M44 14h22v14l8 14v66a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8V42l8-14z"/><path d="M36 62h38M36 84h38" class="g-line"/><circle cx="55" cy="73" r="7" class="g-line"/>`,
  bag: `<path d="M28 20h54l-4 90H32z"/><path d="M28 20l8 8h38l8-8M34 60h42" class="g-line"/><circle cx="55" cy="84" r="9" class="g-line"/>`,
  jar: `<rect x="30" y="18" width="50" height="14" rx="4" class="g-lid"/><path d="M34 32h42l4 12v58a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V44z"/><path d="M34 64h42" class="g-line"/><circle cx="55" cy="86" r="8" class="g-line"/>`,
  bar: `<rect x="24" y="30" width="62" height="74" rx="6"/><path d="M24 54h62M24 80h62M55 30v74" class="g-line"/>`,
  box: `<path d="M30 20h50l4 90H26z"/><path d="M30 20l-4 14h58l-4-14M32 60h46" class="g-line"/><circle cx="55" cy="86" r="9" class="g-line"/>`,
  tub: `<path d="M24 46h62l-6 52a8 8 0 0 1-8 7H38a8 8 0 0 1-8-7z"/><rect x="20" y="34" width="70" height="14" rx="5" class="g-lid"/><path d="M34 70h42" class="g-line"/>`,
  oil: `<rect x="46" y="12" width="18" height="12" rx="3" class="g-lid"/><path d="M46 24h18l12 22v62a8 8 0 0 1-8 8H42a8 8 0 0 1-8-8V46z"/><path d="M34 66h42M34 88h42" class="g-line"/>`,
  sugar: `<path d="M28 28h54l6 82H22z"/><path d="M28 28l27-10 27 10M34 64h42" class="g-line"/><circle cx="55" cy="88" r="8" class="g-line"/>`
};
const glyph = kind => `<svg class="hero-glyph" viewBox="0 0 110 126" aria-hidden="true" focusable="false"><g fill="${fill}" stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${glyphs[kind]}</g></svg>`;

/* كلام عام، من غير أرقام، ومن غير تخويف */
const items = [
  {name: "مشروب غازي", glyph: "bottle", sku: "sku-68", before: ["سعرات عالية", "سكر كتير", "زيادة في الوزن", "مش في صالح صحتك"], after: ["جمالك أفضل", "صحة أفضل", "راحة بال طول اليوم"], line: "جمالك أفضل، صحة أفضل، وراحة وروقان بال طول اليوم."},
  {name: "الشيبسي", glyph: "bag", sku: "sku-48", before: ["سعرات عالية", "ملح ودهون", "شبع مؤقت", "زيت متكرر"], after: ["مقرمش ومشبّع", "طاقة تكمّل يومك", "من غير إضافات"], line: "مقرمش وبيشبّع بجد، ومن غير قايمة إضافات."},
  {name: "سبريد الشوكولاتة", glyph: "jar", sku: "sku-20", before: ["سكر كتير", "زيوت مهدرجة", "سعرات عالية", "بداية تقيلة لليوم"], after: ["نفس المتعة", "مكونات أبسط", "فطار أخف"], line: "نفس متعة الشوكولاتة على العيش، بمكونات أبسط."},
  {name: "المارجرين", glyph: "tub", sku: "sku-3", before: ["دهون مهدرجة", "مكونات صناعية", "سعرات عالية", "مش أحسن للقلب"], after: ["زيت زيتون بكر", "مكوّن واحد بس", "طعم أغنى"], line: "مكوّن واحد، وطعم أغنى على الفطار والسلطة."},
  {name: "زيت الطبخ المكرر", glyph: "oil", sku: "sku-4", before: ["زيت مكرر", "بيتسخّن كتير", "سعرات عالية", "مش أحسن للقلب"], after: ["زيت زيتون", "طبخة أهنى", "قلبك مطمّن"], line: "نفس الطبخة اللي بتحبها، بزيت تقدر تثق فيه."},
  {name: "المربى", glyph: "jar", sku: "sku-31", before: ["سكر كتير", "ألوان ونكهات", "سعرات عالية", "حلاوة تعبّي وبس"], after: ["حلاوة طبيعية", "من خلية النحل", "فطار أهنى"], line: "حلاوة طبيعية للفطار والزبادي والشوفان."},
  {name: "الشوكولاتة والبارات", glyph: "bar", sku: "sku-39", before: ["سكر كتير", "سعرات عالية", "طاقة بتقع بسرعة", "بتزوّد الوزن"], after: ["تمر ملكي", "حلاوة من الطبيعة", "سناك مشبّع"], line: "سناك حلو تشيله في شنطتك، وبيشبّع بجد."},
  {name: "الكورن فليكس", glyph: "box", sku: "sku-65", before: ["سكر مضاف", "سعرات عالية", "شبع قليل", "بتجوّع بعد ساعة"], after: ["شوفان كامل", "شبع أطول", "فطار دافي"], line: "فطار دافي في ٥ دقايق، وبيشبّع لحد الغدا."},
  {name: "البقسماط الجاهز", glyph: "box", sku: "sku-66", before: ["إضافات وحافظ", "ملح عالي", "سعرات عالية", "دقيق مكرر"], after: ["دقيق شوفان", "مكوّن واحد", "تغطية مقرمشة"], line: "تغطية مقرمشة للفراخ والكفتة، من مكوّن واحد."},
  {name: "المايونيز", glyph: "jar", sku: "sku-23", before: ["دهون كتير", "سعرات عالية", "إضافات وحافظ", "تقيل على المعدة"], after: ["طحينة خام", "صوص في دقيقة", "دسم مفيد"], line: "صوص طحينة في دقيقة: طحينة ولمون وميّة."},
  {name: "السكر الأبيض", glyph: "sugar", sku: "sku-76", before: ["سعرات فاضية", "حلاوة مكررة", "بيرفع السكر بسرعة", "بيزوّد الوزن"], after: ["استيفيا", "حلاوة بلا سعرات", "شاي وقهوة أخف"], line: "حلّي الشاي والقهوة والحلويات من غير سكر أبيض."}
].filter(item => variants.has(item.sku));
if (!items.length) return;

const state = {i: 0, flipped: false, paused: false, timer: 0, userPaused: false};

const callouts = (list, cls) => {
  const [a, b, c, d] = list;
  const chip = (t, k) => t ? `<li class="co" style="--k:${k}">${t}</li>` : "";
  return `<ul class="co-col co-start ${cls}">${chip(a, 0)}${chip(c, 2)}</ul><ul class="co-col co-end ${cls}">${chip(b, 1)}${chip(d, 3)}</ul>`;
};

function slide(item, index) {
  const {product} = variants.get(item.sku);
  return `<div class="hero-slide" data-i="${index}" ${index ? "hidden" : ""}>
    <div class="stage">
      <div class="coin" aria-hidden="false">
        <div class="coin-face coin-front">${glyph(item.glyph)}</div>
        <div class="coin-face coin-back">${photo(imageOf(item.sku), "hero-photo")}</div>
      </div>
      <div class="side side-before">${callouts(item.before, "bad")}</div>
      <div class="side side-after">${callouts(item.after, "good")}</div>
    </div>
    <div class="caption">
      <p class="cap-before"><small>بدل</small><b>${item.name}</b></p>
      <div class="cap-after"><small>بديل بيت الهنا</small><b>${product.name}</b><p>${item.line}</p>
        <a class="hero-link" data-product="${product.id}" href="#sku=${variants.get(item.sku).option[3] ?? ""}">شوف المنتج ←</a></div>
    </div>
  </div>`;
}

root.querySelector(".hero-stage-host").innerHTML = items.map(slide).join("");
const dots = root.querySelector(".hero-dots");
dots.innerHTML = items.map((item, i) => `<button type="button" aria-label="${item.name}" data-dot="${i}"></button>`).join("");
const slides = [...root.querySelectorAll(".hero-slide")];

function paint() {
  slides.forEach((el, i) => {
    el.hidden = i !== state.i;
    el.classList.toggle("is-flipped", i === state.i && state.flipped);
  });
  [...dots.children].forEach((d, i) => d.setAttribute("aria-current", i === state.i ? "true" : "false"));
  root.setAttribute("data-flipped", state.flipped ? "true" : "false");
}

function step() {
  if (state.paused || state.userPaused) return;
  if (!state.flipped) state.flipped = true;
  else { state.flipped = false; state.i = (state.i + 1) % items.length; }
  paint();
}
function start() { stop(); state.timer = setInterval(step, SWAP_MS); }
function stop() { clearInterval(state.timer); }

dots.addEventListener("click", e => {
  const b = e.target.closest("[data-dot]");
  if (!b) return;
  state.i = Number(b.dataset.dot); state.flipped = false; paint(); start();
});
root.querySelector(".hero-pause")?.addEventListener("click", e => {
  state.userPaused = !state.userPaused;
  e.currentTarget.setAttribute("aria-pressed", String(state.userPaused));
  e.currentTarget.textContent = state.userPaused ? "كمّل ▶" : "وقّف ❚❚";
});
root.addEventListener("pointerenter", () => { state.paused = true; });
root.addEventListener("pointerleave", () => { state.paused = false; });
root.addEventListener("focusin", () => { state.paused = true; });
root.addEventListener("focusout", () => { state.paused = false; });
document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());

paint();
if (motionOK) start();

/* شريط منتجات أفقي في آخر الصفحة الرئيسية */
const strip = document.getElementById("hp-scroll");
if (strip) strip.innerHTML = items.map(item => {
  const v = variants.get(item.sku);
  return `<a class="hp-card" href="#sku=${v.option[3]}">${photo(imageOf(item.sku), "hp-photo")}<b>${v.product.name}</b><small>${money(priceOf(item.sku))}</small></a>`;
}).join("");
})();
