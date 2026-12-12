/* وصفات بيت الهنا: صفحة الوصفات + نافذة الوصفة + "بيدخل في وصفات" جوه صفحة المنتج.
   كل الأرقام هنا أرقام إنجليزية 0-9. */
(() => {
if (typeof recipes === "undefined" || typeof variants === "undefined") return;
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* أرقام إنجليزية في كل مكان (لو motion.js موجود نستخدمه، وإلا نحوّل هنا) */
const latin = s => {
  const out = window.bhLatinDigits?.(String(s));
  return typeof out === "string" ? out : String(s).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
};
const price = v => latin(money(v));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const resolve = key => {
  const v = variants.get(key);
  if (v) return {key, product: v.product, option: v.option};
  const product = catalog.get(key);
  if (!product) return null;
  const option = product.options[0];
  return {key: skuFor(product, option), product, option};
};
const cleanTime = t => latin(String(t || "").replace(/\.$/, ""));
const recipeCount = n => n === 1 ? "وصفة واحدة" : n === 2 ? "وصفتين" : n + (n <= 10 ? " وصفات" : " وصفة");
const prodCount = n => n === 1 ? "منتج واحد" : n === 2 ? "منتجين" : n + " منتجات";
const byId = new Map(recipes.map(r => [r.id, r]));
const catLabel = new Map(recipeCategories);

/* المنتج + الوصفات اللي بيدخل فيها */
window.recipesFor = productId => recipes.filter(r => r.products.some(k => resolve(k)?.product.id === productId));
window.recipeStrip = productId => {
  const all = window.recipesFor(productId), list = all.slice(0, 4);
  if (!list.length) return "";
  return `<section class="pp-rx" aria-labelledby="pp-rx-title"><h3 id="pp-rx-title">بيدخل في ${recipeCount(all.length)}</h3>
    <div class="pp-rx-grid">${list.map(r => `<button type="button" class="pp-rx-card" data-recipe="${r.id}"><img src="${r.photo}" alt="" loading="lazy" width="320" height="200"><span><b>${esc(r.title)}</b><small>⏱ ${esc(cleanTime(r.time))}</small></span></button>`).join("")}</div></section>`;
};

/* الوصفات المحفوظة */
const SAVED_KEY = "bh-saved-recipes";
const loadSaved = () => { try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); return new Set(Array.isArray(v) ? v.filter(id => byId.has(id)) : []); } catch { return new Set(); } };
let saved = loadSaved();
const persistSaved = () => { try { localStorage.setItem(SAVED_KEY, JSON.stringify([...saved])); } catch {} };
const recipeUrl = id => location.origin + location.pathname + "#recipe=" + encodeURIComponent(id);
let rerenderPage = () => {};

const card = (r, i) => `
  <button type="button" class="rx-card${saved.has(r.id) ? " is-saved" : ""}" data-recipe="${r.id}" style="--i:${Math.min(i, 8)}">
    <img src="${r.photo}" alt="" loading="lazy" width="320" height="240">
    <span class="rx-body"><b>${esc(r.title)}</b><small>⏱ ${esc(cleanTime(r.time))} · ${prodCount(r.products.length)} من عندنا</small></span>
  </button>`;
const arrow = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

