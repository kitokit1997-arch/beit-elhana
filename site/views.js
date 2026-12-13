/* أجزاء صغيرة للصفحات: خريطة "أماكننا" بالفروع + كارت هدايا العروض */
(() => {
/* ---------- أماكننا: خريطة جوجل + شيبس الفروع ---------- */
const box = document.getElementById("loc-box");
const map = document.getElementById("loc-map");
const info = document.getElementById("br-info");
const chips = [...document.querySelectorAll(".br-chip")];
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const mapSrc = q => "https://www.google.com/maps?q=" + encodeURIComponent(q) + "&hl=ar&z=16&output=embed";

function pick(chip, load) {
  chips.forEach(c => c.setAttribute("aria-pressed", String(c === chip)));
  const {q, addr, area, link} = chip.dataset;
  const src = mapSrc(q);
  if (load) { if (map.getAttribute("src") !== src) map.setAttribute("src", src); }
  else map.dataset.src = src;
  map.title = "خريطة " + chip.textContent.trim();
  info.innerHTML = `<h3>${esc(chip.textContent.trim())} <small>${esc(area)}</small></h3>
    <p class="bi-addr">${esc(addr)}</p>
    <p class="bi-hours">مواعيد العمل: <span>هتتضاف قريبًا</span></p>
    <a class="bi-link" href="${esc(link)}" target="_blank" rel="noopener">افتح في خرائط جوجل</a>`;
}
if (box && map && chips.length) {
  pick(chips[0], false);
  /* الخريطة مش بتتحمّل غير لما "أماكننا" يتفتح */
  box.addEventListener("toggle", () => {
    if (box.open && !map.getAttribute("src")) map.setAttribute("src", map.dataset.src);
  });
  chips.forEach(chip => chip.addEventListener("click", () => pick(chip, true)));
  const chk = () => { if (location.hash === "#locations") box.open = true; };
  window.addEventListener("hashchange", chk); chk();
  document.addEventListener("click", e => { if (e.target.closest('a[href="#locations"]')) box.open = true; });
}

/* ---------- العروض: صور الهدايا الثلاثة ---------- */
/* كارت الهدايا موجود في العروض وفي الرئيسية */
if (window.giftTiers && typeof photo === "function") for (const host of document.querySelectorAll("[data-go-gifts]")) {
  host.innerHTML = window.giftTiers.gifts.map((gift, i) => `<figure class="go-gift" style="--k:${i}">${window.giftTiers.art(gift.id === "t1000" ? "ship" : gift.options[0], "go-img")}<figcaption><b>${gift.short}</b><small>من ${money(gift.min)}</small></figcaption></figure>`).join("");
}
})();
