/* حركة انسيابية للموقع كله:
   - انتقال ناعم بين الصفحات (لما body[data-view] يتغيّر)
   - ظهور هادي للأقسام والكروت أول مرة تدخل الشاشة (.rv / .rv-in)
   - window.bhFlyToCart(el): نقطة/صورة صغيرة بتطير من العنصر للسلة اللي فوق، والعداد بينط
   - window.bhLatinDigits(str): أي أرقام عربية (٠-٩ أو ۰-۹) تبقى 0-9
   كل ده بيقف لو المستخدم مفعّل "تقليل الحركة". */
(() => {
const html = document.documentElement;
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- الأرقام: 0-9 في كل حتة ---------- */
const AR = /[٠-٩۰-۹]/, AR_G = /[٠-٩۰-۹]/g;
const latin = s => String(s ?? "").replace(AR_G, d => { const c = d.charCodeAt(0); return String(c - (c >= 0x06F0 ? 0x06F0 : 0x0660)); });
window.bhLatinDigits = latin;
/* شبكة أمان: أي نص بيظهر بأرقام عربية بيتحوّل (مش بنلمس الإدخال، السكريبتات، ولا روابط التليفون) */
const SKIP = "script,style,textarea,input,select,option,code,pre,[data-keep-digits],a[href^='tel:']";
function fixNode(n) {
  if (n.nodeType === 3) {
    if (AR.test(n.data)) { const p = n.parentElement; if (!p || !p.closest(SKIP)) n.data = latin(n.data); }
    return;
  }
  if (n.nodeType !== 1 || n.matches(SKIP)) return;
  for (const attr of ["placeholder", "aria-label", "title"]) {
    const v = n.getAttribute(attr);
    if (v && AR.test(v)) n.setAttribute(attr, latin(v));
  }
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let c;
  while ((c = w.nextNode())) {
    if (c.nodeType === 1) {
      if (c.matches(SKIP)) continue;
      for (const attr of ["placeholder", "aria-label", "title"]) {
        const v = c.getAttribute(attr);
        if (v && AR.test(v)) c.setAttribute(attr, latin(v));
      }
    } else if (AR.test(c.data)) {
      if (!c.parentElement?.closest(SKIP)) c.data = latin(c.data);
    }
  }
}
let pending = new Set(), raf = 0;
const flush = () => { raf = 0; const list = [...pending]; pending.clear(); list.forEach(n => n.isConnected && fixNode(n)); };
const digitsMO = new MutationObserver(muts => {
  for (const m of muts) {
    if (m.type === "characterData") pending.add(m.target);
    else if (m.type === "attributes") pending.add(m.target);
    else m.addedNodes.forEach(n => pending.add(n));
  }
  if (pending.size && !raf) raf = requestAnimationFrame(flush);
});
function startDigits() {
  fixNode(document.body);
  digitsMO.observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "aria-label", "title"]});
}

/* ---------- انتقال الصفحات ---------- */
let lastView = null;
function viewEnter() {
  const main = document.querySelector("main");
  if (!main || reduce()) return;
  main.classList.remove("view-enter"); void main.offsetWidth; main.classList.add("view-enter");
  clearTimeout(viewEnter.t);
  viewEnter.t = setTimeout(() => main.classList.remove("view-enter"), 420);
}
const viewMO = new MutationObserver(() => {
  const v = document.body.dataset.view;
  if (v === lastView) return;
  const first = lastView === null; lastView = v;
  if (!first) viewEnter();
  requestAnimationFrame(scanReveal);
});