/* الصفحة */
const page = document.getElementById("recipes");
if (page) {
  const chips = page.querySelector(".rx-cats"), grid = page.querySelector(".rx-grid");
  const lead = page.querySelector(".rx-lead");
  if (lead) lead.textContent = latin(lead.textContent);
  let cat = "all";
  chips.innerHTML = recipeCategories.map(([id, label]) => `<button type="button" data-rx-cat="${id}" aria-pressed="${id === cat}">${esc(id === "all" ? "عرض الكل" : label)}</button>`).join("")
    + `<button type="button" class="rx-saved-chip" data-rx-cat="saved" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4.2-6 4.2z"/></svg>الوصفات المحفوظة <span class="rx-saved-n"></span></button>`;
  const render = () => {
    const n = chips.querySelector(".rx-saved-n");
    if (n) n.textContent = saved.size ? "(" + saved.size + ")" : "";
    grid.classList.toggle("is-rows", cat === "all");
    if (cat === "all") {
      /* كل قسم في صف أفقي بيتسحب يمين وشمال */
      grid.innerHTML = recipeCategories.filter(([id]) => id !== "all").map(([id, label]) => {
        const list = recipes.filter(r => r.cat === id);
        if (!list.length) return "";
        return `<section class="rx-row" aria-labelledby="rx-row-${id}">
          <div class="rx-row-head"><h3 id="rx-row-${id}">${esc(label)}</h3><small>${recipeCount(list.length)}</small>
            <button type="button" class="rx-more" data-rx-cat-go="${id}">عرض القسم</button>
            <span class="rx-arrows"><button type="button" class="rx-arr" data-rx-dir="-1" aria-label="اللي قبله">${arrow("M9 5l7 7-7 7")}</button><button type="button" class="rx-arr" data-rx-dir="1" aria-label="اللي بعده">${arrow("M15 5l-7 7 7 7")}</button></span></div>
          <div class="rx-track" tabindex="0" role="region" aria-label="${esc(label)}، اسحب يمين وشمال">${list.map(card).join("")}</div>
        </section>`;
      }).join("");
      grid.querySelectorAll(".rx-track").forEach(syncArrows);
      return;
    }
    const list = recipes.filter(r => cat === "saved" ? saved.has(r.id) : r.cat === cat);
    if (cat === "saved" && !list.length) { grid.innerHTML = `<p class="rx-empty">لسه مفيش وصفات محفوظة. افتح أي وصفة ودوس «حفظ» عشان ترجعلها هنا.</p>`; return; }
    grid.innerHTML = `<p class="rx-count">${recipeCount(list.length)}</p>` + list.map(card).join("");
  };
  /* أسهم الصف على الكمبيوتر: في RTL الـscrollLeft بيبقى سالب */
  function syncArrows(track) {
    const row = track.closest(".rx-row"); if (!row) return;
    const max = track.scrollWidth - track.clientWidth, pos = Math.abs(track.scrollLeft);
    const [prev, next] = row.querySelectorAll(".rx-arr");
    prev.disabled = pos < 4; next.disabled = pos > max - 4;
  }
  grid.addEventListener("scroll", e => { if (e.target.classList?.contains("rx-track")) syncArrows(e.target); }, true);
  addEventListener("resize", () => grid.querySelectorAll(".rx-track").forEach(syncArrows));
  const selectCat = id => {
    cat = id;
    chips.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.rxCat === id)));
    chips.querySelector(`[data-rx-cat="${id}"]`)?.scrollIntoView({block: "nearest", inline: "center", behavior: reduceMotion() ? "auto" : "smooth"});
    render();
    /* نرجع لأول النتايج لو المستخدم كان نازل تحت */
    const top = grid.getBoundingClientRect().top - chips.offsetHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) || headerH());
    if (top < 0) scrollBy({top: top - 8, behavior: reduceMotion() ? "auto" : "smooth"});
  };
  chips.addEventListener("click", e => { const b = e.target.closest("[data-rx-cat]"); if (b) selectCat(b.dataset.rxCat); });
  grid.addEventListener("click", e => {
    const go = e.target.closest("[data-rx-cat-go]");
    if (go) return selectCat(go.dataset.rxCatGo);
    const a = e.target.closest("[data-rx-dir]");
    if (a) {
      const track = a.closest(".rx-row").querySelector(".rx-track");
      const rtl = getComputedStyle(track).direction === "rtl";
      track.scrollBy({left: Number(a.dataset.rxDir) * (rtl ? -1 : 1) * track.clientWidth * .85, behavior: reduceMotion() ? "auto" : "smooth"});
    }
  });
  render();
  rerenderPage = render;
  /* وصفات كبيرة في الرئيسية: كارت صورة بعرض الشاشة تقريبًا */
  const teaser = document.getElementById("rx-teaser");
  const pick = [...recipeCategories.filter(([id]) => id !== "all").map(([id]) => recipes.find(r => r.cat === id)).filter(Boolean), ...recipes].filter((r, i, a) => a.indexOf(r) === i).slice(0, 6);
  if (teaser) teaser.innerHTML = pick.map(r => `<button type="button" class="rxb-card" data-recipe="${r.id}">
    <img src="${r.photo}" alt="" loading="lazy" width="640" height="480">
    <span class="rxb-txt"><b>${esc(r.title)}</b><small>⏱ ${esc(cleanTime(r.time))} · ${prodCount(r.products.length)} من عندنا</small></span>
    <span class="rxb-go" aria-hidden="true">شوف الوصفة</span></button>`).join("");
}
function headerH() { return document.querySelector("body>header")?.offsetHeight || 0; }
/* الفلتر يفضل ثابت تحت الهيدر: نقيس الهيدر + شريط الروابط اللي بيتدلّى منه على الكمبيوتر */
const setStickyTop = () => {
  const h = document.querySelector("body>header");
  if (!h || !page) return;
  const top = h.getBoundingClientRect().top;
  let bottom = h.getBoundingClientRect().bottom;
  const nav = h.querySelector(".top-links");
  if (nav && getComputedStyle(nav).display !== "none" && getComputedStyle(nav).position === "absolute") bottom = Math.max(bottom, nav.getBoundingClientRect().bottom + 4);
  page.style.setProperty("--rx-sticky-top", Math.round(bottom - top) + "px");
};
setStickyTop(); addEventListener("resize", setStickyTop); addEventListener("load", setStickyTop);
window.addEventListener("hashchange", () => requestAnimationFrame(setStickyTop));
/* نافذة الوصفة */
const dlg = document.createElement("dialog");
dlg.className = "rx-dialog"; dlg.setAttribute("aria-labelledby", "rx-title");
document.body.append(dlg);
let skipHistory = false; /* نقفل من غير ما نرجع في الـhistory (لما نفتح منتج) */

