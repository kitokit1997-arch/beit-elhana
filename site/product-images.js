const refreshedProductImages = {
  "sku-22": {
    "image": "drive-nov19-0",
    "gallery": []
  },
  "sku-18": {
    "image": "drive-nov19-3",
    "gallery": []
  },
  "sku-23": {
    "options": {
      "23": "drive-nov19-4"
    }
  },
  "almonds": {
    "gallery": [
      "drive-nov19-10"
    ]
  },
  "nuts": {
    "gallery": [
      "drive-nov19-9"
    ]
  },
  "sku-46": {
    "gallery": [
      "drive-nov19-8",
      "drive-nov19-11"
    ]
  },
  "sku-44": {
    "gallery": [
      "drive-nov19-12",
      "drive-nov19-13"
    ]
  },
  "sku-40": {
    "gallery": [
      "drive-nov19-14",
      "drive-nov19-15"
    ]
  },
  "sku-95": {
    "image": "coconut-250-white-v2",
    "gallery": [
      "drive-nov19-16"
    ]
  },
  "sku-93": {
    "gallery": [
      "drive-nov19-18"
    ]
  },
  "sku-92": {
    "gallery": [
      "drive-nov19-21",
      "drive-nov19-19"
    ]
  },
  "sku-89": {
    "image": "sea-salt-white-v2",
    "gallery": [
      "drive-nov19-22",
      "drive-nov19-23",
      "drive-nov19-24"
    ]
  },
  "sku-26": {
    "image": "sidr-white-v2",
    "gallery": [
      "drive-nov19-25",
      "drive-nov19-26",
      "drive-nov19-27"
    ],
    "note": "الصورة للتعريف بنوع العسل؛ اختر وزن العبوة من القائمة."
  }
};
for (const product of products) {
 const update = refreshedProductImages[product.id];
 if (!update) continue;
 if (update.image) product.image = update.image;
 product.gallery = update.gallery ?? [];
 if (update.note) product.imageNote = update.note;
 if (update.options) for (const option of product.options) if (update.options[option[3]]) option[4] = update.options[option[3]];
}

const nutsCategory = categories.find(category => category[0] === "nuts");
if (nutsCategory) nutsCategory[2] = "drive-nov19-6";

// Confirmed catalogue photo updates from the November 19 white-background batch.
const whiteBatch = {
 "sku-94":"drive-white-7", "sku-95":"drive-white-8", "sku-93":"drive-white-10",
 "sku-1":"drive-white-11", "sku-62":"drive-white-14", "sku-74":"drive-white-15",
 "sku-75":"drive-white-16", "sku-20":"milk-hazelnut-white", "sku-87":"ginger-reference"
};
for (const [id, image] of Object.entries(whiteBatch)) {
 const p = catalogProduct(id);
 if (!p) continue;
 const old = p.image;
 p.image = image;
 p.gallery = [...new Set([...(p.gallery ?? []), old].filter(name => name && name !== image))];
}
function catalogProduct(id) { return products.find(product => product.id === id); }
for (const [sku, image] of [[9,"drive-white-12"],[10,"drive-white-9"],[11,"drive-white-13"]]) {
 const product = products.find(p => p.options.some(option => option[3] === sku));
 if (product) product.options.find(option => option[3] === sku)[4] = image;
}
const ginger = catalogProduct("sku-87");
if (ginger) ginger.imageNote = "الصورة لشكل عبوة الزنجبيل؛ الوزن المعروض للبيع 60 جم، وقد يختلف عن الوزن المطبوع في الصورة.";
const milkSpread = catalogProduct("sku-20");
if (milkSpread) milkSpread.allergen = "يحتوي على حليب وبندق؛ تُراجع باقي المكونات على العبوة.";

