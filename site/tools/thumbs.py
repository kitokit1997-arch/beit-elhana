#!/usr/bin/env python3
"""نسخ مصغّرة من صور المنتجات والوصفات: assets/s بعرض 224 و t بعرض 360 و m بعرض 720. الأصول لا تتغيّر.
بعد إضافة صورة جديدة في assets/ شغّل:  python3 site/tools/thumbs.py   (محتاج Pillow)"""
import io
import re
from pathlib import Path
from PIL import Image

SITE = Path(__file__).resolve().parent.parent
ASSETS = SITE / "assets"
# النسخة المتوسطة للصور اللي الموقع بيعرضها فعلًا بس (اسمها مكتوب في ملفاته)
USED = "".join(f.read_text(encoding="utf-8") for f in [*SITE.glob("*.js"), SITE / "index.html"])
USED = set(re.findall(r"[A-Za-z0-9_-]+", USED))

for folder, width, quality in (("s", 224, 70), ("t", 360, 70), ("m", 720, 64)):
    for src in sorted([*ASSETS.glob("*.webp"), *ASSETS.glob("recipes/*.webp")]):
        if folder == "m" and src.parent == ASSETS and src.stem not in USED:
            continue
        out = ASSETS / folder / src.relative_to(ASSETS)
        if out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
            continue
        with Image.open(src) as im:
            data = src.read_bytes()
            small = im.convert("RGBA" if im.has_transparency_data else "RGB")
            if im.width > width:
                small = small.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
            buf = io.BytesIO()
            small.save(buf, "WEBP", quality=quality, method=6)
        out.parent.mkdir(parents=True, exist_ok=True)
        # صورة أصغر من المطلوب وإعادة ضغطها أكبر: ننسخ الأصل كما هو
        out.write_bytes(data if im.width <= width and len(data) <= buf.tell() else buf.getvalue())
