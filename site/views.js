/* أجزاء صغيرة للصفحات: خريطة "فروعنا" بالفروع + كارت هدايا العروض */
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
  const {q, addr, place, link} = chip.dataset;
  const area = chip.textContent.trim();
  const src = mapSrc(q);
  if (load) { if (map.getAttribute("src") !== src) map.setAttribute("src", src); }
  else map.dataset.src = src;
  map.title = "خريطة " + place + "، " + area;
  info.innerHTML = `<h3>${esc(place)} <small>${esc(area)}</small></h3>
    <p class="bi-addr">${esc(addr)}</p>
    <p class="bi-hours">مواعيد العمل: <span>${esc(chip.dataset.hours || "ستُضاف قريبًا")}</span></p>
    <a class="bi-link" href="${esc(link)}" target="_blank" rel="noopener">افتح في خرائط جوجل</a>`;
}
if (box && map && chips.length) {
  pick(chips[0], false);
  /* بيانات فرع اتعدلت (site-data.js): نعيد رسم الفرع المختار من غير تحميل الخريطة */
  window.bhPickBranch = () => pick(chips.find(c => c.getAttribute("aria-pressed") === "true") || chips[0], !!map.getAttribute("src"));
  /* الخريطة مش بتتحمّل غير لما "فروعنا" يتفتح */
  box.addEventListener("toggle", () => {
    if (box.open && !map.getAttribute("src")) map.setAttribute("src", map.dataset.src);
  });
  chips.forEach(chip => chip.addEventListener("click", () => pick(chip, true)));
  const chk = () => { if (location.hash === "#locations") box.open = true; };
  window.addEventListener("hashchange", chk); chk();
  document.addEventListener("click", e => { if (e.target.closest('a[href="#locations"]')) box.open = true; });
}

/* ---------- كارت الهدايا (الرئيسية والعروض): صور العبوات الثلاثة اللي العميل بيختار منها ---------- */
if (window.giftTiers && typeof photo === "function") for (const host of document.querySelectorAll("[data-go-gifts]")) {
  host.innerHTML = window.giftTiers.products.map((item, i) => `<figure class="go-gift" style="--k:${i}">${window.giftTiers.art(item.id, "go-img")}<figcaption><b>${item.title}</b></figcaption></figure>`).join("");
}
})();
