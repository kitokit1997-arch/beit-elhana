/* "هَنّو": كاركتر بيت الهنا. بيت صغير بسعفة نخلة، دايمًا مبسوط، وبيتحرك مع العميل.
   - بيتسحب بحرية في أي حتة في الشاشة (لمس وماوس)، ومكانه بيتحفظ في الجلسة.
   - دوسة عليه بتفتح قايمة: واتساب، ماسنجر، فيسبوك، ولعبة بيت الهنا.
   - بيرحّب في كل صفحة مرة واحدة في الجلسة، وبيشرح أي عنصر عليه data-hanno-tip.
   - window.hannoSay(text) لأي كود تاني عايز هنّو يقول حاجة.
   لو اتحطت صورة جاهزة في BH_MASCOT_IMG بتتستخدم بدل الرسمة. */
(() => {
const HIDE_KEY = "bh-mascot-hidden", POS_KEY = "bh-hanno-pos", WELCOME_KEY = "bh-hanno-welcomed", TIPS_KEY = "bh-hanno-tips";
const WA = "https://wa.me/201556099092";
/* روابط السوشيال: بناخدها من الفوتر لو اتحطت روابط حقيقية، وإلا placeholder */
const socialHref = label => {
  const a = document.querySelector(`.foot3 .social a[aria-label^="${label}"]`);
  const href = a?.getAttribute("href");
  return href && href !== "#" ? href : "";
};
const store = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let hidden = false;
try { hidden = sessionStorage.getItem(HIDE_KEY) === "1"; } catch {}
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const introOn = () => document.documentElement.classList.contains("intro-on");
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

const art = () => window.BH_MASCOT_IMG
  ? `<img class="hanno-img" src="${window.BH_MASCOT_IMG}" alt="" width="120" height="140">`
  : window.hannoSVG();

const root = document.createElement("div");
root.className = "mascot"; root.id = "mascot"; root.hidden = hidden;
root.innerHTML = `<div class="mascot-bubble" id="mascot-bubble" role="dialog" aria-label="هنّو" hidden></div>
  <button type="button" class="mascot-face" id="mascot-btn" aria-label="هنّو، مساعد بيت الهنا. اضغط لترى ما يمكنه فعله، واسحبه إلى أي مكان" aria-expanded="false" aria-controls="mascot-bubble">${art()}</button>`;
document.body.append(root);
const bubble = root.querySelector("#mascot-bubble"), btn = root.querySelector("#mascot-btn");
let timer, open = false, lastSay = 0;

/* ---------- المكان: سحب حر + تثبيت جوه الشاشة ---------- */
const FACE_W = 66, FACE_H = 80, EDGE = 8;
/* الموبايل بالعرض: هنّو صغير وثابت في العمود المحجوز (land.css بيحط مكانه)، ومكانه القديم محفوظ لما الشاشة ترجع بالطول */
const SHORT = matchMedia("(orientation: landscape) and (max-height: 500px)");
/* شريط التنقل اللي تحت (fixed، فـ offsetParent بتاعه دايمًا null) */
const navH = () => {
  const n = document.querySelector(".bottom-nav");
  if (!n || getComputedStyle(n).display === "none") return 0;
  const r = n.getBoundingClientRect();
  return r.height ? Math.max(0, innerHeight - r.top) : 0;
};
const clamp = (x, y) => ({
  x: Math.min(Math.max(EDGE, x), innerWidth - FACE_W - EDGE),
  y: Math.min(Math.max(EDGE + 56, y), innerHeight - FACE_H - EDGE - navH())
});
/* المكان الافتراضي: تحت على الشمال (آخر السطر في العربي)، فوق شريط التنقل */
const home = () => clamp(12, innerHeight - FACE_H - (navH() ? navH() + 14 : 22));
let pos = store.get(POS_KEY, null);
pos = pos && typeof pos.x === "number" ? clamp(pos.x, pos.y) : home();
function place() {
  root.style.left = pos.x + "px";
  root.style.top = pos.y + "px";
  if (SHORT.matches) { root.dataset.sx = "l"; root.dataset.sy = "b"; bubble.style.setProperty("--shift", "0px"); return; }
  /* الفقاعة بتفتح ناحية المساحة الفاضية */
  root.dataset.sx = pos.x + FACE_W / 2 < innerWidth / 2 ? "l" : "r";
  root.dataset.sy = pos.y + FACE_H / 2 < innerHeight / 2 ? "t" : "b";
  fitBubble();
}
function fitBubble() {
  if (bubble.hidden || SHORT.matches) return;
  /* بنحسب من مقاس التخطيط (offsetWidth) مش من getBoundingClientRect، عشان أنيميشن الظهور بيصغّرها */
  const bw = bubble.offsetWidth;
  const left = root.dataset.sx === "l" ? pos.x : pos.x + FACE_W - bw;
  let dx = 0;
  if (left < EDGE) dx = EDGE - left; else if (left + bw > innerWidth - EDGE) dx = innerWidth - EDGE - (left + bw);
  bubble.style.setProperty("--shift", Math.round(dx) + "px");
}
place();
/* لو كان لازق في الجنب اليمين بيفضل لازق فيه بعد تغيير المقاس، بدل ما يقف في نص الشاشة.
   والارتفاع من المكان المحفوظ (أو البداية) مش من مكان الشاشة القصيرة، وإلا بيقف فوق شريط الهدايا */
let rz, lastW = innerWidth; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => {
  if (!SHORT.matches) { const right = pos.x >= lastW - FACE_W - EDGE - 1; lastW = innerWidth; const saved = store.get(POS_KEY); pos = saved && typeof saved.y === "number" ? clamp(right ? innerWidth : pos.x, saved.y) : home(); }
  place();
}, 120); });

