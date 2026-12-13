/* شريط الهدايا العمودي على حافة الشاشة: 500 شاي الأنوثة · 1000 توصيل مجاني أو هدية · 2000 توصيل مجاني + هدية.
   بيتملّى من تحت لفوق حسب إجمالي السلة، والدوسة عليه بتفتح السلة. */
(() => {
const bar = document.getElementById("gift-bar");
if (!bar || !window.giftTiers) return;
const {gifts, unlocked, next} = window.giftTiers;
const MAX = 2000;
const text = document.getElementById("gb-text");
const fill = document.getElementById("gb-fill");
const marks = [...bar.querySelectorAll(".gr-mark")];
const short = Object.fromEntries(gifts.map(g => [g.min, g.short]));
let last = -1, tipTimer;

/* صورة الهدية جوه كل علامة */
marks.forEach(mark => {
  const gift = gifts.find(g => g.min === Number(mark.dataset.min));
  if (!gift) { mark.hidden = true; return; }
  mark.innerHTML = window.giftTiers.art(gift.id === "t1000" ? "ship" : gift.options[0], "gr-photo");
  mark.title = gift.title;
});

/* ٥٠٠ = ٢٥٪ ، ١٠٠٠ = ٥٠٪ ، ٢٠٠٠ = ١٠٠٪ ، والتدرّج خطّي بين كل علامتين */
const pct = v => v <= 0 ? 0 : v >= MAX ? 100 : v < 500 ? v / 500 * 25 : v < 1000 ? 25 + (v - 500) / 500 * 25 : 50 + (v - 1000) / 1000 * 50;

function showTip(ms = 3800) {
  bar.classList.add("tip-on");
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => bar.classList.remove("tip-on"), ms);
}

window.giftBarUpdate = subtotal => {
  const open = unlocked(subtotal), upcoming = next(subtotal);
  const p = pct(subtotal);
  bar.style.setProperty("--p", p.toFixed(1) + "%");
  marks.forEach(mark => mark.classList.toggle("on", subtotal >= Number(mark.dataset.min)));
  bar.dataset.state = !open.length ? "start" : upcoming ? "mid" : "won";
  text.innerHTML = upcoming
    ? `باقي <b><bdi>${money(upcoming.min - subtotal)}</bdi></b> على <b>${short[upcoming.min] ?? upcoming.title}</b> 🎁`
    : `كسبت كل الهدايا! 🎉`;
  bar.setAttribute("aria-label", text.textContent + "، افتح السلة");
  if (last >= 0 && open.length > unlocked(last).length) {
    const gift = open[open.length - 1];
    bar.classList.remove("pop"); void bar.offsetWidth; bar.classList.add("pop");
    toast("كسبت هدية: " + gift.title + " 🎁");
    document.dispatchEvent(new CustomEvent("bh:gift", {detail: {gift, subtotal, final: !upcoming}}));
  }
  if (last >= 0 && subtotal !== last) showTip();
  last = subtotal;
  document.dispatchEvent(new CustomEvent("bh:cart", {detail: {subtotal}}));
};
bar.addEventListener("click", () => openCart());
bar.addEventListener("pointerenter", () => showTip(2600));
bar.addEventListener("focus", () => showTip(4000));
window.giftBarUpdate(currentLines().reduce((sum, line) => sum + line.price * line.quantity, 0));
/* تلميح أول مرة بعد التحميل، وبيخلص قبل ما هنّو يسلّم */
setTimeout(() => showTip(1900), document.documentElement.classList.contains("intro-on") ? 3000 : 500);
})();
