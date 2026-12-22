/* آراء العملاء الحقيقية من قاعدة البيانات (المدير بيضيفها من الكاشير: آراء العملاء) */
(async () => {
const db = window.bhDb;
if (!db) return;
let rows = [];
try { rows = await db.select("site_reviews", "select=id,product_id,name,body,image,link,stars&active=eq.true&order=created_at.desc&limit=200") || []; } catch { return; }
if (!Array.isArray(rows) || !rows.length) return;
if (rows.some(r => r.product_id)) {
  try {
    const list = await db.select("site_products", "select=id,site_sku&limit=500") || [];
    const own = new Map(list.map(p => [p.id, variants.get(p.site_sku)?.product.id ?? (catalog.has(p.site_sku) ? p.site_sku : null)]));
    for (const r of rows) {
      const id = r.product_id && own.get(r.product_id);
      if (id) realReviews.set(id, [...(realReviews.get(id) ?? []), r]);
    }
  } catch {}
}
const home = document.getElementById("reviews-home");
home.querySelector(".rv-row").innerHTML = rows.slice(0, 12).map(reviewCard).join("");
home.hidden = false;
if (document.getElementById("product-dialog").open) ppRerender?.();
})();