let drag = null, justDragged = false;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
btn.addEventListener("pointerdown", e => {
  if (e.button > 0 || SHORT.matches) return;
  drag = {id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false, raf: 0};
  /* بنمسك المؤشر من أول لمسة، عشان الصباع ما يفلتش منه وهو بيتسحب */
  try { btn.setPointerCapture(e.pointerId); } catch {}
  root.classList.remove("snapping");
});
btn.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    root.classList.add("dragging");
    close();
  }
  pos = clamp(drag.ox + dx, drag.oy + dy);
  const tilt = Math.max(-14, Math.min(14, (e.movementX || 0) * 1.5)).toFixed(1) + "deg";
  /* تحديث واحد لكل فريم: حركة ناعمة ورا الصباع */
  if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (drag) drag.raf = 0; root.style.setProperty("--tilt", tilt); place(); });
});
/* لما يسيبه: يلزق بنعومة في أقرب جنب من الشاشة */
function snapToSide() {
  const toLeft = pos.x + FACE_W / 2 < innerWidth / 2;
  const target = clamp(toLeft ? EDGE : innerWidth - FACE_W - EDGE, pos.y);
  if (target.x === pos.x && target.y === pos.y) return;
  pos = target;
  if (!reduceMotion()) root.classList.add("snapping");
  place();
  setTimeout(() => root.classList.remove("snapping"), 460);
}
const endDrag = e => {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  if (drag.moved) {
    justDragged = true; setTimeout(() => { justDragged = false; }, 0);
    if (drag.raf) cancelAnimationFrame(drag.raf);
    root.classList.remove("dragging");
    root.style.setProperty("--tilt", "0deg");
    snapToSide();
    store.set(POS_KEY, pos);
    bounce();
  }
  const id = drag.id; drag = null;
  try { btn.releasePointerCapture(id); } catch {}
};
btn.addEventListener("pointerup", endDrag);
btn.addEventListener("pointercancel", endDrag);
btn.addEventListener("lostpointercapture", endDrag);
/* الكيبورد: الأسهم بتحرّكه، Enter/Space بيفتح القايمة */
btn.addEventListener("keydown", e => {
  const step = e.shiftKey ? 48 : 16;
  const d = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[e.key];
  if (!d || SHORT.matches) return;
  e.preventDefault();
  pos = clamp(pos.x + d[0], pos.y + d[1]); place(); store.set(POS_KEY, pos);
});

/* ---------- الفقاعة ---------- */
function show(html, {menu = false, ms = 4000} = {}) {
  if (hidden) return false;
  if (open && !menu) return false;
  open = menu;
  bubble.innerHTML = html;
  bubble.classList.toggle("is-menu", menu);
  /* أي كلام (غير قايمة التواصل) بيطلع صغير تحت خالص عشان مايغطيش الصفحة */
  const note = !html.includes("m-socials");
  bubble.classList.toggle("is-note", note);
  bubble.style.bottom = note ? navH() + 22 + "px" : "";
  bubble.hidden = false; bubble.classList.remove("in"); void bubble.offsetWidth; bubble.classList.add("in");
  btn.setAttribute("aria-expanded", String(menu));
  fitBubble();
  clearTimeout(timer);
  /* بالعرض الشاشة قصيرة: حتى "كسبت هدية" بيختفي لوحده وما يفضلش فوق الزراير */
  if (!menu || (note && SHORT.matches)) timer = setTimeout(close, menu ? 6000 : ms);
  lastSay = Date.now();
  root.classList.add("talk"); setTimeout(() => root.classList.remove("talk"), 900);
  return true;
}
function close() { open = false; clearTimeout(timer); bubble.hidden = true; btn.setAttribute("aria-expanded", "false"); }
/* رسالة قصيرة: لو داس عليها يفتح القايمة */
const say = (text, ms) => show(`<button type="button" class="m-hint" data-open-menu>${esc(text)}</button>`, {ms});
window.hannoSay = (text, opts = {}) => {
  if (!text) return false;
  if (opts.force && !open) close();
  return say(text, opts.ms || 4000);
};

