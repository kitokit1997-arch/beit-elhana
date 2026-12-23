/* لوجو الدخول نفسه CSS (في index.html). هنا بس: نشيله لما يخلص، ودوسة تعدّيه */
(() => {
const html = document.documentElement, intro = document.getElementById("intro");
if (!intro) return;
const done = () => { intro.remove(); html.classList.remove("intro-on"); };
if (!html.classList.contains("intro-on")) return done();
intro.addEventListener("animationend", event => { if (event.animationName === "intro-out") done(); });
addEventListener("pointerdown", done, {once: true});
addEventListener("keydown", done, {once: true});
setTimeout(done, 1500);
})();

(() => { const set = () => { const h = document.querySelector("body>header"); if (h) document.documentElement.style.setProperty("--header-h", h.offsetHeight + "px"); }; set(); addEventListener("resize", set); })();
