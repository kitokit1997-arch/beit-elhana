/* "هَنّو": كاركتر بيت الهنا. بيت صغير بسعفة نخلة، دايمًا مبسوط، وبيتحرك مع العميل.
   لو اتحطت صورة جاهزة (من ChatGPT/Gemini) في BH_MASCOT_IMG بتتستخدم بدل الرسمة. */
(() => {
const HIDE_KEY = "bh-mascot-hidden";
let hidden = false;
try { hidden = sessionStorage.getItem(HIDE_KEY) === "1"; } catch {}
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const art = () => window.BH_MASCOT_IMG
  ? `<img class="hanno-img" src="${window.BH_MASCOT_IMG}" alt="" width="120" height="140">`
  : `<svg class="hanno" viewBox="0 0 120 140" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="hb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFDF6"/><stop offset="1" stop-color="#F3E3C4"/></linearGradient>
    <linearGradient id="hr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1B5A5B"/><stop offset="1" stop-color="#07292A"/></linearGradient>
  </defs>
  <ellipse class="h-shadow" cx="60" cy="134" rx="30" ry="4.5" fill="#07292A" opacity=".16"/>
  <g class="h-body">
    <g class="h-arm h-arm-l"><path d="M24 86 q-14 -2 -16 -16" stroke="#0F3D3E" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="8" cy="69" r="6" fill="#F3E3C4" stroke="#0F3D3E" stroke-width="3"/></g>
    <g class="h-arm h-arm-r"><path d="M96 86 q14 -2 16 -16" stroke="#0F3D3E" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="112" cy="69" r="6" fill="#F3E3C4" stroke="#0F3D3E" stroke-width="3"/></g>
    <g class="h-frond" transform="translate(60 22)">
      <path d="M0 6 C-6 -6 -18 -10 -26 -6 C-16 -4 -9 0 0 6Z" fill="#2F7D45"/>
      <path d="M0 6 C6 -6 18 -10 26 -6 C16 -4 9 0 0 6Z" fill="#2F7D45"/>
      <path d="M0 6 C-2 -8 -6 -16 -12 -20 C-4 -12 -2 -4 0 6Z" fill="#3E9A57"/>
      <path d="M0 6 C2 -8 6 -16 12 -20 C4 -12 2 -4 0 6Z" fill="#3E9A57"/>
      <circle cx="-4" cy="8" r="3.4" fill="#7A3B1E"/><circle cx="3" cy="9" r="3.4" fill="#8E4A26"/>
    </g>
    <path d="M60 24 L104 60 V118 Q104 128 94 128 H26 Q16 128 16 118 V60Z" fill="url(#hb)" stroke="url(#hr)" stroke-width="6" stroke-linejoin="round"/>
    <path d="M10 64 L60 22 L110 64" fill="none" stroke="url(#hr)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
    <g class="h-cheeks" fill="#E0A85C" opacity=".55"><ellipse cx="34" cy="92" rx="7" ry="4"/><ellipse cx="86" cy="92" rx="7" ry="4"/></g>
    <g class="h-eyes">
      <g class="h-eye"><ellipse cx="44" cy="78" rx="7" ry="8.5" fill="#07292A"/><circle cx="46.5" cy="74.5" r="2.6" fill="#fff"/></g>
      <g class="h-eye"><ellipse cx="76" cy="78" rx="7" ry="8.5" fill="#07292A"/><circle cx="78.5" cy="74.5" r="2.6" fill="#fff"/></g>
    </g>
    <g class="h-stars" fill="#E0A85C"><path d="M44 69l2.6 5.4 6 .8-4.4 4.2 1 6-5.2-2.8-5.2 2.8 1-6-4.4-4.2 6-.8z"/><path d="M76 69l2.6 5.4 6 .8-4.4 4.2 1 6-5.2-2.8-5.2 2.8 1-6-4.4-4.2 6-.8z"/></g>
    <path class="h-mouth" d="M50 96 Q60 106 70 96" fill="#7A3B1E" stroke="#07292A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M52 112 h16 v16 h-16z" fill="#E0A85C" opacity=".35" rx="3"/>
  </g>
</svg>`;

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
  if (!menu) timer = setTimeout(close, 5500);
  root.classList.add("talk"); setTimeout(() => root.classList.remove("talk"), 900);
}
function close() { open = false; bubble.hidden = true; btn.setAttribute("aria-expanded", "false"); }
/* تلميح قصير: لو داس عليه يفتح القايمة */
const hint = text => show(`<button type="button" class="m-hint" data-open-menu>${text}<small>اضغط وشوف تقدر تعمل إيه</small></button>`);
function menu() {
  show(`<b class="m-title">أهلًا! أنا هنّو، تحب أساعدك في إيه؟</b>
    <span class="m-actions">
      <a href="#offers"><span>🏷️</span>شوف العروض</a>
      <button type="button" data-open-quiz><span>🎮</span>العب واكسب هدية</button>
      <a href="#recipes"><span>🍯</span>وصفات بيت الهنا</a>
      <a href="#swap-meter"><span>🔁</span>بدّل أكلك واكسب</a>
      <button type="button" data-open-cart><span>🛒</span>افتح السلة</button>
      <a href="https://wa.me/201556099092" target="_blank" rel="noopener"><span>💬</span>كلّمنا واتساب</a>
    </span>
    <button type="button" class="m-hide" data-mascot-hide>خبّي هنّو</button>`, {menu: true});
  bubble.querySelector("a,button")?.focus({preventScroll: true});
}
btn.addEventListener("click", e => { e.stopPropagation(); open ? close() : menu(); bounce(); });
bubble.addEventListener("click", e => {
  e.stopPropagation();
  if (e.target.closest("[data-open-menu]")) return menu();
  if (e.target.closest("[data-mascot-hide]")) { hidden = true; root.hidden = true; try { sessionStorage.setItem(HIDE_KEY, "1"); } catch {} return; }
  if (e.target.closest("[data-open-cart]")) { close(); typeof openCart === "function" && openCart(); return; }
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
  clearTimeout(idle);
  idle = setTimeout(() => { root.style.setProperty("--tilt", "0deg"); root.style.setProperty("--look", "0px"); }, 220);
}, {passive: true});

const lines = {
  "offers": "دي عروضنا، وكل ما تطلب أكتر تكسب هدية 🎁",
  "shop": "اختار قسم وهتظهر لك المنتجات",
  "swap-meter": "حرّك السهم وشوف هتكسب إيه 😊",
  "recipes": "اختار وصفة، وكل مكوّناتها عندنا 🍯"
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
setTimeout(() => hint("محتاج مساعدة؟ أنا هنّو 👋"), document.documentElement.classList.contains("intro-on") ? 5200 : 2600);
})();