function openRecipe(id, {push = true} = {}) {
  const r = byId.get(id); if (!r) return;
  const items = r.products.map(resolve).filter(Boolean);
  dlg.innerHTML = `<div class="rx-sheet">
    <div class="rx-grab" aria-hidden="true"><span class="rx-handle"></span></div>
    <button type="button" class="rx-x" aria-label="إغلاق الوصفة" data-rx-close>✕</button>
    <div class="rx-scroll">
    <div class="rx-hero-wrap"><img class="rx-hero" src="${r.photo}" alt="" width="640" height="480"></div>
    <div class="rx-in">
      <p class="rx-kicker">${esc(catLabel.get(r.cat) || "")}</p>
      <h2 id="rx-title">${esc(r.title)}</h2>
      <p class="rx-meta">⏱ ${esc(cleanTime(r.time))} · ${prodCount(items.length)} من بيت الهنا</p>
      <div class="rx-actions">
        <button type="button" class="rx-act rx-save" data-rx-save="${r.id}" aria-pressed="${saved.has(r.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4.2-6 4.2z"/></svg><span>${saved.has(r.id) ? "محفوظة" : "حفظ"}</span></button>
        <button type="button" class="rx-act rx-share" data-rx-share="${r.id}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/></svg><span>مشاركة</span></button>
      </div>
      ${items.length ? `<h3>منتجات الوصفة من عندنا</h3>
      <div class="rx-prods">${items.map(it => `<div class="rx-pcard">
          <button type="button" class="rx-pcard-open" data-rx-open="${it.key}" aria-label="افتح ${esc(it.product.name)}">
            ${photo(imageOf(it.key) ?? it.product.image, "rx-pcard-ph")}
            <b>${esc(it.product.name)}</b>
            <small><span>${esc(latin(it.option[0]))}</span> <bdi>${price(it.option[1])}</bdi></small>
          </button>
          <button type="button" class="rx-plus" data-rx-plus="${it.key}" aria-label="ضيف ${esc(it.product.name)} للسلة"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
        </div>`).join("")}</div>` : ""}
      <h3>المكونات</h3>
      <ul class="rx-ings">${r.ings.map(i => {
        const it = i.sku ? resolve(i.sku) : null;
        return `<li>${esc(cleanTime(i.t))}${it ? ` <button type="button" class="rx-prod" data-rx-open="${it.key}">من بيت الهنا: ${esc(it.product.name)}</button>` : ""}</li>`;
      }).join("")}</ul>
      <h3>الطريقة</h3>
      <p class="rx-method">${esc(latin(r.method))}</p>
      ${items.length ? `<div class="rx-buy"><button type="button" class="cta-honey" data-rx-add="${items.map(it => it.key).join(",")}">ضيف كل المكونات للسلة <bdi>${price(items.reduce((s, it) => s + it.option[1], 0))}</bdi></button></div>` : ""}
    </div></div></div>`;
  setState("partial");
  if (!dlg.open) {
    dlg.showModal();
    if (push) history.pushState({bhRecipe: id, y: scrollY}, "", location.href.replace(/#recipe=.*$/, "#recipes"));
  } else if (push && history.state?.bhRecipe) {
    history.replaceState({...history.state, bhRecipe: id}, "", location.href);
  }
  dlg.querySelector(".rx-scroll").scrollTop = 0;
  dlg.querySelector(".rx-x").focus({preventScroll: true});
}

/* قفل بأنيميشن نزول */
function closeSheet() {
  if (!dlg.open || dlg.classList.contains("is-closing")) return;
  const sheet = dlg.querySelector(".rx-sheet");
  if (reduceMotion() || !sheet) return dlg.close();
  dlg.classList.add("is-closing");
  sheet.style.transition = "transform 260ms cubic-bezier(.4,0,1,1), opacity 260ms";
  sheet.style.transform = "translateY(105%)";
  let done = false;
  const fin = () => { if (done) return; done = true; dlg.close(); };
  sheet.addEventListener("transitionend", fin, {once: true});
  setTimeout(fin, 320);
}
dlg.addEventListener("cancel", e => { e.preventDefault(); closeSheet(); });
dlg.addEventListener("close", () => {
  dlg.classList.remove("is-closing", "is-expanded");
  if (skipHistory) { skipHistory = false; return; }
  if (history.state?.bhRecipe) history.back();
  else if (/^#recipe=/.test(location.hash)) location.replace("#recipes");
});
/* زرار الرجوع في الموبايل/المتصفح بيقفل الوصفة ويرجعك لنفس مكانك */
window.addEventListener("popstate", e => {
  const st = e.state;
  if (st?.bhRecipe) {
    fromRecipe = false;
    if (!dlg.open) {
      openRecipe(st.bhRecipe, {push: false});
      if (typeof st.y === "number") requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({top: st.y, behavior: "auto"})));
    }
  } else if (dlg.open) {
    skipHistory = true;
    dlg.close();
  }
});

/* السحب: لفوق = الوصفة تكبر بالطول كله والصورة تبان كاملة، لتحت = تصغر، وسحبة كمان = تقفل */
function setState(s) { dlg.classList.toggle("is-expanded", s === "expanded"); }
(() => {
  let startY = 0, dy = 0, dragging = false, pid = null, sheet = null;
  dlg.addEventListener("pointerdown", e => {
    const zone = e.target.closest(".rx-grab, .rx-hero-wrap");
    if (!zone || e.button > 0 || e.target.closest("button")) return;
    /* الصورة جوه الجزء اللي بيسكرول: نسحب بيها بس لو احنا في أول المحتوى */
    if (zone.classList.contains("rx-hero-wrap") && dlg.querySelector(".rx-scroll").scrollTop > 4) return;
    sheet = dlg.querySelector(".rx-sheet");
    dragging = true; startY = e.clientY; dy = 0; pid = e.pointerId;
    try { zone.setPointerCapture(pid); } catch {}
    sheet.style.transition = "none";
  });
  dlg.addEventListener("pointermove", e => {
    if (!dragging || e.pointerId !== pid) return;
    dy = e.clientY - startY;
    /* لتحت: الشيت بينزل مع الصباع. لفوق: مقاومة خفيفة */
    sheet.style.transform = `translateY(${dy > 0 ? dy : dy * .25}px)`;
    e.preventDefault();
  });
  const end = e => {
    if (!dragging || (e && e.pointerId !== pid)) return;
    dragging = false;
    sheet.style.transition = "";
    sheet.style.transform = "";
    const expanded = dlg.classList.contains("is-expanded");
    if (dy < -40) setState("expanded");
    else if (dy > 70) { if (expanded) setState("partial"); else { sheet.style.transform = `translateY(${dy}px)`; requestAnimationFrame(closeSheet); } }
    dy = 0;
  };
  dlg.addEventListener("pointerup", end);
  dlg.addEventListener("pointercancel", end);
})();

dlg.addEventListener("click", e => {
  if (e.target === dlg || e.target.closest("[data-rx-close]")) return closeSheet();
  const sv = e.target.closest("[data-rx-save]");
  if (sv) {
    const id = sv.dataset.rxSave, on = !saved.has(id);
    on ? saved.add(id) : saved.delete(id);
    persistSaved();
    sv.setAttribute("aria-pressed", String(on));
    sv.querySelector("span").textContent = on ? "محفوظة" : "حفظ";
    toast(on ? "اتحفظت الوصفة. تلاقيها في «الوصفات المحفوظة»" : "اتشالت من المحفوظة");
    rerenderPage();
    return;
  }
  const sh = e.target.closest("[data-rx-share]");
  if (sh) { shareRecipe(sh.dataset.rxShare); return; }
  const plus = e.target.closest("[data-rx-plus]");
  if (plus) {
    const key = plus.dataset.rxPlus, name = variants.get(key)?.product.name ?? "";
    if (addCartSelection([key])) {
      renderCart?.();
      window.bhFlyToCart?.(plus);
      toast(`اتضاف ${name} للسلة 🛒`);
      window.hannoSay?.(`حلو! ${name} في السلة`);
      plus.classList.remove("is-added"); void plus.offsetWidth; plus.classList.add("is-added");
    } else toast("مش هينفع نضيف أكتر من كده");
    return;
  }
  const add = e.target.closest("[data-rx-add]");
  if (add) {
    const keys = add.dataset.rxAdd.split(",");
    if (addCartSelection(keys)) { renderCart?.(); window.bhFlyToCart?.(add); toast("اتضافت مكونات الوصفة للسلة 🛒"); add.textContent = "اتضافت ✓"; }
    return;
  }
  const op = e.target.closest("[data-rx-open]");
  if (op) openProduct(op.dataset.rxOpen);
});
/* فتح صفحة المنتج من الوصفة: نقفل الوصفة ونسيب مكانها في الـhistory،
   فزرار الرجوع من صفحة المنتج يرجّع الوصفة تاني */
let fromRecipe = false;
/* قفل صفحة المنتج (بالـ✕) لما تكون جاية من وصفة = نرجع للوصفة */
document.getElementById("product-dialog")?.addEventListener("close", () => {
  if (!fromRecipe) return;
  fromRecipe = false;
  setTimeout(() => { if (!dlg.open) history.back(); }, 0);
});
function openProduct(key) {
  const v = variants.get(key);
  const hash = v?.option[3] != null ? "#sku=" + v.option[3] : productHash(v?.product.id ?? key);
  if (dlg.open) { skipHistory = true; dlg.close(); fromRecipe = history.state?.bhRecipe ? true : false; }
  /* نستخدم نفس طريقة روابط المنتجات في shop.js (pushState + فتح النافذة) */
  const a = document.createElement("a");
  a.href = hash; a.dataset.product = ""; a.hidden = true;
  document.body.append(a); a.click(); a.remove();
  if (location.hash !== hash) location.hash = hash;
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-recipe]");
  if (!b || dlg.contains(b)) return;
  e.preventDefault();
  const pd = document.getElementById("product-dialog");
  if (pd?.open && pd.contains(b)) pd.close();
  openRecipe(b.dataset.recipe);
});
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = document.createElement("textarea");
  ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
  (dlg.open ? dlg : document.body).append(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch {}
  ta.remove();
  return ok;
}
async function shareRecipe(id) {
  const r = byId.get(id); if (!r) return;
  const url = recipeUrl(id), title = r.title + " | وصفات بيت الهنا";
  if (navigator.share) {
    try { await navigator.share({title, text: title, url}); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  toast(await copyText(url) ? "اتنسخ رابط الوصفة، ابعته لحد بتحبه" : "رابط الوصفة: " + url);
}
/* فتح وصفة من الرابط: #recipe=<id> → نفتح صفحة الوصفات تحتها، والرجوع يقفلها */
const recipeFromHash = () => {
  const m = location.hash.match(/^#recipe=(.+)$/);
  if (!m) return;
  const id = decodeURIComponent(m[1]);
  if (!byId.has(id)) return;
  location.replace("#recipes");
  setTimeout(() => openRecipe(id), 0);
};
window.addEventListener("hashchange", recipeFromHash);
recipeFromHash();
window.openRecipe = id => openRecipe(id);
/* لو صفحة المنتج اتفتحت من الرابط قبل ما الملف ده يتحمّل، نضيف الوصفات تحت الصورة */
try {
  const media = document.querySelector("#product-dialog[open] .pp-media");
  if (media && !media.querySelector(".pp-rx") && typeof displayedProduct !== "undefined" && displayedProduct) media.insertAdjacentHTML("beforeend", window.recipeStrip(displayedProduct));
} catch {}
})();
