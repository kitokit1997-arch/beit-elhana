/* هيرو بدّل: منتج عادي بملاحظاته ← يلف ← بديل بيت الهنا. بيتبدّل لوحده. */
(() => {
const root = document.getElementById("swap-hero");
if (!root || typeof variants === "undefined") return;

const SWAP_MS = 2600;
const motionOK = !matchMedia("(prefers-reduced-motion: reduce)").matches;

/* رسومات منتجات عامة ملوّنة (من غير ماركات). لو فيه صورة حقيقية في assets/swap/<id>.webp بتظهر بدلها. */
const shapes = {
  bottle: c => `<path d="M48 8h14v12l10 16v78a10 10 0 0 1-10 10H48a10 10 0 0 1-10-10V36l10-16z" fill="url(#g-body)"/><rect x="46" y="4" width="18" height="8" rx="2" fill="${c.lid}"/><rect x="38" y="58" width="34" height="30" fill="${c.label}"/><path d="M42 72c6-4 20-4 26 0" stroke="#fff" stroke-width="3" fill="none" opacity=".8"/><g fill="#fff" opacity=".55"><circle cx="50" cy="44" r="2"/><circle cx="58" cy="50" r="1.6"/><circle cx="54" cy="100" r="2.2"/><circle cx="62" cy="96" r="1.4"/></g>`,
  bag: c => `<path d="M26 18l6-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 6 6-4 96 6 6-6 6H26l-6-6 6-6z" fill="url(#g-body)"/><ellipse cx="55" cy="66" rx="22" ry="18" fill="${c.label}"/><g fill="${c.content}"><path d="M44 62c4-6 12-6 14 0-4 4-10 4-14 0z"/><path d="M54 72c4-6 12-6 14 0-4 4-10 4-14 0z"/><path d="M42 76c4-5 10-5 12 0-3 3-9 3-12 0z"/></g>`,
  jar: c => `<rect x="30" y="16" width="50" height="16" rx="5" fill="${c.lid}"/><path d="M33 32h44l5 12v60a10 10 0 0 1-10 10H38a10 10 0 0 1-10-10V44z" fill="url(#g-body)"/><rect x="28" y="58" width="54" height="30" rx="4" fill="${c.label}"/><circle cx="55" cy="73" r="9" fill="${c.content}"/>`,
  bar: c => `<g transform="rotate(-12 55 64)"><rect x="22" y="40" width="66" height="54" rx="6" fill="url(#g-body)"/><rect x="22" y="40" width="30" height="54" fill="${c.label}"/><g fill="${c.content}" opacity=".9"><rect x="58" y="46" width="12" height="12" rx="2"/><rect x="72" y="46" width="12" height="12" rx="2"/><rect x="58" y="62" width="12" height="12" rx="2"/><rect x="72" y="62" width="12" height="12" rx="2"/><rect x="58" y="78" width="12" height="12" rx="2"/><rect x="72" y="78" width="12" height="12" rx="2"/></g></g>`,
  box: c => `<path d="M28 18h54v96H28z" fill="url(#g-body)"/><path d="M82 18l8 6v96l-8-6z" fill="${c.lid}"/><ellipse cx="55" cy="74" rx="20" ry="14" fill="${c.label}"/><g fill="${c.content}"><ellipse cx="48" cy="72" rx="6" ry="4"/><ellipse cx="58" cy="78" rx="6" ry="4" transform="rotate(20 58 78)"/><ellipse cx="62" cy="68" rx="5" ry="3.5"/></g><rect x="34" y="28" width="42" height="12" rx="6" fill="#fff" opacity=".85"/>`,
  tub: c => `<path d="M22 46h66l-6 56a10 10 0 0 1-10 9H38a10 10 0 0 1-10-9z" fill="url(#g-body)"/><rect x="18" y="34" width="74" height="16" rx="6" fill="${c.lid}"/><ellipse cx="55" cy="78" rx="18" ry="12" fill="${c.label}"/>`,
  oil: c => `<rect x="46" y="8" width="18" height="12" rx="3" fill="${c.lid}"/><path d="M46 20h18l14 24v66a10 10 0 0 1-10 10H42a10 10 0 0 1-10-10V44z" fill="url(#g-body)"/><rect x="32" y="62" width="46" height="28" fill="${c.label}"/><path d="M48 70c4 6 4 10 0 14-4-4-4-8 0-14z" fill="${c.content}"/>`,
  sugar: c => `<path d="M26 26h58l6 88H20z" fill="url(#g-body)"/><path d="M26 26l29-12 29 12z" fill="${c.lid}"/><rect x="30" y="56" width="50" height="28" rx="6" fill="${c.label}"/><g fill="${c.content}"><rect x="40" y="64" width="8" height="8" rx="1"/><rect x="51" y="64" width="8" height="8" rx="1"/><rect x="62" y="64" width="8" height="8" rx="1"/></g>`
};
const glyph = (kind, c) => `<svg class="hero-glyph" viewBox="0 0 110 126" aria-hidden="true" focusable="false"><defs><linearGradient id="g-body" x1="0" x2="1"><stop offset="0" stop-color="${c.body}"/><stop offset=".55" stop-color="${c.body2 ?? c.body}"/><stop offset="1" stop-color="${c.body}"/></linearGradient></defs>${shapes[kind](c)}<path d="M36 30v70" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".28"/></svg>`;
const looks = {
  "مشروب غازي": {body: "#3B1A12", body2: "#6B2E1E", lid: "#C8302C", label: "#C8302C", content: "#fff"},
  "الشيبسي": {body: "#E8B21E", body2: "#F6D25A", lid: "#C8302C", label: "#C8302C", content: "#F6D25A"},
  "سبريد الشوكولاتة": {body: "#5A3420", body2: "#7B4A2E", lid: "#E9E1D2", label: "#F4EFE6", content: "#5A3420"},
  "المارجرين": {body: "#F3D77A", body2: "#FBE9A8", lid: "#E2B53A", label: "#fff", content: "#fff"},
  "زيت الطبخ المكرر": {body: "#F2C94C", body2: "#F9E08A", lid: "#D9442B", label: "#2E7D32", content: "#F9E08A"},
  "المربى": {body: "#A8202F", body2: "#D0384A", lid: "#E9E1D2", label: "#fff", content: "#D0384A"},
  "الشوكولاتة والبارات": {body: "#4A2617", body2: "#6B3A24", lid: "#fff", label: "#6A2C8A", content: "#7B4A2E"},
  "الكورن فليكس": {body: "#E86A1E", body2: "#F59443", lid: "#C4501A", label: "#FFF2D4", content: "#E8B21E"},
  "البقسماط الجاهز": {body: "#D8B57A", body2: "#EACB95", lid: "#B88A4A", label: "#fff", content: "#C08A45"},
  "المايونيز": {body: "#F7F3E6", body2: "#FFFFFF", lid: "#2B5DAA", label: "#2B5DAA", content: "#F3E6B0"},
  "السكر الأبيض": {body: "#EEF2F7", body2: "#FFFFFF", lid: "#2B5DAA", label: "#2B5DAA", content: "#fff"}
};
const art = item => item.img
  ? `<img class="hero-real" src="${item.img}" alt="" loading="lazy">`
  : glyph(item.glyph, looks[item.name] ?? looks["مشروب غازي"]);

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
        <div class="coin-face coin-front">${art(item)}</div>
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
