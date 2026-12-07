/* شريط الهدايا الدايم: ٥٠٠ شاي الأنوثة · ١٠٠٠ عسل · ٢٠٠٠ زيت زيتون. التقدّم من إجمالي السلة. */
(() => {
const bar = document.getElementById("gift-bar");
if (!bar || !window.giftTiers) return;
const {gifts, unlocked, next} = window.giftTiers;
const MAX = 2000;
const text = document.getElementById("gb-text");
const fill = document.getElementById("gb-fill");
let last = -1;

/* ٥٠٠ = ٢٥٪ ، ١٠٠٠ = ٥٠٪ ، ٢٠٠٠ = ١٠٠٪ (بالتدريج بين العلامات) */
const pct = v => v >= MAX ? 100 : Math.min(v / MAX * 100, 100);

window.giftBarUpdate = subtotal => {
  const open = unlocked(subtotal), upcoming = next(subtotal);
  fill.style.setProperty("--p", pct(subtotal).toFixed(1) + "%");
  bar.querySelectorAll(".gb-mark").forEach(mark => mark.classList.toggle("on", subtotal >= Number(mark.dataset.min)));
  bar.dataset.state = !open.length ? "start" : upcoming ? "mid" : "won";
  text.innerHTML = !open.length
    ? `باقي <b>${money(upcoming.min - subtotal)}</b> وتكسب <b>${upcoming.title}</b> هدية 🎁`
    : upcoming
      ? `كسبت <b>${open[open.length - 1].title}</b> 🎁 · باقي <b>${money(upcoming.min - subtotal)}</b> على <b>${upcoming.title}</b>`
      : `إنت كسبت معانا! 🎉 اختار هديتك`;
  if (last >= 0 && open.length > unlocked(last).length) {
    const gift = open[open.length - 1];
    bar.classList.remove("pop"); void bar.offsetWidth; bar.classList.add("pop");
    toast("كسبت هدية: " + gift.title + " 🎁");
    document.dispatchEvent(new CustomEvent("bh:gift", {detail: {gift, subtotal, final: !upcoming}}));
  }
  last = subtotal;
  document.dispatchEvent(new CustomEvent("bh:cart", {detail: {subtotal}}));
};
bar.addEventListener("click", () => openCart());
window.giftBarUpdate(currentLines().reduce((sum, line) => sum + line.price * line.quantity, 0));
})();
