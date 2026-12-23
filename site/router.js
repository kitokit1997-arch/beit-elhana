/* راوتر بسيط: 5 صفحات (+ من نحن #about).
   الرئيسية (#home) · المنتجات (#shop) · العروض (#offers) · الوصفات (#recipes) · من نحن (#about)
   أي رابط لقسم جوه صفحة بيفتح الصفحة دي، وروابط المنتج (#sku= / #product=) بتفتح النافذة فوق الصفحة الحالية.

   ليه التنقل كان "مش بيعمل حاجة" أحيانًا:
   قفل نافذة المنتج (shop.js) بيرجّع الرابط بـ history.replaceState لهاش قديم (returnHash)، ومن غير hashchange.
   فالرابط ممكن يبقى #home والصفحة الظاهرة العروض. بعدها دوسة "الرئيسية" (#home) مش بتغيّر الهاش، فالمتصفح
   مش بيبعت hashchange، والراوتر عمره ما بيعرف. كمان قفل المنتج كان بيسيب خطوتين بنفس الرابط في التاريخ، فزر
   "رجوع" كان بيبان إنه مش شغال مرة.
   الحل: (1) أي دوسة على رابط داخلي بتتطبّق هنا مباشرة حتى لو الهاش هو هو، (2) replaceState/pushState بيتراقبوا
   عشان الرابط يفضل مطابق للصفحة الظاهرة، (3) قفل منتج اتفتح بـ pushState بيرجع خطوة بدل ما يكرر الخطوة. */
(() => {
const VIEW_OF = {
  home: "home", "home-products": "home", help: "home", locations: "home", "swap-hero": "home",
  shop: "shop", "swap-meter": "shop", swap: "shop", "why-swap": "shop", "gift-picker": "shop", budget: "shop", featured: "shop", categories: "shop", products: "shop",
  offers: "offers", "honey-offers": "offers",
  recipes: "recipes",
  about: "about"
};
const NAV_HASH = {home: "#home", shop: "#shop", offers: "#offers", recipes: "#recipes", about: "#about"};
let view = null;
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const isProduct = h => h.startsWith("#product=") || h.startsWith("#sku=");
const hashOf = url => { try { return new URL(url, location.href).hash; } catch { return ""; } };

function viewFor(hash) {
  if (isProduct(hash)) return view || "shop";
  const id = decodeURIComponent(hash.slice(1));
  if (!id) return "home";
  return VIEW_OF[id] ?? view ?? "home";
}
function markNav() {
  document.querySelectorAll(".bottom-nav a, .top-links a").forEach(a => {
    if (a.getAttribute("href") === NAV_HASH[view]) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}
/* scroll: "top" | "target" | false */
function apply(scroll, from = "") {
  const hash = location.hash;
  const next = viewFor(hash);
  const prev = view;
  const changed = next !== prev;
  view = next;
  document.body.dataset.view = view;
  markNav();
  if (changed) {
    /* أي نافذة مفتوحة (سلة، وصفة، لعبة) تتقفل لما الصفحة تتغيّر، عشان التنقل ميبانش إنه واقف وراها */
    document.querySelectorAll("dialog[open]").forEach(d => { if (d.id !== "product-dialog" || !isProduct(hash)) { try { d.close(); } catch {} } });
    document.dispatchEvent(new CustomEvent("bh:view", {detail: {view, prev}}));
  }
  if (!scroll || isProduct(hash)) return;
  /* راجع من نافذة منتج لنفس الصفحة؟ سيب السكرول مكانه */
  if (isProduct(from) && !changed) return;
  const id = decodeURIComponent(hash.slice(1));
  const el = id && !NAV_HASH[id] ? document.getElementById(id) : null;
  requestAnimationFrame(() => {
    if (el && el.offsetParent !== null) el.scrollIntoView({behavior: reduce() || changed ? "auto" : "smooth", block: "start"});
    /* نفس الصفحة وقريب من فوق: سكرول ناعم. صفحة جديدة أو بعيد جدًا: على طول */
    else window.scrollTo({top: 0, behavior: !changed && !reduce() && scrollY < innerHeight * 1.5 ? "smooth" : "instant"});
  });
}

let lastHash = location.hash;
window.addEventListener("hashchange", () => { const from = lastHash; lastHash = location.hash; apply(true, from); });
/* رجوع/قدّام بين خطوات pushState بنفس الهاش مش بيبعت hashchange */
window.addEventListener("popstate", () => { if (location.hash === lastHash) apply(false); });

/* (1) الروابط الداخلية: لو الهاش هو هو، المتصفح مش هيعمل حاجة، فنطبّقها إحنا */
document.addEventListener("click", e => {
  if (e.defaultPrevented || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest("a[href^='#']");
  if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
  const href = a.getAttribute("href");
  /* لينكات لسه ملهاش عنوان حقيقي (href="#") متوديش العميل للرئيسية */
  if (href === "#") { e.preventDefault(); return; }
  if (isProduct(href) || a.hasAttribute("data-product")) return;
  if (href !== location.hash) return; /* المتصفح هيبعت hashchange عادي */
  e.preventDefault();
  apply(true, "");
}, true);

/* (2) نراقب تغييرات التاريخ اللي بتحصل من غير hashchange */
const rawPush = history.pushState.bind(history), rawReplace = history.replaceState.bind(history);
let returning = false;
history.pushState = function (state, title, url) {
  const to = url == null ? location.hash : hashOf(url);
  /* فتح منتج من صفحة: نفتكر رجعنا منين */
  if (isProduct(to) && !isProduct(location.hash) && (state == null || typeof state === "object")) state = Object.assign({}, state, {bhFrom: location.hash});
  rawPush(state, title, url);
  lastHash = location.hash;
};
history.replaceState = function (state, title, url) {
  const cur = history.state, to = url == null ? location.hash : hashOf(url);
  if (isProduct(location.hash) && !isProduct(to)) {
    /* (3) قفل منتج اتفتح بـ pushState: نرجع خطوة لنفس الرابط بدل ما نكرّره في التاريخ */
    if (cur && typeof cur === "object" && "bhFrom" in cur && cur.bhFrom === to && !returning) {
      returning = true;
      history.back();
      setTimeout(() => { returning = false; }, 400);
      return;
    }
    /* الرابط الراجع لازم يطابق الصفحة الظاهرة */
    if (to && viewFor(to) !== view && NAV_HASH[view]) url = location.pathname + location.search + NAV_HASH[view];
  } else if (isProduct(location.hash) && isProduct(to) && cur && typeof cur === "object" && "bhFrom" in cur) {
    state = Object.assign({}, state, {bhFrom: cur.bhFrom}); /* تغيير العبوة جوه المنتج */
  }
  rawReplace(state, title, url);
  lastHash = location.hash;
};

apply(!!location.hash && !isProduct(location.hash) ? true : false);
window.bhView = () => view;
window.bhReturning = () => returning;
window.bhGo = target => {
  const h = target.startsWith("#") ? target : "#" + target;
  if (location.hash === h) apply(true, ""); else location.hash = h;
};
})();
