/* راوتر بسيط: الرئيسية (#home) والعروض/المتجر (#offers وكل روابط المتجر). باقي الأقسام بتظهر في الاتنين. */
(() => {
const SHOP_IDS = new Set(["offers","shop","honey-offers","swap-meter","swap","budget","why-swap","featured","categories","gift-picker"]);
let view = null;
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const isProduct = h => h.startsWith("#product=") || h.startsWith("#sku=");

function viewFor(hash) {
  const id = decodeURIComponent(hash.slice(1));
  if (isProduct(hash)) return view || "shop";
  if (!id || id === "home") return "home";
  if (SHOP_IDS.has(id)) return "shop";
  if (id === "recipes") return "recipes";
  const el = document.getElementById(id);
  if (el) return view || "home";
  return view || "home";
}
function apply(scroll) {
  const next = viewFor(location.hash);
  const changed = next !== view;
  view = next;
  document.body.dataset.view = view;
  document.querySelectorAll(".bottom-nav a").forEach(a => {
    const h = a.getAttribute("href");
    a.toggleAttribute("aria-current", (h === "#home" && view === "home") || (h === "#offers" && view === "shop"));
  });
  if (!scroll || isProduct(location.hash)) return;
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id && id !== "home" ? document.getElementById(id) : null;
  requestAnimationFrame(() => {
    if (el && el.offsetParent !== null) el.scrollIntoView({behavior: reduce() || !changed ? "auto" : "smooth", block: "start"});
    else window.scrollTo({top: 0, behavior: "auto"});
  });
}
window.addEventListener("hashchange", () => apply(true));
apply(!!location.hash && !isProduct(location.hash));
/* بحث من الصفحة الرئيسية يودّي للمتجر */
const search = document.getElementById("search");
search?.addEventListener("input", () => { if (view === "home" && search.value.trim()) { location.hash = "#shop"; } });
window.bhView = () => view;
})();
