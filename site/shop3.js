/* صفحة المنتجات (تعديلات المالك ٣): شريط أقسام لاصق + كروت بأحجام + دوسة الكارت بتفتح صفحة المنتج. */
(() => {
const grid = document.getElementById("products");
const bar = document.getElementById("filters");
const header = document.querySelector("header");
if (!grid || !bar) return;

/* ارتفاع الهيدر عشان الشريط يلزق تحته بالظبط */
/* بنحسب كمان أي جزء من الهيدر نازل تحته (زي شريط الروابط على الشاشات الكبيرة) */
const headerBottom = () => {
  if (!header) return 0;
  const top = header.getBoundingClientRect().top;
  let bottom = header.getBoundingClientRect().bottom;
  header.querySelectorAll("nav").forEach(nav => {
    if (!nav.offsetParent && getComputedStyle(nav).position !== "fixed") return;
    const r = nav.getBoundingClientRect();
    if (r.height) bottom = Math.max(bottom, r.bottom);
  });
  return Math.round(bottom - top);
};
const setHeader = () => document.documentElement.style.setProperty("--hdr-h", headerBottom() + "px");
setHeader();
window.addEventListener("resize", setHeader, {passive: true});
if (header && "ResizeObserver" in window) new ResizeObserver(setHeader).observe(header);

/* القسم الحالي متعلّم من أول ما الصفحة تفتح */
const markAll = () => {
  if (!bar.querySelector('[aria-pressed="true"]')) bar.querySelector('[data-filter="all"]')?.setAttribute("aria-pressed", "true");
};
markAll();

/* الشريط لاصق؟ نضيف ظل خفيف */
const sentinel = document.createElement("div");
sentinel.className = "cat-sentinel";
sentinel.setAttribute("aria-hidden", "true");
bar.before(sentinel);
if ("IntersectionObserver" in window) {
  /* ارتفاع الهيدر بيتغيّر مع لفّ الشاشة، فالمراقب بيتعمل من جديد */
  let io, seen = -1;
  const watch = () => {
    const h = headerBottom();
    if (h === seen) return;
    seen = h; io?.disconnect();
    io = new IntersectionObserver(([entry]) => bar.classList.toggle("is-stuck", !entry.isIntersecting && entry.boundingClientRect.top < 200),
      {rootMargin: `-${h + 1}px 0px 0px 0px`});
    io.observe(sentinel);
  };
  watch();
  window.addEventListener("resize", watch, {passive: true});
}

/* اختيار قسم وانت نازل في النتايج (من الشريط أو "عرض الكل" في صف القسم): نرجع لأول النتايج تحت الشريط */
const toResults = event => {
  if (!event.target.closest("[data-filter]")) return;
  requestAnimationFrame(() => {
    const hdr = headerBottom();
    const top = grid.getBoundingClientRect().top;
    const limit = hdr + bar.offsetHeight + 12;
    if (top < limit) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({top: window.scrollY + top - limit, behavior: reduce ? "auto" : "smooth"});
    }
  });
};
bar.addEventListener("click", toResults);
grid.addEventListener("click", toResults);

/* صفوف الأقسام: كل قسم صف بيتسحب، وأسهم على الكمبيوتر بتتقفل في الأطراف */
const syncRow = track => {
  const wrap = track.closest(".pc-row-wrap");
  if (!wrap) return;
  const max = track.scrollWidth - track.clientWidth, pos = Math.abs(track.scrollLeft);
  wrap.querySelector(".pc-prev").disabled = pos < 4;
  wrap.querySelector(".pc-next").disabled = max - pos < 4;
  wrap.classList.toggle("pc-static", max < 4);
};
const syncRows = () => grid.querySelectorAll(".pc-track").forEach(syncRow);
grid.addEventListener("scroll", event => { if (event.target.classList?.contains("pc-track")) syncRow(event.target); }, {capture: true, passive: true});
window.addEventListener("resize", syncRows, {passive: true});
window.addEventListener("hashchange", () => requestAnimationFrame(syncRows));
if ("MutationObserver" in window) new MutationObserver(() => requestAnimationFrame(syncRows)).observe(grid, {childList: true});
requestAnimationFrame(syncRows);
grid.addEventListener("click", event => {
  const arrow = event.target.closest("[data-pcr]");
  if (!arrow) return;
  const track = arrow.closest(".pc-row-wrap").querySelector(".pc-track");
  const card = track.querySelector(".pc3");
  const step = card ? (card.getBoundingClientRect().width + 12) * Math.max(1, Math.floor(track.clientWidth / (card.getBoundingClientRect().width + 12))) : track.clientWidth * .8;
  /* RTL: "التالي" يعني نروح ناحية الشمال (scrollLeft بالسالب) */
  track.scrollBy({left: -Number(arrow.dataset.pcr) * step, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
});

/* أزرار الأحجام: السعر والصورة والرابط وزر السلة بيتغيّروا */
grid.addEventListener("click", event => {
  const pill = event.target.closest(".pc3-pill");
  if (pill) {
    const card = pill.closest(".pc3");
    card.querySelectorAll(".pc3-pill").forEach(p => p.setAttribute("aria-pressed", String(p === pill)));
    const {pcSku, pcPrice, pcImg, pcHref, pcLabel} = pill.dataset;
    const priceEl = card.querySelector(".pc3-price");
    priceEl.textContent = pcPrice;
    priceEl.classList.remove("tick"); void priceEl.offsetWidth; priceEl.classList.add("tick");
    const link = card.querySelector(".pc3-photo");
    link.setAttribute("href", pcHref);
    const name = link.getAttribute("aria-label").split("،")[0];
    link.setAttribute("aria-label", name + "، " + pcLabel);
    const img = link.querySelector("img");
    if (pcImg && img) {
      if (pcImg.startsWith("https:")) { img.removeAttribute("srcset"); img.src = pcImg; }
      else {
        img.srcset = `assets/s/${pcImg}.webp 224w, assets/t/${pcImg}.webp 360w, assets/m/${pcImg}.webp 720w`;
        img.src = `assets/t/${pcImg}.webp`;
      }
    }
    const add = card.querySelector(".pc3-add");
    add.dataset.addCard = pcSku;
    add.setAttribute("aria-label", "أضف " + name + " " + pcLabel + " إلى السلة");
    return;
  }
  const add = event.target.closest(".pc3-add");
  if (add) {
    /* الإضافة نفسها في shop.js (data-add-card)، هنا بس تأكيد بصري */
    add.classList.remove("done"); void add.offsetWidth; add.classList.add("done");
    const label = add.querySelector("span");
    label.textContent = "أُضيف ✓";
    clearTimeout(add._t);
    add._t = setTimeout(() => { add.classList.remove("done"); label.textContent = "أضف إلى السلة"; }, 1400);
    return;
  }
  /* أي دوسة على الكارت نفسه (مش الأزرار) بتفتح صفحة المنتج */
  const card = event.target.closest(".pc3");
  if (card && !event.target.closest("a, button")) card.querySelector(".pc3-photo").click();
});

/* صفحة العروض: كل صف عروض بيتسحب، وأسهم على الكمبيوتر */
const offers = document.getElementById("offer-grid");
if (offers) {
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sync = row => {
    const wrap = row.closest(".oc-wrap");
    const max = row.scrollWidth - row.clientWidth, pos = Math.abs(row.scrollLeft);
    wrap.querySelector(".oc-prev").disabled = pos < 4;
    wrap.querySelector(".oc-next").disabled = max - pos < 4;
    wrap.classList.toggle("oc-static", max < 4);
  };
  const rows = () => offers.querySelectorAll(".oc-row");
  rows().forEach(row => { row.addEventListener("scroll", () => sync(row), {passive: true}); requestAnimationFrame(() => sync(row)); });
  window.addEventListener("resize", () => rows().forEach(sync), {passive: true});
  window.addEventListener("hashchange", () => requestAnimationFrame(() => rows().forEach(sync)));
  offers.addEventListener("click", event => {
    const arrow = event.target.closest("[data-oc]");
    if (!arrow) return;
    const row = arrow.closest(".oc-wrap").querySelector(".oc-row");
    const card = row.querySelector(".oc-card");
    const step = (card ? card.getBoundingClientRect().width + 14 : row.clientWidth * .8);
    /* RTL: "التالي" يعني نروح ناحية الشمال (scrollLeft بالسالب) */
    row.scrollBy({left: -Number(arrow.dataset.oc) * step, behavior: reduce() ? "auto" : "smooth"});
  });
}
})();
