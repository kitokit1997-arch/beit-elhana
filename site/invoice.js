/* الفاتورة: بتترسم على canvas (لوجو، تاريخ، منتجات، عروض، هدايا، توصيل، خصم)، وبتتعرض أو تتحمّل صورة أو PDF.
   من غير أي مكتبة. البيانات من window.bhInvoiceData(رقم الطلب) في account.js، أو السلة الحالية (bhInvoiceDraft). */
(() => {
const W = 1080, H = 1528, M = 64; /* نسبة A4 */
const C = {ink: "#07292A", olive: "#0F3D3E", honey: "#C9822F", honeyText: "#7E4A12", muted: "#546E6B", line: "#D5E3E1", wash: "#EEF5F4", cream: "#FFF8EA"};
const nf = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
const egp = v => nf.format(v) + " ج.م.";
const dlg = document.getElementById("invoice-dialog");
let logo = null;
/* رمز QR: المكتبة (qrcode.js) بتتحمّل أول مرة نحتاجها بس. بترجّع دالة بترسم على أي canvas. */
let qrLib = null;
window.bhQr = async () => {
  qrLib ??= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "qrcode.js?v=1.4.4";
    s.onload = () => ok(window.qrcode);
    s.onerror = () => { qrLib = null; s.remove(); fail(new Error("qr")); };
    document.head.append(s);
  });
  const make = await qrLib;
  return (c, text, x, y, size) => {
    const qr = make(0, "M");
    qr.addData(String(text)); qr.make();
    const n = qr.getModuleCount(), cell = Math.floor(size / (n + 8)), off = Math.floor((size - cell * n) / 2);
    c.fillStyle = "#fff"; c.fillRect(x, y, size, size);
    c.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect(x + off + k * cell, y + off + r * cell, cell, cell);
  };
};
/* رابط الموقع اللي في رمز الفاتورة: الإدارة بتغيّره من الإعدادات. لو القاعدة ما ردّتش بسرعة نستخدم الافتراضي */
const SITE_URL = "https://beit-elhana-live.vercel.app/";
async function siteUrl() {
  const cfg = await Promise.race([window.bhConfig?.(), new Promise(done => setTimeout(done, 2500))]);
  const url = String(cfg?.site_qr_url || "");
  return url.startsWith("https://") && url.length <= 300 ? url : SITE_URL;
}
const loadLogo = () => logo ??= new Promise(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => { logo = null; done(null); }; i.src = "assets/brand.webp"; });

