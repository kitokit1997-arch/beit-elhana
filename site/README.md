# Beit El Hana (بيت الهنا) website

Static storefront for Beit El Hana, an Egyptian natural-food brand (honey, olive oil, nuts, tahini and more).

## Files
- `index.html`, `style.css`: page and styling
- `shop.js`, `budget.js`: cart, search and the budget package builder
- `catalog.js`, `product-content.js`, `product-images.js`: product data (prices come from the official catalog PDF)
- `assets/`: product photos, hero and brand images. Small copies live in `assets/s` (224px), `assets/t` (360px) and `assets/m` (720px), loaded by `lazy.js` when the customer scrolls near them; after adding a photo run `python3 site/tools/thumbs.py`

No build step. Open `index.html` or upload the folder to any static host.

Version: v20