const ic = {
  wa: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C9 3 3.4 8.6 3.4 15.5c0 2.3.6 4.4 1.7 6.3L3 29l7.4-1.9c1.8 1 3.8 1.5 5.6 1.5 7 0 12.6-5.6 12.6-12.5S23 3 16 3zm0 2.5c5.6 0 10.1 4.4 10.1 10s-4.5 10-10.1 10c-1.8 0-3.5-.5-5-1.4l-.4-.2-4.1 1 1.1-4-.3-.4a9.9 9.9 0 0 1-1.5-5.1C5.8 9.9 10.4 5.5 16 5.5z"/></svg>`,
  ms: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5C6.6 2.5 2.5 6.4 2.5 11.6c0 2.9 1.3 5.4 3.4 7.1v3.4l3.2-1.8c.9.3 1.9.4 2.9.4 5.4 0 9.5-3.9 9.5-9.1S17.4 2.5 12 2.5zm1 12.2-2.4-2.6-4.7 2.6 5.2-5.5 2.5 2.6 4.6-2.6z"/></svg>`,
  fb: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8.5V6.8c0-.8.5-1.3 1.3-1.3H17V2.6h-2.6C11.6 2.6 10.6 4.4 10.6 7v1.5H8v3h2.6V21.4H14V11.5h2.6l.4-3z"/></svg>`
};
function link(cls, href, label, icon) {
  return href
    ? `<a class="m-soc ${cls}" href="${esc(href)}" target="_blank" rel="noopener" aria-label="${label}">${icon}<small>${label}</small></a>`
    : `<a class="m-soc ${cls}" href="#" data-todo="social-url" data-soon aria-label="${label} (قريبًا)">${icon}<small>${label}</small></a>`;
}
function menu() {
  show(`<b class="m-title">أهلًا! أنا هنّو 👋 كيف أساعدك؟</b>
    <span class="m-socials">
      ${link("m-wa", window.bhWa || WA, "واتساب", ic.wa)}
      ${link("m-ms", socialHref("ماسنجر"), "ماسنجر", ic.ms)}
      ${link("m-fb", socialHref("فيسبوك"), "فيسبوك", ic.fb)}
    </span>
    <button type="button" class="m-game" data-open-quiz><span aria-hidden="true">🎮</span>لعبة بيت الهنا</button>`, {menu: true});
  bubble.querySelector("a,button")?.focus({preventScroll: true});
}
btn.addEventListener("click", e => {
  e.stopPropagation();
  if (justDragged) return;
  open ? close() : menu(); bounce();
});
bubble.addEventListener("click", e => {
  e.stopPropagation();
  if (e.target.closest("[data-open-menu]")) return menu();
  if (e.target.closest("[data-soon]")) { e.preventDefault(); close(); say("ستُضاف هذه الصفحة قريبًا، تواصل معنا عبر واتساب حتى تجهز 💬"); return; }
  if (e.target.closest("[data-mascot-hide]")) { hidden = true; root.hidden = true; try { sessionStorage.setItem(HIDE_KEY, "1"); } catch {} return; }
  if (e.target.closest("[data-open-cart]")) { close(); typeof openCart === "function" && openCart(); return; }
  /* stopPropagation فوق بيمنع هاندلر quiz.js العام، فبنفتح اللعبة هنا مباشرة */
  if (e.target.closest("[data-open-quiz]")) { e.preventDefault(); close(); window.openQuiz?.(); return; }
  const a = e.target.closest("a,button");
  if (a) {
    /* stopPropagation بيمنع الراوتر يشوف الروابط الداخلية، فبنوصّلها له */
    const href = a.getAttribute("href");
    if (href && href.startsWith("#") && href.length > 1 && window.bhGo) { e.preventDefault(); window.bhGo(href); }
    close();
  }
});
/* دوسة برّه الرسالة تقفلها */
document.addEventListener("pointerdown", e => { if (!bubble.hidden && !root.contains(e.target)) close(); });
addEventListener("keydown", e => { if (e.key === "Escape" && !bubble.hidden) { const m = open; close(); if (m) btn.focus(); } });

function bounce(kind = "hop") { root.classList.remove("hop", "cheer"); void root.offsetWidth; root.classList.add(kind); }

