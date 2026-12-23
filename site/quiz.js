/* لعبة "بدّل واكسب": ٥ أسئلة. كل الإجابات من بدايل الموقع. ٥ صح = هدية، والتسجيل لاستلامها. */
(() => {
const WIN_KEY = "bh-quiz-win-v1";
const QUESTIONS = [
  {q: "ما البديل الذي يحلّي الشاي دون سكر أبيض؟", a: "سكر استيفيا", w: ["سكر أبيض ناعم", "مربى جاهزة"], hint: "حلاوة من نبات، دون السكر الأبيض."},
  {q: "بمَ نستبدل المارجرين على الإفطار والسلطة؟", a: "زيت زيتون بكر", w: ["سمنة نباتية", "زبدة صناعية"], hint: "مكوّن واحد فقط."},
  {q: "ما البديل المقرمش والمشبع عن الشيبسي؟", a: "مكسرات مشكلة", w: ["بسكويت مملّح", "رقائق مقلية"], hint: "يمكنك حملها في حقيبتك."},
  {q: "ما الذي تحل الطحينة محله في الشطيرة والسلطة؟", a: "المايونيز والصوصات الجاهزة", w: ["الخبز الأبيض", "الخل"], hint: "صوص في دقيقة: طحينة وليمون وماء."},
  {q: "بمَ نستبدل الكورن فليكس السكري على الإفطار؟", a: "شوفان كامل الحبة", w: ["بسكويت محلّى", "رقائق ذرة بالشوكولاتة"], hint: "إفطار دافئ في 5 دقائق."}
];
const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const toLatin = v => String(v).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const readWin = () => { try { return JSON.parse(localStorage.getItem(WIN_KEY) || "null"); } catch { return null; } };
window.quizWin = readWin;
window.quizUsed = () => { const w = readWin(); if (w) try { localStorage.setItem(WIN_KEY, JSON.stringify({...w, used: true})); } catch {} };
window.quizWinLine = () => { const w = readWin(); return w && !w.used ? `🎮 هدية اللعبة: ${w.giftTitle} (باسم ${w.name})` : null; };

const dlg = document.createElement("dialog");
dlg.id = "quiz-dialog"; dlg.className = "quiz-dialog"; dlg.setAttribute("aria-labelledby", "quiz-title");
document.body.append(dlg);
let step = 0, order = [];

function shell(inner) {
  dlg.innerHTML = `<div class="quiz-card"><button type="button" class="quiz-x" aria-label="إغلاق" data-quiz-close>✕</button>${inner}</div>`;
}
function intro() {
  const win = readWin();
  if (win) return shell(`<h2 id="quiz-title">لقد كسبت من قبل 🎉</h2><p>هديتك: <b>${esc(win.giftTitle)}</b>. ${win.used ? "أُضيفت إلى طلبك." : "ستُضاف تلقائيًا إلى طلبك القادم من الموقع."}</p><button class="primary" data-quiz-close>حسنًا</button>`);
  shell(`<p class="eyebrow">العب واكسب</p><h2 id="quiz-title">5 أسئلة عن البدائل</h2><p>أجب عن 5 أسئلة إجابة صحيحة واكسب هدية من بيت الهنا. لا يوجد وقت محدد، وإذا أخطأت ساعدناك لتحاول من جديد.</p><button class="cta-honey" data-quiz-start>لنبدأ</button>`);
}
function ask() {
  const item = QUESTIONS[step];
  const opts = shuffle([item.a, ...item.w]);
  shell(`<div class="quiz-dots" aria-hidden="true">${QUESTIONS.map((_, i) => `<i class="${i < step ? "done" : i === step ? "now" : ""}"></i>`).join("")}</div>
    <p class="eyebrow">سؤال ${(step + 1)} من ${QUESTIONS.length}</p>
    <h2 id="quiz-title">${item.q}</h2>
    <div class="quiz-opts" role="group" aria-label="الإجابات">${opts.map(o => `<button type="button" class="quiz-opt" data-ans="${esc(o)}">${esc(o)}</button>`).join("")}</div>
    <p class="quiz-fb" id="quiz-fb" role="status" aria-live="polite"></p>`);
  dlg.querySelector(".quiz-opt")?.focus({preventScroll: true});
}
function answer(btn) {
  const item = QUESTIONS[step];
  if (btn.dataset.ans === item.a) {
    dlg.querySelectorAll(".quiz-opt").forEach(b => b.disabled = true);
    btn.classList.add("right");
    document.getElementById("quiz-fb").textContent = "إجابة صحيحة! 👏";
    document.dispatchEvent(new CustomEvent("bh:quiz", {detail: {state: "right", step}}));
    setTimeout(() => { step++; step < QUESTIONS.length ? ask() : form(); }, 900);
  } else {
    btn.classList.add("wrong"); btn.disabled = true;
    document.getElementById("quiz-fb").textContent = "اقتربت. تلميح: " + item.hint;
    document.dispatchEvent(new CustomEvent("bh:quiz", {detail: {state: "wrong", step}}));
  }
}
function form() {
  const gifts = window.giftTiers?.products ?? [];
  const zoneOpts = typeof zones !== "undefined" ? Object.entries(zones).map(([id, [label]]) => `<option value="${id}">${label}</option>`).join("") : "";
  const year = new Date().getFullYear();
  shell(`<h2 id="quiz-title">كسبت! 🎉 سجّل بياناتك لتستلم هديتك</h2>
    <form id="quiz-form" novalidate>
      <label>الاسم<input name="name" required autocomplete="name" maxlength="60"></label>
      <label>رقم الموبايل<input name="phone" required inputmode="numeric" autocomplete="tel" placeholder="01XXXXXXXXX" dir="ltr"></label>
      <fieldset><legend>النوع</legend><label class="inline"><input type="radio" name="gender" value="male" required> ذكر</label><label class="inline"><input type="radio" name="gender" value="female"> أنثى</label><label class="inline"><input type="radio" name="gender" value="na"> أفضّل عدم الإجابة</label></fieldset>
      <label>سنة الميلاد<input name="birth" required inputmode="numeric" maxlength="4" placeholder="1990" dir="ltr"></label>
      <label>منطقة السكن<select name="area" required><option value="">اختر</option>${zoneOpts}</select></label>
      <label>كيف عرفتنا؟<select name="heard" required><option value="">اختر</option><option value="facebook">فيسبوك</option><option value="instagram">إنستجرام</option><option value="tiktok">تيك توك</option><option value="friend">صديق أو قريب</option><option value="google">بحث جوجل</option><option value="returning">طلبت من قبل</option><option value="other">سبب آخر</option></select></label>
      <fieldset><legend>اختر هديتك</legend><div class="quiz-gifts">${gifts.map((g, i) => `<label class="quiz-gift"><input type="radio" name="gift" value="${g.id}" ${i === 0 ? "checked" : ""}><span>${esc(g.title)}</span></label>`).join("")}</div></fieldset>
      <label class="inline consent"><input type="checkbox" name="consent" required> أوافق على أن يستخدم بيت الهنا بياناتي لتوصيل الهدية والتواصل بشأن طلبي.</label>
      <p class="quiz-err" id="quiz-err" role="alert"></p>
      <button class="cta-honey" type="submit">استلم هديتي</button>
    </form>`);
  /* لو العميل مسجّل دخول (auth.js) نملا الاسم والموبايل */
  const user = window.bhUser?.();
  if (user) { dlg.querySelector("input[name=name]").value = user.name; dlg.querySelector("input[name=phone]").value = user.phone; }
  dlg.querySelector("input[name=name]").focus({preventScroll: true});
}
async function submit(formEl) {
  const f = new FormData(formEl), err = document.getElementById("quiz-err");
  const name = String(f.get("name") || "").trim();
  const phone = toLatin(f.get("phone") || "").replace(/\s|-/g, "");
  const birth = Number(toLatin(f.get("birth") || ""));
  const fail = msg => { err.textContent = msg; return false; };
  if (name.length < 2) return fail("اكتب اسمك.");
  if (!/^01[0125]\d{8}$/.test(phone)) return fail("يجب أن يتكوّن رقم الموبايل من 11 رقمًا ويبدأ بـ01.");
  if (!f.get("gender")) return fail("اختر النوع.");
  if (!(birth >= 1930 && birth <= new Date().getFullYear() - 13)) return fail("اكتب سنة ميلاد صحيحة.");
  if (!f.get("area")) return fail("اختر منطقة السكن.");
  if (!f.get("heard")) return fail("أخبرنا كيف عرفتنا.");
  if (!f.get("consent")) return fail("نحتاج إلى موافقتك لنسجّل هديتك.");
  const gift = (window.giftTiers?.products ?? []).find(g => g.id === f.get("gift"));
  const record = {id: crypto.randomUUID?.() ?? String(Date.now()), created_at: new Date().toISOString(), name, phone, gender: f.get("gender"), birth_year: birth, area: f.get("area"), heard_from: f.get("heard"), consent: 1, gift_id: gift?.id ?? "", score: QUESTIONS.length};
  const btn = formEl.querySelector("button[type=submit]"); btn.disabled = true;
  await window.bhData?.save("quiz_player", record);
  try { localStorage.setItem(WIN_KEY, JSON.stringify({giftId: record.gift_id, giftTitle: gift?.title ?? "", name, at: record.created_at})); } catch {}
  document.dispatchEvent(new CustomEvent("bh:quiz", {detail: {state: "won"}}));
  if (typeof renderCart === "function") renderCart();
  shell(`<h2 id="quiz-title">أحسنت يا ${esc(name)}! 🎁</h2><p>سيصلك طلبك ومعه هديتك: <b>${esc(gift?.title ?? "")}</b>. اطلب من المتجر، وستُضاف هديتك إلى الطلب تلقائيًا.</p><button class="cta-honey" data-quiz-close data-goto-offers>عرض العروض</button>`);
}
dlg.addEventListener("click", e => {
  if (e.target === dlg || e.target.closest("[data-quiz-close]")) { dlg.close(); if (e.target.closest("[data-goto-offers]")) location.hash = "#offers"; return; }
  if (e.target.closest("[data-quiz-start]")) { step = 0; ask(); return; }
  const opt = e.target.closest(".quiz-opt"); if (opt) answer(opt);
});
dlg.addEventListener("submit", e => { e.preventDefault(); submit(e.target); });
window.openQuiz = () => { step = 0; intro(); if (!dlg.open) dlg.showModal(); };
document.addEventListener("click", e => { if (e.target.closest("[data-open-quiz]")) { e.preventDefault(); window.openQuiz(); } });
})();
