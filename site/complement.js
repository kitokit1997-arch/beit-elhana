/* ٣ منتجات مكمّلة تحت المنتج، وبتتغيّر مع العبوة المختارة. بدون عشوائية: نفس المنتج + نفس العبوة = نفس الاقتراح. */
(() => {
if (typeof variants === "undefined") return;
const goes = {
  pantry: ["spread", "flour", "nuts"],
  spread: ["flour", "honey", "nuts"],
  honey:  ["flour", "nuts", "herbs"],
  nuts:   ["honey", "flour", "seeds"],
  seeds:  ["honey", "flour", "nuts"],
  flour:  ["honey", "nuts", "spread"],
  herbs:  ["honey", "nuts", "seeds"]
};
const hash = text => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const skus = [...variants.entries()].filter(([key, v]) => v.option[3] !== null && v.option[1] > 0);
const byCategory = new Map();
for (const [key, v] of skus) (byCategory.get(v.product.category) ?? byCategory.set(v.product.category, []).get(v.product.category)).push(key);

window.complementsFor = (productId, option, preferred = []) => {
  const self = variants.get(option && option[3] !== null ? "sku-" + option[3] : "")?.product ?? [...variants.values()].find(v => v.product.id === productId)?.product;
  const category = self?.category;
  const optionIndex = self ? Math.max(self.options.indexOf(option), 0) : 0;
  const seed = hash(productId) + optionIndex * 7919;
  const out = [];
  const hasPhoto = key => { try { return !!imageOf(key); } catch { return true; } };
  const ok = key => variants.has(key) && variants.get(key).product.id !== productId && !out.includes(key) && hasPhoto(key);
  /* ١) البدايل المقترحة للمنتج (لو هو منتج بديل) */
  for (const key of preferred) if (out.length < 2 && ok(key)) out.push(key);
  /* ٢) واحد من كل قسم مكمّل، والاختيار جوه القسم بيدور مع العبوة */
  (goes[category] ?? ["honey", "nuts", "flour"]).forEach((cat, i) => {
    if (out.length >= 3) return;
    const pool = (byCategory.get(cat) ?? []).filter(ok);
    if (pool.length) out.push(pool[(seed + i * 13) % pool.length]);
  });
  /* ٣) لو لسه ناقص، كمّل من أي قسم */
  for (let n = 0; out.length < 3 && n < skus.length; n++) {
    const key = skus[(seed + n * 17) % skus.length][0];
    if (ok(key)) out.push(key);
  }
  return out.slice(0, 3);
};
})();