/* بيمشي مع العميل: بيميل في اتجاه السكرول ويرجع بمرونة */
let lastY = scrollY, idle;
addEventListener("scroll", () => {
  const dy = scrollY - lastY; lastY = scrollY;
  if (reduce || !dy || drag) return;
  root.style.setProperty("--tilt", Math.max(-10, Math.min(10, dy / 5)).toFixed(1) + "deg");
  root.style.setProperty("--look", (dy > 0 ? 2.5 : -2.5) + "px");
  root.classList.add("walk");
  clearTimeout(idle);
  idle = setTimeout(() => { root.classList.remove("walk"); root.style.setProperty("--tilt", "0deg"); root.style.setProperty("--look", "0px"); }, 220);
}, {passive: true});

/* ---------- ترحيب لكل صفحة (مرة في الجلسة) ---------- */
const WELCOME = {
  home: "أهلًا بك! أنا هنّو، مساعدك الذكي في بيت الهنا 👋",
  shop: "جرّب المتسوّق السريع، أو اضغط + على أي منتج ليُضاف إلى السلة فورًا 🛒",
  offers: "كلما كبر طلبك كسبت هدية: 500 و1000 و2000 ج.م. 🎁",
  recipes: "اختر وصفة، وأضف كل مكوّناتها إلى السلة بضغطة واحدة 🍯",
  about: "هذه حكايتنا. وإذا أردت التواصل معنا، فاضغط عليّ وستجد واتساب 💬"
};
const welcomed = new Set(store.get(WELCOME_KEY, []));
let welcomeT;
function welcome(view) {
  clearTimeout(welcomeT);
  if (!WELCOME[view] || welcomed.has(view)) return;
  welcomeT = setTimeout(() => {
    if (window.bhView && window.bhView() !== view) return;
    if (open) return;
    close();
    if (say(WELCOME[view], 4200)) { welcomed.add(view); store.set(WELCOME_KEY, [...welcomed]); }
  }, 450);
}
document.addEventListener("bh:view", e => welcome(e.detail.view));
setTimeout(() => welcome(window.bhView ? window.bhView() : "home"), introOn() ? 5200 : 1200);

/* ---------- تلميحات حسب العنصر: data-hanno-tip ---------- */
const tipsSeen = new Set(store.get(TIPS_KEY, []));
const tipOf = el => el.getAttribute("data-hanno-tip");
function tipOnce(el) {
  const t = tipOf(el);
  if (!t || tipsSeen.has(t) || open || !bubble.hidden || Date.now() - lastSay < 5000) return;
  if (say(t, 4200)) { tipsSeen.add(t); store.set(TIPS_KEY, [...tipsSeen]); }
}
const tipIO = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
  for (const en of entries) if (en.isIntersecting && en.target.offsetParent !== null) tipOnce(en.target);
}, {threshold: .5}) : null;
const watched = new WeakSet();
const scan = () => document.querySelectorAll("[data-hanno-tip]").forEach(el => { if (!watched.has(el) && tipIO) { watched.add(el); tipIO.observe(el); } });
setTimeout(() => { scan(); new MutationObserver(() => { clearTimeout(scan.t); scan.t = setTimeout(scan, 200); }).observe(document.body, {childList: true, subtree: true}); }, introOn() ? 6000 : 1800);
/* زرار مساعدة صغير (.hanno-help أو data-hanno-help) جوه/جنب عنصر عليه data-hanno-tip */
document.addEventListener("click", e => {
  const trig = e.target.closest("[data-hanno-help], .hanno-help");
  if (!trig) return;
  const host = trig.hasAttribute("data-hanno-tip") ? trig : trig.closest("[data-hanno-tip]");
  const t = trig.getAttribute("data-hanno-help") || (host && tipOf(host));
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  close(); say(t, 5000); bounce();
});

/* ---------- مزاج حسب السلة والهدايا ---------- */
function setMood(subtotal) {
  root.dataset.mood = subtotal >= 2000 ? "won" : subtotal >= 500 ? "happy" : "calm";
}
document.addEventListener("bh:cart", e => { setMood(e.detail.subtotal); bounce(); });
document.addEventListener("bh:gift", e => {
  bounce("cheer");
  show(`<b class="m-title">${e.detail.final ? "لقد كسبت معنا! 🎉" : "كسبت هدية! 🎁"}</b><span class="m-actions"><a href="#gift-picker" data-goto-gift><span>🎁</span>اختر هديتك</a></span>`, {menu: true});
});
document.addEventListener("bh:quiz", e => {
  const s = e.detail.state;
  if (s === "right") bounce("cheer"); else if (s === "won") { bounce("cheer"); say("مبروك! هديتك في الطريق إليك 🎁"); }
});
setMood(typeof currentLines === "function" ? currentLines().reduce((s, l) => s + l.price * l.quantity, 0) : 0);
})();
