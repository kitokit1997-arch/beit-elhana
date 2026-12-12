/* "هَنّو": كاركتر بيت الهنا. بيت صغير بسعفة نخلة، دايمًا مبسوط، وبيتحرك مع العميل.
   لو اتحطت صورة جاهزة (من ChatGPT/Gemini) في BH_MASCOT_IMG بتتستخدم بدل الرسمة. */
(() => {
const HIDE_KEY = "bh-mascot-hidden";
let hidden = false;
try { hidden = sessionStorage.getItem(HIDE_KEY) === "1"; } catch {}
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const art = () => window.BH_MASCOT_IMG
  ? `<img class="hanno-img" src="${window.BH_MASCOT_IMG}" alt="" width="120" height="140">`
  : window.hannoSVG();

const root = document.createElement("div");
root.className = "mascot"; root.id = "mascot"; root.hidden = hidden;
root.innerHTML = `<div class="mascot-bubble" id="mascot-bubble" role="dialog" aria-label="هنّو" hidden></div>
  <button type="button" class="mascot-face" id="mascot-btn" aria-label="هنّو، مساعد بيت الهنا. اضغط تشوف تقدر تعمل إيه" aria-expanded="false">${art()}</button>`;
document.body.append(root);
const bubble = root.querySelector("#mascot-bubble"), btn = root.querySelector("#mascot-btn");
let timer, seen = new Set(), open = false;

function show(html, {menu = false, once = ""} = {}) {
  if (hidden) return;
  if (once) { if (seen.has(once)) return; seen.add(once); }
  if (open && !menu) return;
  open = menu;
  bubble.innerHTML = html;
  bubble.classList.toggle("is-menu", menu);
  bubble.hidden = false; bubble.classList.remove("in"); void bubble.offsetWidth; bubble.classList.add("in");
  btn.setAttribute("aria-expanded", String(menu));
  clearTimeout(timer);
  if (!menu) timer = setTimeout(close, 3500);
  root.classList.add("talk"); setTimeout(() => root.classList.remove("talk"), 900);
}
function close() { open = false; bubble.hidden = true; btn.setAttribute("aria-expanded", "false"); }
/* تلميح قصير: لو داس عليه يفتح القايمة */
const hint = text => show(`<button type="button" class="m-hint" data-open-menu>${text}<small>دوس عليّا</small></button>`);
function menu() {
  show(`<b class="m-title">أهلًا! أنا هنّو 👋 تحب نعمل إيه؟</b>
    <span class="m-actions m-three">
      <a href="#offers"><span>🏷️</span>العروض</a>
      <button type="button" data-open-quiz><span>🎮</span>لعبة الهنا</button>
    </span>`, {menu: true});
  bubble.querySelector("a,button")?.focus({preventScroll: true});
}
btn.addEventListener("click", e => { e.stopPropagation(); open ? close() : menu(); bounce(); });
bubble.addEventListener("click", e => {
  e.stopPropagation();
  if (e.target.closest("[data-open-menu]")) return menu();
  if (e.target.closest("[data-mascot-hide]")) { hidden = true; root.hidden = true; try { sessionStorage.setItem(HIDE_KEY, "1"); } catch {} return; }
  if (e.target.closest("[data-open-cart]")) { close(); typeof openCart === "function" && openCart(); return; }
  /* stopPropagation فوق بيمنع هاندلر quiz.js العام، فبنفتح اللعبة هنا مباشرة */
  if (e.target.closest("[data-open-quiz]")) { e.preventDefault(); close(); window.openQuiz?.(); return; }
  if (e.target.closest("a,button")) close();
});
/* دوسة برّه الرسالة تقفلها */
document.addEventListener("pointerdown", e => { if (!bubble.hidden && !root.contains(e.target)) close(); });
addEventListener("keydown", e => { if (e.key === "Escape" && !bubble.hidden) { close(); btn.focus(); } });

function bounce(kind = "hop") { root.classList.remove("hop", "cheer"); void root.offsetWidth; root.classList.add(kind); }

/* بيمشي مع العميل: بيميل في اتجاه السكرول ويرجع بمرونة */
let lastY = scrollY, idle;
addEventListener("scroll", () => {
  const dy = scrollY - lastY; lastY = scrollY;
  if (reduce || !dy) return;
  root.style.setProperty("--tilt", Math.max(-10, Math.min(10, dy / 5)).toFixed(1) + "deg");
  root.style.setProperty("--look", (dy > 0 ? 2.5 : -2.5) + "px");
  root.classList.add("walk");
  clearTimeout(idle);
  idle = setTimeout(() => { root.classList.remove("walk"); root.style.setProperty("--tilt", "0deg"); root.style.setProperty("--look", "0px"); }, 220);
}, {passive: true});

const lines = {
  "offers": "كل ما طلبك يكبر، تكسب هدية 🎁",
  "shop": "اختار قسم وهتظهر لك المنتجات",
  "swap-meter": "حرّك السهم وشوف هديتك 😊",
  "recipes": "اختار وصفة ومكوّناتها عندنا 🍯"
};
const io = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting && lines[entry.target.id] && entry.target.offsetParent && !seen.has("sec-" + entry.target.id)) hint(lines[entry.target.id]), seen.add("sec-" + entry.target.id);
}, {threshold: .45});
setTimeout(() => Object.keys(lines).forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); }), document.documentElement.classList.contains("intro-on") ? 4500 : 600);

function setMood(subtotal) {
  root.dataset.mood = subtotal >= 2000 ? "won" : subtotal >= 500 ? "happy" : "calm";
}
document.addEventListener("bh:cart", e => { setMood(e.detail.subtotal); bounce(); });
document.addEventListener("bh:gift", e => {
  bounce("cheer");
  show(`<b class="m-title">${e.detail.final ? "إنت كسبت معانا! 🎉" : "كسبت هدية! 🎁"}</b><span class="m-actions"><a href="#gift-picker" data-goto-gift><span>🎁</span>اختار هديتك</a></span>`, {menu: true});
});
document.addEventListener("bh:quiz", e => {
  const s = e.detail.state;
  if (s === "right") bounce("cheer"); else if (s === "won") { bounce("cheer"); hint("مبروك! هديتك جاية معاك 🎁"); }
});
setMood(typeof currentLines === "function" ? currentLines().reduce((s, l) => s + l.price * l.quantity, 0) : 0);
/* أول تلميح بعد ما المقدمة تخلص */
setTimeout(() => hint("أهلًا! أنا هنّو 👋"), document.documentElement.classList.contains("intro-on") ? 5200 : 2600);
})();
