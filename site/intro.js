(() => {
const html = document.documentElement, intro = document.getElementById("intro");
if (!intro) return;
if (!html.classList.contains("intro-on")) { intro.remove(); return; }
const logo = intro.querySelector(".intro-logo");
let done = false;
const wait = ms => new Promise(r => setTimeout(r, ms));

function target() {
  /* اللوجو بقى في الهيدر بس، فالمقدمة بتطير له */
  return document.querySelector("header .brand-logo");
}
function reveal() {
  if (done) return; done = true;
  try { sessionStorage.setItem("bh-intro", "1"); } catch {}
  const els = [document.querySelector("body>header"), ...document.querySelectorAll("main>section:not([hidden])"), document.querySelector(".bottom-nav"), document.querySelector(".wa-float"), document.querySelector(".mascot")].filter(Boolean);
  let i = 0;
  els.forEach(el => { if (el.offsetParent !== null || el.matches("header,.bottom-nav")) el.style.setProperty("--i", Math.min(i++, 6)); });
  html.classList.add("intro-reveal");
  html.classList.remove("intro-on");
  intro.classList.add("out");
  setTimeout(() => { intro.remove(); html.classList.remove("intro-reveal"); els.forEach(el => el.style.removeProperty("--i")); }, 1400);
}
async function run() {
  /* على الأجهزة والشبكات البطيئة العميل استنى التحميل خلاص: بنعرض الصفحة على طول من غير حركة اللوجو */
  if (performance.now() > 3500) return reveal();
  await (logo.decode?.().catch(() => {}) ?? Promise.resolve());
  requestAnimationFrame(() => intro.classList.add("play"));
  await wait(1250);
  if (done) return;
  /* FLIP: اللوجو يصغر ويطير لمكانه في الصفحة */
  const to = target();
  if (to) {
    const a = logo.getBoundingClientRect(), b = to.getBoundingClientRect();
    const scale = b.width / a.width;
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
    to.style.visibility = "hidden";
    intro.classList.add("fly");
    logo.style.transition = "transform 750ms cubic-bezier(.65,0,.35,1), filter 600ms ease";
    logo.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    logo.style.filter = "none";
    html.classList.add("intro-reveal");
    if (to.closest("header")) to.closest("header").style.opacity = "1";
    await wait(750);
    to.style.visibility = "";
  }
  reveal();
}
intro.addEventListener("click", reveal);
addEventListener("keydown", reveal, {once: true});
setTimeout(reveal, 5000);
run();
})();

(() => { const set = () => { const h = document.querySelector("body>header"); if (h) document.documentElement.style.setProperty("--header-h", h.offsetHeight + "px"); }; set(); addEventListener("resize", set); })();
