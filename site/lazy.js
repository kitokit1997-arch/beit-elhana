/* تحميل الصور لما العميل يقرّب منها: القوالب بتكتب data-src / data-srcset بدل src.
   loading="lazy" لوحدها في المتصفح بتحمّل من بعيد جدًا، فبنراقب بهامش صغير. */
(() => {
/* اللي غيّر src بإيده (تبديل عبوة، صورة معدّلة من لوحة التحكم) مانرجّعش القديم فوقه */
const load = img => {
  const {src, srcset} = img.dataset;
  if (!src || img.getAttribute("src")) return;
  if (srcset) img.srcset = srcset;
  img.src = src;
};
window.bhLoadImg = load;
const io = "IntersectionObserver" in window ? new IntersectionObserver(entries => entries.forEach(entry => {
  if (!entry.isIntersecting) return;
  io.unobserve(entry.target);
  load(entry.target);
}), {rootMargin: "200px 0px", scrollMargin: "0px 120px"}) : null;
const take = img => io ? io.observe(img) : load(img);
const scan = node => {
  if (node.nodeType !== 1) return;
  if (node.matches("img[data-src]")) take(node);
  node.querySelectorAll("img[data-src]").forEach(take);
};
new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(scan))).observe(document.documentElement, {childList: true, subtree: true});
scan(document.documentElement);
})();