/* ---------- ظهور عند التمرير ---------- */
const CARD_GRIDS = ".product-grid,.rx-grid,.plist,.offer-stack,.ab-pair,.ab-founders,.qs-grid,.featured-grid";
const revealIO = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
  let i = 0;
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    const el = en.target;
    revealIO.unobserve(el);
    el.style.setProperty("--rv-d", Math.min(i++, 5) * 60 + "ms");
    el.classList.add("rv-in");
    setTimeout(() => { el.classList.remove("rv", "rv-in"); el.style.removeProperty("--rv-d"); }, 900);
  }
}, {rootMargin: "0px 0px -8% 0px", threshold: .08}) : null;
const done = new WeakSet();
function scanReveal() {
  if (!revealIO || reduce() || html.classList.contains("intro-on")) return;
  const vh = innerHeight;
  const els = [...document.querySelectorAll("main>section"), ...document.querySelectorAll(CARD_GRIDS.split(",").map(s => s + ">*").join(","))];
  for (const el of els) {
    if (done.has(el) || el.offsetParent === null) continue;
    const r = el.getBoundingClientRect();
    if (!r.height) continue;
    done.add(el);
    if (r.top < vh * .92) continue; /* ظاهر خلاص: يفضل زي ما هو من غير وميض */
    el.classList.add("rv");
    revealIO.observe(el);
  }
}
let scanT;
const scanSoon = () => { clearTimeout(scanT); scanT = setTimeout(scanReveal, 120); };
const gridMO = new MutationObserver(scanSoon);

/* ---------- طيران للسلة ---------- */
window.bhFlyToCart = (fromEl, opts = {}) => {
  const cart = document.getElementById("open-cart");
  const bump = () => {
    if (!cart) return;
    cart.classList.remove("bump"); void cart.offsetWidth; cart.classList.add("bump");
    setTimeout(() => cart.classList.remove("bump"), 500);
  };
  if (!cart || !fromEl || !fromEl.getBoundingClientRect || reduce()) { bump(); return Promise.resolve(); }
  const a = fromEl.getBoundingClientRect(), b = cart.getBoundingClientRect();
  if (!a.width && !a.height) { bump(); return Promise.resolve(); }
  const img = opts.img === false ? null : (fromEl.matches("img") ? fromEl : fromEl.querySelector("img"));
  const ghost = document.createElement("div");
  ghost.className = "bh-fly" + (img ? " bh-fly-img" : "");
  ghost.setAttribute("aria-hidden", "true");
  if (img && img.currentSrc) ghost.style.backgroundImage = `url("${img.currentSrc}")`;
  const size = img ? 44 : 16;
  const sx = a.left + a.width / 2 - size / 2, sy = a.top + a.height / 2 - size / 2;
  const ex = b.left + b.width / 2 - size / 2, ey = b.top + b.height / 2 - size / 2;
  ghost.style.left = sx + "px"; ghost.style.top = sy + "px";
  document.body.append(ghost);
  const dx = ex - sx, dy = ey - sy, lift = Math.min(120, Math.abs(dx) * .35 + 40);
  const anim = ghost.animate([
    {transform: "translate(0,0) scale(1)", opacity: 1},
    {transform: `translate(${dx * .45}px, ${dy * .45 - lift}px) scale(.9)`, opacity: 1, offset: .5},
    {transform: `translate(${dx}px, ${dy}px) scale(.35)`, opacity: .6}
  ], {duration: 440, easing: "cubic-bezier(.45,0,.2,1)"});
  return anim.finished.catch(() => {}).then(() => { ghost.remove(); bump(); });
};

function init() {
  startDigits();
  lastView = document.body.dataset.view || null;
  viewMO.observe(document.body, {attributes: true, attributeFilter: ["data-view"]});
  document.querySelectorAll(CARD_GRIDS).forEach(g => gridMO.observe(g, {childList: true}));
  /* بعد المقدمة (لو فيه) */
  const go = () => scanReveal();
  if (html.classList.contains("intro-on")) {
    const mo = new MutationObserver(() => { if (!html.classList.contains("intro-on")) { mo.disconnect(); setTimeout(go, 900); } });
    mo.observe(html, {attributes: true, attributeFilter: ["class"]});
  } else setTimeout(go, 60);
  addEventListener("load", scanSoon, {once: true});
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once: true}); else init();
})();
