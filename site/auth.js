/* تسجيل الدخول (الاسم + الموبايل).
   ملحوظة: ده تسجيل محلي بس — بيتخزّن في localStorage وفي window.bhData (provider "none")
   لحد ما يتحدد باك إند حقيقي (Supabase أو Google Sheets أو غيره). مفيش كلمة سر ولا تحقق من الرقم. */
(() => {
const KEY = "bh-user-v1";
const btn = document.getElementById("login-btn");
const label = document.getElementById("login-label");
const dlg = document.getElementById("login-dialog");
if (!btn || !dlg) return;
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const toLatin = v => String(v).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776);
const read = () => { try { const u = JSON.parse(localStorage.getItem(KEY) || "null"); return u && u.name && u.phone ? u : null; } catch { return null; } };
window.bhUser = read;

function paint() {
  const user = read();
  const first = user ? user.name.trim().split(/\s+/)[0] : "";
  /* دايرة صغيرة: أيقونة لما مش مسجّل، وأول حرف من الاسم لما يسجّل */
  label.textContent = user ? [...first][0] ?? "" : "";
  btn.classList.toggle("is-in", !!user);
  btn.setAttribute("aria-label", user ? "حسابك: " + user.name : "تسجيل الدخول");
}

function formView() {
  const user = read();
  dlg.innerHTML = `<form class="lg-card" novalidate>
    <button type="button" class="lg-x" data-lg-close aria-label="إغلاق">×</button>
    <div class="lg-art" aria-hidden="true">${window.hannoSVG ? window.hannoSVG() : ""}</div>
    <h2 id="login-title">أهلًا بيك في بيت الهنا</h2>
    <p class="lg-sub">اكتب اسمك ورقمك عشان نجهّز طلباتك أسرع.</p>
    <label>الاسم<input name="name" autocomplete="name" maxlength="60" required value="${esc(user?.name ?? "")}"></label>
    <label>رقم الموبايل<input name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01XXXXXXXXX" dir="ltr" maxlength="14" required value="${esc(user?.phone ?? "")}"></label>
    <p class="lg-err" id="lg-err" role="alert"></p>
    <button type="submit" class="cta-honey lg-go">دخول</button>
  </form>`;
}
function accountView(user) {
  dlg.innerHTML = `<div class="lg-card">
    <button type="button" class="lg-x" data-lg-close aria-label="إغلاق">×</button>
    <div class="lg-art" aria-hidden="true">${window.hannoSVG ? window.hannoSVG() : ""}</div>
    <h2 id="login-title">أهلًا ${esc(user.name)}</h2>
    <p class="lg-sub" dir="ltr"><bdi>${esc(user.phone)}</bdi></p>
    <button type="button" class="lg-edit" data-lg-edit>عدّل بياناتك</button>
    <button type="button" class="lg-out" data-lg-out>تسجيل الخروج</button>
  </div>`;
}
function open() {
  const user = read();
  user ? accountView(user) : formView();
  dlg.showModal();
  (dlg.querySelector("input[name=name]") ?? dlg.querySelector("[data-lg-out]"))?.focus();
}

dlg.addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const name = String(f.get("name") || "").trim().replace(/\s+/g, " ");
  const phone = toLatin(f.get("phone") || "").replace(/[\s\-()]/g, "").replace(/^\+?20(?=1)/, "0");
  const err = dlg.querySelector("#lg-err");
  const fail = (msg, field) => { err.textContent = msg; const input = dlg.querySelector(`[name=${field}]`); input.setAttribute("aria-invalid", "true"); input.focus(); };
  dlg.querySelectorAll("[aria-invalid]").forEach(el => el.removeAttribute("aria-invalid"));
  if (name.length < 2) return fail("اكتب اسمك (حرفين على الأقل).", "name");
  if (!/^01[0125]\d{8}$/.test(phone)) return fail("رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.", "phone");
  const user = {name, phone, at: new Date().toISOString()};
  try { localStorage.setItem(KEY, JSON.stringify(user)); } catch {}
  await window.bhData?.save("user", user);
  paint();
  dlg.close();
  typeof toast === "function" && toast("أهلًا " + name.split(" ")[0] + "! اتسجلت");
});
dlg.addEventListener("click", e => {
  if (e.target === dlg || e.target.closest("[data-lg-close]")) return dlg.close();
  if (e.target.closest("[data-lg-edit]")) { formView(); dlg.querySelector("input[name=name]").focus(); return; }
  if (e.target.closest("[data-lg-out]")) {
    try { localStorage.removeItem(KEY); } catch {}
    paint(); dlg.close();
    typeof toast === "function" && toast("سجلت خروج");
  }
});
dlg.addEventListener("close", () => btn.focus({preventScroll: true}));
btn.addEventListener("click", open);
paint();
})();
