/**
 * بديل Supabase بدون سيرفر: Google Apps Script بيكتب في Google Sheet تملكه إنت.
 * الخطوات: أنشئ Sheet ← Extensions > Apps Script ← الصق الكود ← Deploy > Web app (Anyone) ← انسخ الرابط في data.js (endpoint).
 * مفيش شيء بيتفعّل من تلقاء نفسه. الموقع بيشتغل عادي من غير ده.
 */
const HEADERS = ["id","created_at","name","phone","gender","birth_year","area","heard_from","consent","gift_id","score"];
function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (data.kind !== "quiz_player") return out({ok:false});
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(HEADERS);
  const phones = sh.getRange(2, 4, Math.max(sh.getLastRow() - 1, 1), 1).getValues().flat();
  if (phones.indexOf(data.record.phone) !== -1) return out({ok:false, error:"duplicate"});
  sh.appendRow(HEADERS.map(k => String(data.record[k] ?? "")).map(v => /^[=+\-@]/.test(v) ? "'" + v : v)); // يمنع حقن الفورمولا
  return out({ok:true});
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
