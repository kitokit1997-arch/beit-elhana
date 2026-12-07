/* وش بيت الهنا: بيمشي مع العميل، بيتكلم في اللحظات المهمة بس، وبيتخبّى لو العميل ضايقه. */
(() => {
if (typeof faceSVG !== "function") return;
const HIDE_KEY = "bh-mascot-hidden";
let hidden = false;
try { hidden = sessionStorage.getItem(HIDE_KEY) === "1"; } catch {}
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const root = document.createElement("div");
root.className = "mascot"; root.id = "mascot"; root.hidden = hidden;
root.innerHTML = `<div class="mascot-bubble" id="mascot-bubble" role="status" aria-live="polite" hidden></div>
  <button type="button" class="mascot-face" id="mascot-btn" aria-label="وش بيت الهنا، اضغط للمساعدة" aria-expanded="false">${faceSVG()}</button>`;
document.body.append(root);
const bubble = root.querySelector("#mascot-bubble"), btn = root.querySelector("#mascot-btn");
const eyes = root.querySelector(".face-eyes");
let timer, seen = new Set();

function say(html, {sticky = false, once = ""} = {}) {
  if (hidden) return;
  if (once) { if (seen.has(once)) return; seen.add(once); }
  bubble.innerHTML = `<span>${html}</span>`;
  bubble.hidden = false; bubble.classList.remove("in"); void bubble.offsetWidth; bubble.classList.add("in");
  clearTimeout(timer);
  if (!sticky) timer = setTimeout(() => { bubble.hidden = true; }, 6500);
  btn.setAttribute("aria-expanded", String(sticky));
}
function setMood(subtotal) {
  const t = Math.min(subtotal / 2000, 1);
  root.style.setProperty("--t", t.toFixed(3));
  const mouth = root.querySelector(".face-mouth");
  const curve = -10 + t * 36, width = 22 + t * 6, y = 80 - t * 2;
  mouth.setAttribute("d", `M${60 - width} ${y} Q60 ${y + curve} ${60 + width} ${y}`);
  root.dataset.mood = t >= 1 ? "won" : t > .25 ? "happy" : "sad";
}
function menu() {
  say(`<b>أهلًا! أقدر أساعدك؟</b><span class="m-actions"><button type="button" data-open-quiz>العب واكسب 🎮</button><a href="#offers">شوف العروض</a><button type="button" data-mascot-hide>إخفاء</button></span>`, {sticky: true});
}
btn.addEventListener("click", () => bubble.hidden || btn.getAttribute("aria-expanded") !== "true" ? menu() : (bubble.hidden = true, btn.setAttribute("aria-expanded", "false")));
bubble.addEventListener("click", e => {
  if (e.target.closest("[data-mascot-hide]")) { hidden = true; root.hidden = true; try { sessionStorage.setItem(HIDE_KEY, "1"); } catch {} return; }
  if (e.target.closest("button,a")) { bubble.hidden = true; btn.setAttribute("aria-expanded", "false"); }
});

/* بيمشي مع العميل: بيميل ويبص لتحت وهو بيسكرول، وبيرجع لمكانه لما يهدّى */
let lastY = scrollY, idle;
addEventListener("scroll", () => {
  const dy = scrollY - lastY; lastY = scrollY;
  if (reduce || !dy) return;
  root.style.setProperty("--tilt", Math.max(-8, Math.min(8, dy / 6)).toFixed(1) + "deg");
  eyes?.setAttribute("transform", `translate(0 ${dy > 0 ? 3 : -3})`);
  clearTimeout(idle);
  idle = setTimeout(() => { root.style.setProperty("--tilt", "0deg"); eyes?.removeAttribute("transform"); }, 220);
}, {passive: true});

/* بيعلّق على القسم اللي العميل وصله (مرة واحدة لكل قسم) */
const lines = {
  "swap-hero": "بدّل أكلك مش عاداتك 🌿",
  "offers": "دي عروض بيت الهنا، وكل ما تطلب أكتر بتكسب هدية 🎁",
  "shop": "اختار قسم وهتظهر لك المنتجات",
  "swap-meter": "حرّك السهم وشوف البيت بيفرح 😊"
};
const io = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting && lines[entry.target.id] && entry.target.offsetParent) say(lines[entry.target.id], {once: "sec-" + entry.target.id});
}, {threshold: .45});
Object.keys(lines).forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });

document.addEventListener("bh:cart", e => setMood(e.detail.subtotal));
document.addEventListener("bh:gift", e => {
  root.classList.remove("cheer"); void root.offsetWidth; root.classList.add("cheer");
  say(`<b>${e.detail.final ? "إنت كسبت معانا! 🎉" : "كسبت هدية! 🎁"}</b> اختار هديتك<span class="m-actions"><a href="#gift-picker" data-goto-gift>اختار هديتك</a></span>`, {sticky: true});
});
document.addEventListener("bh:quiz", e => {
  const s = e.detail.state;
  if (s === "right") say("برافو! 👏"); else if (s === "wrong") say("قرّبت، جرّب تاني 💪"); else if (s === "won") say("مبروك! هديتك جاية معاك 🎁");
});
setMood(typeof currentLines === "function" ? currentLines().reduce((s, l) => s + l.price * l.quantity, 0) : 0);
setTimeout(() => say("أهلًا بيك 🌿 اضغط عليا لو محتاج حاجة", {once: "hello"}), 2500);
})();