async function draw(inv) {
  const family = getComputedStyle(document.body).fontFamily;
  const [mark, qr, url] = await Promise.all([loadLogo(), window.bhQr().catch(() => null), siteUrl(), ...[400, 600, 700].map(w => document.fonts.load(`${w} 30px ${family}`, "بيت 12").catch(() => {}))]);
  const cv = document.createElement("canvas"), c = cv.getContext("2d");
  const font = (size, weight = 400) => { c.font = `${weight} ${size}px ${family}`; };
  const wrap = (text, max) => {
    const out = []; let cur = "";
    for (const word of String(text).split(/\s+/)) {
      const next = cur ? cur + " " + word : word;
      if (cur && c.measureText(next).width > max) { out.push(cur); cur = word; } else cur = next;
    }
    return [...out, cur];
  };
  const R = W - M, LFT = M, colQty = 420, colPrice = 300, nameMax = R - 20 - colQty - 60;
  const goods = inv.items.filter(i => !i.offer), offers = inv.items.filter(i => i.offer);

  /* بنمشي على نفس الخطوات مرتين: مرة نحسب الطول، ومرة نرسم */
  const paint = live => {
    const text = (s, x, y, {size = 28, weight = 400, color = C.ink, align = "right", ltr = false} = {}) => {
      font(size, weight);
      if (!live) return;
      c.fillStyle = color; c.textAlign = align; c.direction = ltr ? "ltr" : "rtl"; c.fillText(s, x, y);
    };
    const box = (x, y, w, h, r, fill) => { if (!live) return; c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
    const rule = y => { if (live) { c.fillStyle = C.line; c.fillRect(LFT, y, R - LFT, 2); } };

    /* الرأس */
    box(0, 0, W, 210, 0, C.olive); box(0, 210, W, 8, 0, C.honey);
    if (mark) { box(R - 130, 40, 130, 130, 65, "#fff"); if (live) { const k = Math.min(96 / mark.width, 96 / mark.height); c.drawImage(mark, R - 65 - mark.width * k / 2, 105 - mark.height * k / 2, mark.width * k, mark.height * k); } }
    const hx = R - (mark ? 158 : 0);
    text("بيت الهنا", hx, 104, {size: 52, weight: 700, color: "#fff"});
    text("بدّل أكلك… لا عاداتك", hx, 150, {size: 26, color: "#CFE2DF"});
    text(inv.no ? "فاتورة" : "فاتورة مبدئية", LFT, 96, {size: 42, weight: 700, color: "#F3C77A", align: "left"});
    text(inv.no ? "رقم " + inv.no : "قبل تأكيد الطلب", LFT, 144, {size: 28, weight: 600, color: "#fff", align: "left"});

    /* بيانات العميل */
    let y = 276;
    const when = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Africa/Cairo"}).format(inv.date);
    const pair = (k, v, x, max, ltr) => {
      if (!v) return 0;
      text(k, x, y, {size: 24, color: C.muted});
      font(28, 600);
      const rows = wrap(v, max);
      rows.forEach((l, i) => ltr && live ? text(l, x, y + 40 + i * 40, {weight: 600, align: "right", ltr}) : text(l, x, y + 40 + i * 40, {weight: 600}));
      return 40 + rows.length * 40 + 14;
    };
    const mid = W / 2 - 10;
    y += Math.max(pair("التاريخ والوقت", when, R, 420), pair("العميل", inv.name, mid, 420), 0);
    y += Math.max(pair("الموبايل", inv.phone, R, 420, true), pair("المنطقة", inv.zone, mid, 420), 0);
    y += pair("العنوان", inv.address, R, R - LFT);
    y += pair("مكان الشراء", "الموقع الإلكتروني (توصيل)", R, R - LFT);
    y += 6;

    /* المشتريات */
    const head = title => {
      box(LFT, y, R - LFT, 58, 16, C.wash);
      text(title, R - 20, y + 39, {size: 26, weight: 700, color: C.olive});
      text("الكمية", colQty, y + 39, {size: 24, weight: 600, color: C.muted, align: "center"});
      text("السعر", colPrice, y + 39, {size: 24, weight: 600, color: C.muted, align: "center"});
      text("الإجمالي", LFT + 20, y + 39, {size: 24, weight: 600, color: C.muted, align: "left"});
      y += 58;
    };
    const rows = list => list.forEach(i => {
      font(28, 600);
      const lines = wrap(i.name, nameMax), h = lines.length * 40 + (i.size ? 34 : 0) + 28;
      lines.forEach((l, k) => text(l, R - 20, y + 44 + k * 40, {weight: 600}));
      if (i.size) text(i.size, R - 20, y + 44 + lines.length * 40 - 4, {size: 23, color: C.muted});
      text(nf.format(i.qty), colQty, y + 44, {align: "center"});
      text(nf.format(i.price), colPrice, y + 44, {align: "center"});
      text(egp(i.price * i.qty), LFT + 20, y + 44, {weight: 700, align: "left"});
      y += h; rule(y);
    });
    if (goods.length) { head("المنتجات"); rows(goods); y += 22; }
    if (offers.length) { head("العروض"); rows(offers); y += 22; }
    if (inv.gifts?.length) {
      /* الهدية أكبر وأتقل من باقي الفاتورة */
      font(38, 700);
      const list = inv.gifts.flatMap(g => wrap(g, R - LFT - 330));
      const h = list.length * 54 + 40;
      box(LFT, y, R - LFT, h, 20, C.cream);
      list.forEach((g, k) => text(g, R - 156, y + 60 + k * 54, {size: 38, weight: 700, color: C.honeyText}));
      text("هديتك", R - 20, y + 60, {size: 36, weight: 700, color: C.honey});
      text("مجانًا", LFT + 20, y + 60, {size: 38, weight: 700, color: C.honeyText, align: "left"});
      y += h + 22;
    }

    /* الحساب */
    const sum = (k, v, color = C.ink) => { text(k, R - 20, y + 40, {size: 28, color: C.muted}); text(v, LFT + 20, y + 40, {size: 28, weight: 600, color, align: "left"}); y += 50; };
    sum("إجمالي المشتريات", egp(inv.subtotal));
    if (inv.shipping === 0) {
      y += 10; box(LFT, y, R - LFT, 94, 20, C.cream);
      text("توصيل مجاني", R - 20, y + 60, {size: 38, weight: 700, color: C.honeyText});
      text("مجانًا", LFT + 20, y + 60, {size: 38, weight: 700, color: C.honeyText, align: "left"});
      y += 104;
    } else sum("التوصيل", inv.shipping === null ? "يُحدد حسب المنطقة" : egp(inv.shipping));
    if (inv.discount > 0) sum("خصم الكود", "− " + egp(inv.discount), C.honeyText);
    if (inv.cashback > 0) sum("كاش باك مستخدم", "− " + egp(inv.cashback), C.honeyText);
    y += 16;
    box(LFT, y, R - LFT, 96, 24, C.olive);
    text(inv.shipping === null ? "الإجمالي قبل التوصيل" : "الإجمالي", R - 30, y + 62, {size: 34, weight: 700, color: "#fff"});
    text(egp(inv.total), LFT + 30, y + 64, {size: 40, weight: 700, color: "#F3C77A", align: "left"});
    y += 96 + 44;
    text("الدفع عند الاستلام", W / 2, y, {size: 26, weight: 600, color: C.olive, align: "center"});
    return y + 40;
  };
  /* رمز الموقع صغير في الزاوية تحت، وجنبه الاسم والعنوان */
  const qrSize = 150, foot = qr ? 92 + qrSize : 92;
  const end = paint(false) + foot, height = Math.max(H, Math.ceil(end));
  cv.width = W; cv.height = height;
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, height);
  paint(true);
  c.fillStyle = C.line; c.fillRect(M, height - foot, W - M * 2, 2);
  font(24, 600); c.fillStyle = C.muted; c.textAlign = "center"; c.direction = "rtl";
  c.fillText("شكرًا لاختيارك بيت الهنا · للتواصل \u200E" + (window.bhPhone || "01556099092"), W / 2, height - foot + 48);
  if (qr) {
    const x = M - 16, top = height - qrSize - 20, tx = x + qrSize + 12;
    qr(c, url, x, top, qrSize);
    c.textAlign = "left";
    font(34, 700); c.fillStyle = C.olive; c.fillText("بيت الهنا", tx, top + 60);
    font(28, 600); c.fillStyle = C.ink; c.direction = "ltr";
    c.fillText(url.replace(/^https:\/\//, "").replace(/\/$/, ""), tx, top + 102, W - M - tx);
    c.direction = "rtl"; font(22, 400); c.fillStyle = C.muted; c.fillText("امسح الرمز للدخول إلى موقعنا", tx, top + 136);
  }
  return cv;
}

/* PDF صفحة واحدة: ملف بسيط جواه صورة الفاتورة JPEG */
async function toPdf(cv) {
  const jpg = new Uint8Array(await (await new Promise(ok => cv.toBlob(ok, "image/jpeg", .93))).arrayBuffer());
  const w = 595, h = Math.round(w * cv.height / cv.width), enc = new TextEncoder(), parts = [], at = [];
  let size = 0;
  const put = d => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); size += b.length; };
  const obj = (n, body) => { at[n] = size; put(`${n} 0 obj\n`); body.forEach(put); put("\nendobj\n"); };
  const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  put("%PDF-1.4\n");
  obj(1, ["<</Type/Catalog/Pages 2 0 R>>"]);
  obj(2, ["<</Type/Pages/Kids[3 0 R]/Count 1>>"]);
  obj(3, [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`]);
  obj(4, [`<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`, jpg, "\nendstream"]);
  obj(5, [`<</Length ${draw.length}>>stream\n${draw}\nendstream`]);
  const xref = size;
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => String(at[n]).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, {type: "application/pdf"});
}

function save(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

let current = null, shown = null;
const fileName = ext => "beit-elhana-" + (current.inv.no ? "invoice-" + current.inv.no : "draft") + "." + ext;
async function download(kind) {
  if (!current) return;
  save(kind === "pdf" ? await toPdf(current.cv) : await new Promise(ok => current.cv.toBlob(ok, "image/png")), fileName(kind === "pdf" ? "pdf" : "png"));
}
async function open(kind, orderNo) {
  const inv = window.bhInvoiceData ? window.bhInvoiceData(orderNo) : window.bhInvoiceDraft();
  if (!inv?.items?.length) return;
  current = {inv, cv: await draw(inv)};
  if (kind === "pdf") { await download("pdf"); toast("تم تحميل الفاتورة PDF"); return; }
  const url = URL.createObjectURL(await new Promise(ok => current.cv.toBlob(ok, "image/png")));
  if (shown) URL.revokeObjectURL(shown);
  shown = url;
  dlg.innerHTML = `<div class="inv-head"><h2 id="inv-title">${inv.no ? "فاتورة الطلب #" + nf.format(inv.no).replace(/,/g, "") : "معاينة الفاتورة"}</h2><button type="button" data-inv="close" aria-label="إغلاق الفاتورة">×</button></div>
    <div class="inv-page" tabindex="0"><img src="${url}" width="${current.cv.width}" height="${current.cv.height}" alt="فاتورة بيت الهنا، الإجمالي ${egp(inv.total)}"></div>
    <div class="inv-act"><button type="button" data-inv="png">تحميل صورة</button><button type="button" data-inv="pdf">تحميل PDF</button></div>`;
  if (!dlg.open) dlg.showModal();
}
document.addEventListener("click", async event => {
  const b = event.target.closest("[data-invoice]");
  if (!b || b.disabled) return;
  b.disabled = true;
  try { await open(b.dataset.invoice, b.dataset.order); }
  catch { toast("تعذر فتح الفاتورة، حاول مرة أخرى"); }
  finally { b.disabled = false; }
});
dlg.addEventListener("click", event => {
  const what = event.target.closest("[data-inv]")?.dataset.inv;
  if (what === "close" || event.target === dlg) dlg.close();
  else if (what) download(what);
});
})();
