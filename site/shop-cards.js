/* كروت المنتجات اللي بتتضاف من صفحة الإدارة (وضع التعديل): كل كارت مربوط بكود المنتج في الكاشير،
   والسعر والمخزون بييجوا من نفس المصدر المشترك. */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const CATS = new Set(["olive-oil","pantry","spread","honey","nuts","seeds","flour","herbs","sweeteners","spices","natural-oils","bundles"]);

const get = (path) => fetch(URL + path, {headers: {apikey: KEY, Accept: "application/json"}})
  .then(r => r.ok ? r.json() : [])
  .catch(() => []);

Promise.all([
  get("/rest/v1/site_cards_public?select=code,site_sku,category,sort&limit=500"),
  get("/rest/v1/site_products?select=code,site_sku,name,size_label,category,price,image,active,in_stock&limit=500")
]).then(([cards, rows]) => {
  if (!Array.isArray(cards) || !cards.length || !Array.isArray(rows)) return;
  const byCode = new Map(rows.map(p => [String(p.code), p]));
  const bySku = new Map(rows.filter(p => p.site_sku).map(p => [String(p.site_sku), p]));
  let added = 0;
  for (const card of cards) {
    const row = card.site_sku ? bySku.get(String(card.site_sku)) : byCode.get(String(card.code));
    if (!row || row.active === false || row.in_stock === false) continue;
    /* منتج من غير سعر معتمد مينفعش يظهر في المتجر */
    if (!(Number(row.price) > 0)) continue;
    const id = String(card.code);
    if (products.some(product => String(product.id) === id)) continue;
    products.push({
      id,
      name: row.name,
      category: CATS.has(card.category) ? card.category : "pantry",
      image: row.image || "",
      code: String(row.code),
      options: [[row.size_label || "", Number(row.price) || 0, null, null, row.image || null]]
    });
    added++;
  }
  if (!added) return;
  window.bhRebuildShop?.();
  window.bhApplyDbPrices?.();
  window.bhRenderShop?.();
});
})();
