/* أسعار المنتجات من قاعدة البيانات المشتركة — نفس مصدر الكاشير.
   الهدف: تغيير السعر في الكاشير يظهر على الموقع من غير أي تعديل كود.
   لو القاعدة مش متاحة، الموقع بيفضل شغال بأسعار catalog.js زي ما هو. */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const state = {bySku: new Map(), byCode: new Map(), hidden: new Set(), loaded: false, ok: false};
window.bhPrices = state;
const prices = fetch(URL + "/rest/v1/site_products?select=code,site_sku,price,in_stock,active&limit=500", {
  headers: {apikey: KEY, Accept: "application/json"}
})
  .then(res => res.ok ? res.json() : [])
  .then(rows => {
    for (const row of Array.isArray(rows) ? rows : []) {
      /* منتج متوقف في الكاشير أو خلص من المخزن: بيتشال من الموقع */
      if (row.active === false || row.in_stock === false) {
        if (row.site_sku) state.hidden.add(String(row.site_sku));
        if (row.code) state.hidden.add("code:" + String(row.code));
        continue;
      }
      const price = Number(row.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      if (row.site_sku) state.bySku.set(String(row.site_sku), price);
      if (row.code) state.byCode.set(String(row.code), price);
    }
    state.loaded = true;
    state.ok = state.bySku.size > 0;
    try { window.dispatchEvent(new Event("bh-prices-ready")); } catch {}
    return state;
  })
  .catch(() => { state.loaded = true; return state; });
state.ready=Promise.all([prices,fetch(URL+"/rest/v1/site_hidden_products?select=site_sku&limit=500",{headers:{apikey:KEY,Accept:"application/json"}}).then(r=>r.ok?r.json():[]).then(rows=>{for(const r of rows)state.hidden.add(String(r.site_sku))}).catch(()=>{})]).then(()=>{try{window.dispatchEvent(new Event("bh-prices-ready"))}catch{}return state});
})();
