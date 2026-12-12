/* راوتر بسيط: ٥ صفحات (+ من نحن #about).
   الرئيسية (#home) · المنتجات (#shop) · العروض (#offers) · الوصفات (#recipes)
   أي رابط لقسم جوه صفحة بيفتح الصفحة دي، وروابط المنتج (#sku= / #product=) بتفتح النافذة فوق الصفحة الحالية. */
(() => {
const VIEW_OF = {
  home: "home", "home-products": "home", help: "home", locations: "home", "swap-hero": "home",
  shop: "shop", "swap-meter": "shop", swap: "shop", "why-swap": "shop", "gift-picker": "shop", budget: "shop", featured: "shop", categories: "shop",
  offers: "offers", "honey-offers": "offers",
  recipes: "recipes",
  about: "about"
};
const NAV_HASH = {home: "#home", shop: "#shop", offers: "#offers", recipes: "#recipes", about: "#about"};
let view = null;
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const isProduct = h => h.startsWith("#product=") || h.startsWith("#sku=");

function viewFor(hash) {
  const id = decodeURIComponent(hash.slice(1));
  if (isProduct(hash)) return view || "shop";
  if (!id) return "home";
  return VIEW_OF[id] ?? view ?? "home";
}
function apply(scroll) {
  const next = viewFor(location.hash);
  const changed = next !== view;
  view = next;
  document.body.dataset.view = view;
  document.querySelectorAll(".bottom-nav a, .top-links a").forEach(a => {
    if (a.getAttribute("href") === NAV_HASH[view]) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (!scroll || isProduct(location.hash)) return;
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id && id !== "home" && id !== NAV_HASH[view].slice(1) ? document.getElementById(id) : null;
  requestAnimationFrame(() => {
    if (el && el.offsetParent !== null) el.scrollIntoView({behavior: reduce() || !changed ? "auto" : "smooth", block: "start"});
    else window.scrollTo({top: 0, behavior: "auto"});
  });
}
window.addEventListener("hashchange", () => apply(true));
apply(!!location.hash && !isProduct(location.hash));
window.bhView = () => view;
})();