// White catalog backgrounds, keeping bundle artwork and the original source assets intact.
const whiteCatalogImages = {
  "olive": "white-catalog-olive",
  "pack-8": "white-catalog-pack-8",
  "catalog-pack-13": "white-catalog-catalog-pack-13",
  "catalog-pack-16": "white-catalog-catalog-pack-16",
  "catalog-pack-15": "white-catalog-catalog-pack-15",
  "tahini-750": "white-catalog-tahini-750",
  "pack-28": "white-catalog-pack-28",
  "pack-31": "white-catalog-pack-31",
  "sku-40": "white-catalog-sku-40",
  "almonds": "white-catalog-almonds",
  "sku-44": "white-catalog-sku-44",
  "sku-46": "white-catalog-sku-46",
  "nuts": "white-catalog-nuts",
  "pack-51": "white-catalog-pack-51",
  "pack-50": "white-catalog-pack-50",
  "sku-52": "white-catalog-sku-52",
  "sku-53": "white-catalog-sku-53",
  "sku-54": "white-catalog-sku-54",
  "sku-55": "white-catalog-sku-55",
  "sku-56": "white-catalog-sku-56",
  "sku-57": "white-catalog-sku-57",
  "sku-58": "white-catalog-sku-58",
  "sku-59": "white-catalog-sku-59",
  "pack-60": "white-catalog-pack-60",
  "sku-68": "white-catalog-sku-68",
  "pack-70": "white-catalog-pack-70",
  "sku-71": "white-catalog-sku-71",
  "sku-72": "white-catalog-sku-72",
  "sku-76": "white-catalog-sku-76",
  "pack-79-dark-cocoa": "white-catalog-pack-79-dark-cocoa",
  "sku-80": "white-catalog-sku-80",
  "sku-81": "white-catalog-sku-81",
  "sku-82": "white-catalog-sku-82",
  "sku-83": "white-catalog-sku-83",
  "sku-84": "white-catalog-sku-84",
  "sku-85": "white-catalog-sku-85",
  "sku-86": "white-catalog-sku-86",
  "ginger-reference": "white-catalog-ginger-reference",
  "pack-88": "white-catalog-pack-88",
  "sku-92": "white-catalog-sku-92"
};
for (const product of products) {
  if (product.category === "bundles") continue;
  if (whiteCatalogImages[product.image]) product.image = whiteCatalogImages[product.image];
  for (const option of product.options) if (whiteCatalogImages[option[4]]) option[4] = whiteCatalogImages[option[4]];
  product.gallery = [];
}
const whitePrimary = {
 "sku-9":"drive-white-12", "sku-23":"drive-nov19-4"
};
for (const [id,image] of Object.entries(whitePrimary)) catalogProduct(id).image = image;
const marjoram = catalogProduct("sku-28");
marjoram.options.find(option => option[3] === 29)[4] = "marjoram-250-white";
const whiteCategoryImages = {
 "olive-oil":"white-catalog-olive", pantry:"drive-white-11", spread:"pack-21", honey:"honey-citrus-offer",
 nuts:"white-catalog-nuts", seeds:"white-catalog-pack-50", flour:"pack-65",
 herbs:"white-catalog-sku-68", sweeteners:"white-catalog-sku-76",
 spices:"white-catalog-sku-92", "natural-oils":"drive-white-7"
};
for (const category of categories) if (whiteCategoryImages[category[0]]) category[2] = whiteCategoryImages[category[0]];

// Real product photos supplied on 2026-12-18 (primary image per product / per size option).
const realPhotos = {
 "sku-11": { image: "photo-acv-300", options: { 12: "photo-acv-300" } },
 "sku-25": { image: "photo-honeycomb-500" },
 "dates": { image: "photo-dates-500", options: { 39: "photo-dates-500", 38: "photo-dates-1kg" } },
 "sku-91": { image: "photo-himalaya-500" },
 "sku-89": { image: "photo-seasalt-500" },
 "sku-90": { image: "sea-salt-white-v2" },
 "sku-17": { image: "photo-dark-spread" },
 "sku-77": { image: "photo-dates-powder" },
 "sku-78": { image: "photo-cocoa-light" },
 "sku-5": { image: "photo-olive-pet-500", options: { 5: "photo-olive-pet-250", 6: "photo-olive-pet-500", 7: "photo-olive-pet-1l" } }
};
for (const [id, photo] of Object.entries(realPhotos)) {
 const p = catalogProduct(id);
 if (!p) continue;
 const old = p.image;
 p.image = photo.image;
 p.gallery = [...new Set([...(p.gallery ?? []), old].filter(name => name && name !== photo.image))];
 if (photo.options) for (const option of p.options) if (photo.options[option[3]]) option[4] = photo.options[option[3]];
}
