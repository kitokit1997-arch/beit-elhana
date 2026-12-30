/* ---------- المرتب: كشف الشهر، إعداداته، وجدول المرتبات ----------
   المرتب لصاحبه والمدير بس. صاحب صلاحية الموظفين مش بينادي أي دالة مرتب أصلًا (والسيرفر كمان بيرفض). */
const PAY_WAIT="المرتب هيظهر هنا بعد تحديث النظام.";
const PAY_DAYS=[[6,"السبت"],[0,"الأحد"],[1,"الاتنين"],[2,"التلات"],[3,"الأربع"],[4,"الخميس"],[5,"الجمعة"]];
const PAY_ST={open:["لسه مفتوح",""],approved:["معتمد","in"],paid:["اتصرف","paid"]};
const payOld=e=>!!e&&(e.code==="PGRST202"||/Could not find the function/i.test(e.message||""));
const payYm=(y,m)=>`${y}-${String(m).padStart(2,"0")}-01`;
const payMon=ym=>ppDay(ym,{month:"long",year:"numeric"});
const payMonShift=(y,m,d)=>{const x=new Date(Date.UTC(y,m-1+d,1));return [x.getUTCFullYear(),x.getUTCMonth()+1]};
const payAbs=n=>Math.abs(Number(n)||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const payRate=n=>(Number(n)||0).toLocaleString("en-US",{maximumFractionDigits:2});
/* رقم بعلامته: العلامة دايمًا على شمال الرقم */
const payN=(n,sign="")=>`<bdi class="py-n" dir="ltr">${Number(n)<0?"−":sign}${payAbs(n)}</bdi>`;
const payBig=n=>`<b class="py-big ${n<0?"neg":""} ${payAbs(n).length>9?"long":""}">${payN(n)} <small>ج.م.</small></b>`;
const payTag=s=>{const [t,c]=PAY_ST[s]||PAY_ST.open;return `<span class="py-tag ${c}">${s==="open"||!PAY_ST[s]?ppIc.clock:ppIc.ok}${t}</span>`};
const payDaysN=n=>lkCount(Number(n)||0,"يوم واحد","يومين","أيام","يوم");
const payMinN=n=>lkCount(Number(n)||0,"دقيقة واحدة","دقيقتين","دقايق","دقيقة");
const payNet=d=>Number(d.net)||0;

/* {d} الكشف · {old} القاعدة لسه ما اتحدثتش · {err} · null مش من حقه */
async function payLoad(st){
  if(!st.seePay)return null;
  try{const d=await ppRpc("app_pay_month",{p_user:st.id,p_year:st.y,p_month:st.m});return d?{d}:{old:true}}
  catch(e){return payOld(e)?{old:true}:{err:e.message}}
}

/* سطور الكشف: [العنوان، التوضيح، المبلغ، العلامة، البنود]. نفس السطور في الصفحة والطباعة والمشاركة */
function payLines(d){
  const n=k=>Number(d[k])||0;
  const plus=[["الأساسي",d.pay_mode==="daily"?`${payDaysN(d.paid_days)} × ${payN(d.daily_rate)} أجر يومي`:"أجر شهري ثابت",n("base")],
    ["نسبة البيع",`${payN(n("sales_net"))} <span>مبيعاته من الكاشير</span> × <bdi dir="ltr">${payRate(d.sale_pct)}%</bdi>${n("web_net")>0?`<br>طلبات الموقع (${payN(d.web_net)}) مش داخلة في النسبة.`:""}${n("commission")<0?"<br>المرتجع أكبر من المبيعات، فالنسبة بالسالب.":""}`,n("commission")],
    ["المكافآت","",n("bonus"),d.bonuses||[]]];
  const minus=[["السلف النقدية","",n("advance_total"),d.advances||[]],["الخصومات","",n("deduct"),d.deducts||[]],
    ["الغياب",n("absence_days")?`${payDaysN(d.absence_days)} × ${payN(n("absence_amount"))}`:"مفيش غياب",n("absence_total")],
    ["التأخير",n("late_days")?`${payDaysN(d.late_days)} (${payMinN(d.late_minutes)}) × ${payN(n("late_amount"))}`:"مفيش تأخير",n("late_total")],
    ["المسحوب من المرتب","",n("salary_withdrawals"),(d.withdrawals||[]).map(w=>({day:w.day,amount:w.total,note:w.note}))]];
  return {plus,minus};
}
function payLedger(d,del){
  const {plus,minus}=payLines(d);
  const row=(sign,[t,sub,v,items])=>`<li class="${v?"":"zero"}"><div class="py-l"><span class="py-t"><b>${t}</b>${sub?`<small>${sub}</small>`:""}</span>${payN(v,v?sign:"")}</div>${items&&items.length?`<ul class="py-it">${items.map(i=>`<li><time>${ppDay(String(i.day).slice(0,10),{day:"numeric",month:"short"})}</time><span>${esc(i.note||"من غير سبب مكتوب")}</span>${payN(i.amount)}${del&&i.id?`<button type="button" class="py-x noprint" ${t==="السلف النقدية"?"data-advancecancel":"data-del"}="${esc(i.id)}" aria-label="حذف ${esc(i.note||t)}">${ppIc.x}</button>`:""}</li>`).join("")}</ul>`:""}</li>`;
  return `<div class="py-led"><h4 class="in">المستحق</h4><ul>${plus.map(l=>row("+",l)).join("")}</ul><div class="py-sub"><span>إجمالي المستحق</span>${payN(d.gross)}</div>
  <h4 class="out">اللي بيتخصم</h4><ul>${minus.map(l=>row("−",l)).join("")}</ul><div class="py-sub"><span>إجمالي الخصم</span>${payN(d.total_deduct,Number(d.total_deduct)?"−":"")}</div>
  <div class="py-net ${payNet(d)<0?"neg":""}"><span>الصافي</span><b>${payN(d.net)} <small>ج.م.</small></b></div></div>`;
}
const payWhen=t=>t?ppDay(String(cairoInput(t)).slice(0,10),{day:"numeric",month:"long"}):"";
/* سطر الحالة تحت الصافي */
function payNote(st,d){
  if(d.status==="paid")return `اتصرف${d.paid_at?" يوم "+payWhen(d.paid_at):""}.`;
  if(d.status==="approved")return `اتعتمد${d.approved_at?" يوم "+payWhen(d.approved_at):""}، ولسه ما اتصرفش.`;
  return d.ended?"الشهر خلص ومستني اعتماد المدير.":"الشهر لسه ماشي. الأساسي محسوب كامل، والرقم بيتغير لحد آخر يوم.";
}

/* ---------- تاب المرتب ---------- */
function payTab(st,host){
  const p=st.pay||{},c=st.card,who=c.person,mgr=isMgr(),reload=()=>ppLoad(st);
  const adj=`<section class="card" id="ppadjs">${ppAdjList(st)}</section>`;
  if(p.err){host.innerHTML=`<div id="pyerr"></div>${adj}`;lkFail($("#pyerr"),p.err,reload);return}
  if(p.old||!p.d){host.innerHTML=`<div class="py-msg" role="status">${ppIc.pay}<span>${PAY_WAIT}</span></div>${adj}`;return}
  const d=p.d;
  if(!d.configured){
    host.innerHTML=`<div class="py-none">${ppIc.pay}<b>${mgr?"المرتب لسه ما اتحددش":"المدير لسه ما حددش مرتبك"}</b><span>${mgr?"حدد الأساسي ونسبة البيع والمواعيد، والكشف هيتحسب لوحده كل شهر.":"أول ما يحدده هتلاقي هنا صافي كل شهر بالتفصيل. حضورك ومبيعاتك بيتسجلوا عادي."}</span>${mgr?`<button type="button" class="btn cta" id="pyset">حدد المرتب</button>`:""}</div>${adj}`;
    if($("#pyset"))$("#pyset").onclick=()=>paySetup(who,st,reload);if($("#pyadvance"))$("#pyadvance").onclick=()=>advanceForm(who,st,reload);
    return;
  }
  /* البنود المفتوحة بتيجي من الكارت عشان ليها رقم للحذف. بعد الاعتماد: اللقطة زي ما هي */
  const open=d.status==="open",mine=k=>(c.adjust||[]).filter(a=>a.kind===k);
  const view=open?{...d,bonuses:mine("bonus"),deducts:mine("deduct")}:d;
  const moved=mgr&&d.live_net!=null&&Math.round(d.live_net*100)!==Math.round(d.net*100);
  host.innerHTML=`<section class="py-slip"><header class="py-top"><div><h3>صافي مرتب ${payMon(payYm(st.y,st.m))}</h3>${payBig(payNet(d))}</div>${payTag(d.status)}
    <p>${payNote(st,d)}${payNet(d)<0?" الخصومات والمسحوب أكتر من المستحق.":""}</p></header>
    ${payLedger(view,open&&(st.del||mgr))}
    <div class="py-acts"><button type="button" class="btn ghost" id="pyprint">${RC_IC.print}<span>طباعة أو مشاركة</span></button>${st.manage&&open?`<button type="button" class="chip" data-adj="bonus">إضافة بونص</button><button type="button" class="chip" data-adj="deduct">إضافة خصم</button>`:""}</div></section>
    ${moved?`<div class="py-msg warn">${ppIc.warn}<span>في حاجة اتعدلت بعد الاعتماد. لو اتحسب دلوقتي هيبقى <b>${payN(d.live_net)}</b> ج.م.${d.status==="approved"?" افتحه واعتمده تاني عشان يتغير.":""}</span></div>`:""}
    ${mgr?`<section class="card py-mgr"><h3>إدارة المرتب</h3>${open&&!d.ended?`<div class="muted">الاعتماد بيفتح أول ما الشهر يخلص.</div>`:""}<div class="py-btns">
      ${open&&d.ended?`<button type="button" class="btn cta" id="pyok">اعتماد المرتب</button>`:""}
      ${d.status==="approved"?`<button type="button" class="btn cta" id="pypaid">سجّل إنه اتصرف</button><button type="button" class="btn ghost" id="pyre">إعادة فتح</button>`:""}
      ${open?`<button type="button" class="chip" id="pyadvance">تسجيل سلفة</button>`:""}<button type="button" class="${open?"btn ghost":"chip"}" id="pyset">إعدادات المرتب</button></div>${paySummary(d)}</section>`:""}`;
  $("#pyprint").onclick=()=>paySlip(who,st,view);
  if(!mgr)return;
  wireAdvanceCancel(host,who,st,reload);
  $("#pyset").onclick=()=>paySetup(who,st,reload);if($("#pyadvance"))$("#pyadvance").onclick=()=>advanceForm(who,st,reload);
  const args={p_user:st.id,p_year:st.y,p_month:st.m},mon=payMon(payYm(st.y,st.m));
  if($("#pyok"))$("#pyok").onclick=()=>payAsk("اعتماد المرتب",`صافي ${esc(who.name)} في ${mon}: <b>${payN(d.net)} ج.م.</b>`,"بعد الاعتماد الأرقام بتثبت، وأي تعديل في الحضور أو البونص مش هيغيّرها إلا لو فتحته تاني.","اعتمد",async()=>{
    try{await ppRpc("app_pay_approve",{...args,p_expected_net:d.net})}
    catch(e){if(/^المرتب اتغير/.test(e.message)){closeSheet();toast(e.message,true);await reload();return}throw e}
    closeSheet();toast("المرتب اتعتمد");await reload();
  });
  if($("#pypaid"))$("#pypaid").onclick=()=>payAsk("المرتب اتصرف؟",`${esc(who.name)} استلم <b>${payN(d.net)} ج.م.</b> عن ${mon}.`,"ده تسجيل بس، مش بيعمل مصروف في الحسابات. وبعده الشهر ما بيتفتحش تاني.","أيوه اتصرف",async()=>{
    await ppRpc("app_pay_paid",args);closeSheet();toast("اتسجل إن المرتب اتصرف");await reload();
  });
  if($("#pyre"))$("#pyre").onclick=()=>payAsk("إعادة فتح الشهر",`مرتب ${esc(who.name)} في ${mon}`,"الكشف هيتحسب من جديد بآخر تعديلات، وهتحتاج تعتمده تاني.","افتحه",async()=>{
    await ppRpc("app_pay_reopen",args);closeSheet();toast("الشهر اتفتح تاني");await reload();
  });
}
/* الإعدادات اللي الكشف محسوب بيها */
function paySummary(d){
  const off=(d.off_days||[]).map(n=>(PAY_DAYS.find(x=>x[0]===Number(n))||[])[1]).filter(Boolean).join("، ");
  return `<dl class="pp-dl"><div><dt>معاد البداية</dt><dd>${d.shift_start?`${payClock(d.shift_start)} وسماح ${payMinN(d.grace_min)}`:"من غير معاد"}</dd></div><div><dt>الراحة</dt><dd>${off||"مفيش"}</dd></div>${d.track_from?`<div><dt>الغياب محسوب من</dt><dd>${ppDay(d.track_from,{day:"numeric",month:"long",year:"numeric"})}</dd></div>`:""}</dl>`;
}
const payClock=hm=>{const [h,m]=String(hm).split(":").map(Number);return `${num(h%12||12)}:${String(m||0).padStart(2,"0")} ${h<12?"ص":"م"}`};
function payAsk(title,line,hint,ok,fn){
  ppSheetOpen(title,`<h2>${esc(title)}</h2><p class="py-ask">${line}</p><div class="muted">${esc(hint)}</div>${ppButtons(ok)}`);
  ppBusy($("#ppok"),fn);
}

/* ---------- كشف للطباعة والمشاركة ---------- */
function paySlip(p,st,d){
  const mon=payMon(payYm(st.y,st.m));
  ppSheetOpen("كشف المرتب",`<div class="rc-top noprint"><button type="button" class="chip" data-x>→ رجوع</button><b>كشف المرتب</b></div>
  <article class="py-paper"><header><img src="brand.webp" alt="بيت الهنا" width="70" height="65"><div><b>${esc(p.name)}</b><span>${esc(p.job_name||"من غير وظيفة")} · ${esc(ppBranch(p))}</span><span>مرتب ${mon} · ${(PAY_ST[d.status]||PAY_ST.open)[0]}</span></div></header>
  ${payLedger(d,false)}<footer>${payDaysN(d.present_days)} حضور · ${Number(d.absence_days)?payDaysN(d.absence_days):"مفيش"} غياب · ${Number(d.late_days)?payDaysN(d.late_days):"مفيش"} تأخير</footer></article>
  <div class="rcacts noprint"><button type="button" class="btn cta" id="pyshare">${RC_IC.share}<span>مشاركة</span></button><button type="button" class="btn ghost" id="pypr">${RC_IC.print}<span>طباعة</span></button></div>`);
  $("#sh .box").classList.add("rcbox","py-box");
  $("#pypr").onclick=()=>window.print();
  $("#pyshare").onclick=async()=>{
    const text=payText(p,mon,d);
    if(navigator.share)try{await navigator.share({title:"كشف مرتب "+mon,text});return}catch(e){if(e.name==="AbortError")return}
    try{await navigator.clipboard.writeText(text);toast("الكشف اتنسخ، الصقه في أي رسالة")}catch(e){toast("المشاركة مش متاحة هنا. استخدم الطباعة.",true)}
  };
}
function payText(p,mon,d){
  const {plus,minus}=payLines(d),L=([t,,v,items],s)=>[`${t}: ${v?(v<0?"-":s):""}${payAbs(v)}`,...(items||[]).map(i=>`   ${String(i.day).slice(0,10)} ${i.note||""}: ${payAbs(i.amount)}`)];
  return [`بيت الهنا · كشف مرتب ${mon}`,p.name,"",...plus.flatMap(l=>L(l,"+")),`إجمالي المستحق: ${payAbs(d.gross)}`,"",...minus.flatMap(l=>L(l,"-")),`إجمالي الخصم: ${payAbs(d.total_deduct)}`,"",`الصافي: ${payNet(d)<0?"-":""}${payAbs(d.net)} ج.م. (${(PAY_ST[d.status]||PAY_ST.open)[0]})`].join("\n");
}

/* ---------- إعداد المرتب (المدير) ---------- */
/* النسخة السارية في شهر معين */
function payAt(g,ym){
  const all=[...(g.history||[]),g.current,...(g.upcoming||[])].filter(Boolean).filter(s=>s.month<=ym);
  return all.sort((a,b)=>a.month.localeCompare(b.month)).pop()||null;
}
async function paySetup(p,st,done){
  ppSheetOpen("إعداد المرتب",`<h2>إعداد المرتب</h2><div class="muted">${esc(p.name)}</div>${lkLoad(3)}<button type="button" class="btn ghost" data-x>إلغاء</button>`);
  const sh=$("#sh");let g;
  try{g=await ppRpc("app_pay_get",{p_user:p.user_id})||{}}
  catch(e){if(sh.isConnected){closeSheet();toast(payOld(e)?PAY_WAIT:e.message,true)}return}
  if(!sh.isConnected)return;
  const now=cairoDay(0),cy=+now.slice(0,4),cm=+now.slice(5,7),months=[];
  for(let i=-2;i<=3;i++)months.push(payYm(...payMonShift(cy,cm,i)));
  const view=payYm(st.y,st.m);if(!months.includes(view))months.push(view),months.sort();
  const start=view,fut=(g.upcoming||[]).map(s=>payMon(s.month));
  const nbox=(id,t,hint,x="")=>`<label>${t}<input type="number" id="${id}" min="0" step="any" inputmode="decimal" ${x}>${hint?`<small>${hint}</small>`:""}</label>`;
  ppSheetOpen("إعداد المرتب",`<h2>إعداد المرتب</h2><div class="muted">${esc(p.name)}</div><div class="pp-form">
  <section class="pp-grp"><h3>بيسري من شهر</h3><label class="py-wide"><span class="py-sr">الشهر</span><select id="pym">${months.map(m=>`<option value="${m}" ${m===start?"selected":""}>${payMon(m)}${m===payYm(cy,cm)?" (الحالي)":""}</option>`).join("")}</select><small>الشهور اللي قبله مش هتتغير.${fut.length?" وفي تعديل متسجل من "+fut.join(" و")+".":""}</small></label></section>
  <section class="pp-grp"><h3>المرتب</h3><label>نوع الأساسي<select id="pymode"><option value="monthly">شهري ثابت</option><option value="daily">يومي بحسب أيام الحضور</option></select></label>${nbox("pydaily","أجر يوم العمل","يتحسب مرة واحدة لكل يوم حضور؛ الغياب لا يُخصم مرة أخرى")}${nbox("pyb","الأساسي في الشهر","بالجنيه")}${nbox("pyp","نسبة من مبيعاته %","من مبيعاته من الكاشير بعد الخصم والمرتجع، من غير طلبات الموقع",'max="100"')}</section>
  <section class="pp-grp"><h3>المواعيد</h3><label>معاد بداية الشغل<input type="time" id="pys"><small>سيبه فاضي لو مالوش معاد ثابت</small></label>${nbox("pyg","السماح بالدقايق","بعده اليوم بيتحسب تأخير",'max="240"')}
    <fieldset class="py-off"><legend>أيام الراحة</legend><div>${PAY_DAYS.map(([v,t])=>`<label><input type="checkbox" name="pyo" value="${v}"><span>${t}</span></label>`).join("")}</div></fieldset></section>
  <section class="pp-grp"><h3>الخصم التلقائي</h3>${nbox("pya","عن كل يوم غياب","0 يعني مفيش خصم")}${nbox("pyl","عن كل يوم تأخير","0 يعني مفيش خصم")}<label class="py-wide">ابدأ حساب الغياب من<input type="date" id="pyt"><small>الأيام اللي قبله مش بتتحسب غياب</small></label></section>
  </div>${ppButtons("حفظ المرتب")}`);
  const fill=()=>{
    const s=payAt(g,$("#pym").value)||{},v=(id,x)=>$(id).value=x??"";
    v("#pymode",s.pay_mode||"monthly");v("#pydaily",s.daily_rate||0);v("#pyb",s.base||0);payMode();v("#pyp",s.sale_pct??0);v("#pys",s.shift_start);v("#pyg",s.grace_min??15);v("#pya",s.absence_amount??0);v("#pyl",s.late_amount??0);v("#pyt",s.track_from||now);
    document.querySelectorAll('#sh [name="pyo"]').forEach(b=>b.checked=(s.off_days||[]).map(Number).includes(+b.value));
  };
  const payMode=()=>{const daily=$("#pymode").value==="daily";$("#pydaily").closest("label").hidden=!daily;$("#pyb").closest("label").hidden=daily;$("#pya").disabled=daily;};
  $("#pymode").onchange=payMode;
  fill();
  /* اختيار الشهر بيعرض اللي ساري فيه، إلا لو المدير بدأ يكتب */
  let touched=false;$("#sh .pp-form").addEventListener("input",e=>{if(e.target.id!=="pym")touched=true});
  $("#pym").onchange=()=>{if(!touched)fill()};
  ppBusy($("#ppok"),async()=>{
    const val=(id,t,max)=>{const raw=$(id).value.trim(),n=raw===""?NaN:Number(raw);if(!(n>=0)||n>max){$(id).focus();throw new Error("راجع خانة "+t)}return n};
    const cfg={pay_mode:$("#pymode").value,daily_rate:val("#pydaily","الأجر اليومي",1e7),base:val("#pyb","الأساسي",1e7),sale_pct:val("#pyp","نسبة المبيعات (من 0 لـ 100)",100),shift_start:$("#pys").value||null,grace_min:val("#pyg","السماح (من 0 لـ 240 دقيقة)",240),
      off_days:[...document.querySelectorAll('#sh [name="pyo"]:checked')].map(b=>+b.value).sort(),absence_amount:val("#pya","خصم الغياب",1e6),late_amount:val("#pyl","خصم التأخير",1e6),track_from:$("#pyt").value};
    if(!Number.isInteger(cfg.grace_min))throw new Error("السماح لازم يكون دقايق صحيحة");
    if(cfg.off_days.length===7)throw new Error("مينفعش كل الأيام تبقى راحة");
    if(!cfg.track_from)throw new Error("اختار يوم بداية حساب الغياب");
    await ppRpc("app_pay_set",{p_user:p.user_id,p_month:$("#pym").value,p:cfg});
    closeSheet();toast("المرتب اتحفظ");await done();
  });
}

/* ---------- المرتبات: كل الموظفين في شهر (المدير بس) ---------- */
const payAll={y:0,m:0};
/* فتح شخص على تاب معين وشهر معين. ppPerson بتقراه مرة واحدة */
let payGo=null;
function openPayroll(arg){
  if(!isMgr()){toast("مش مسموح",true);render();return}
  navPush("openPayroll","all");
  const now=cairoDay(0),cur=[+now.slice(0,4),+now.slice(5,7)];
  if(!payAll.y||arg==="new")[payAll.y,payAll.m]=cur;
  $("#main").innerHTML=`<div id="pproot" class="pp py-all"><button type="button" class="chip pp-back" id="ppback">→ رجوع</button><div class="row pghead lk-head"><h2 class="sp">المرتبات<small id="pycnt"></small></h2></div>
  ${ppMonthBar()}<div id="pybody">${lkLoad(3)}</div></div>`;
  scrollTo(0,0);
  const root=$("#pproot"),go=d=>{[payAll.y,payAll.m]=payMonShift(payAll.y,payAll.m,d);load()};
  $("#ppprev").onclick=()=>go(-1);$("#ppnext").onclick=()=>go(1);
  async function load(){
    const seq=++ppSeq,{y,m}=payAll,alive=()=>seq===ppSeq&&root.isConnected;
    $("#ppmon").textContent=payMon(payYm(y,m));$("#ppnext").disabled=y===cur[0]&&m===cur[1];$("#pybody").classList.add("pp-dim");
    let a;
    try{a=await ppRpc("app_pay_all",{p_year:y,p_month:m});await ppSign((a.rows||[]).map(r=>r.photo)).catch(()=>{})}
    catch(e){if(!alive())return;$("#pybody").className="";$("#pycnt").textContent="";
      if(payOld(e))$("#pybody").innerHTML=`<div class="py-msg" role="status">${ppIc.pay}<span>المرتبات هتشتغل بعد تحديث النظام.</span></div>`;else lkFail($("#pybody"),e.message,load);return}
    if(!alive())return;
    $("#pybody").className="";payAllPaint(a,load);
  }
  return load();
}
function payAllPaint(a,load){
  const rows=[...(a.rows||[])].sort((x,z)=>z.configured-x.configured),t=a.totals||{},set=rows.filter(r=>r.configured),n=s=>set.filter(r=>r.status===s).length;
  $("#pycnt").textContent=rows.length?lkCount(rows.length,"موظف واحد","موظفين","موظفين","موظف")+(rows.length-set.length?" · "+num(rows.length-set.length)+" لسه ما اتحددش":""):"";
  if(!rows.length){$("#pybody").innerHTML=lkEmpty("users","مفيش موظفين في الشهر ده","جرّب شهر تاني.");return}
  const setBtn=r=>`<button type="button" class="chip" data-set="${esc(r.user_id)}">حدد المرتب</button>`;
  const cell=(r,k,s="")=>`<td>${r.configured?payN(r[k],Number(r[k])?s:""):"—"}</td>`;
  $("#pybody").innerHTML=`<section class="rp-lead"><span class="rp-lb">صافي مرتبات الشهر</span><img class="rp-logo" src="brand.webp" alt="">${payBig(Number(t.net)||0).replace("py-big","py-big rp-big")}<div class="muted">${a.ended?`${num(n("open"))} مستني اعتماد · ${num(n("approved"))} معتمد · ${num(n("paid"))} اتصرف`:"الشهر لسه ماشي، والأرقام بتتغير لحد آخره"}</div></section>
  <div class="ad-wrap py-wrap" tabindex="0" role="region" aria-label="جدول المرتبات"><table class="ad-t py-tb"><thead><tr><th scope="col">الموظف</th><th scope="col">الصافي</th><th scope="col">الحالة</th><th scope="col">الأساسي</th><th scope="col">نسبة البيع</th><th scope="col">المكافآت</th><th scope="col">الخصم</th></tr></thead>
  <tbody>${rows.map(r=>`<tr class="${r.configured?"":"none"}"><th scope="row"><button type="button" data-u="${esc(r.user_id)}">${ppPhoto(r)}<span><b>${esc(r.name)}</b><small>${esc(r.job||"من غير وظيفة")}${r.active===false?" · موقوف":""}</small></span></button>${r.configured?`<i class="py-m">${payTag(r.status)}</i>`:`<i class="py-m">${setBtn(r)}</i>`}</th><td class="net ${r.configured&&Number(r.net)<0?"neg":""}">${r.configured?payN(r.net):"—"}</td><td>${r.configured?payTag(r.status):setBtn(r)}</td>${cell(r,"base")}${cell(r,"commission","+")}${cell(r,"bonus","+")}${cell(r,"deductions","−")}</tr>`).join("")}</tbody>
  <tfoot><tr><th scope="row">الإجمالي</th><td class="net">${payN(t.net)}</td><td></td><td>${payN(t.base)}</td><td>${payN(t.commission)}</td><td>${payN(t.bonus)}</td><td>${payN(t.deductions,Number(t.deductions)?"−":"")}</td></tr></tfoot></table></div>
  <div class="muted py-hint">دوس على الموظف تشوف كشفه بالتفصيل.</div>
  <section class="card py-sum"><h3>الإجمالي بالتفصيل</h3><dl class="pp-dl">${[["الأساسي","base",""],["نسبة البيع","commission",""],["المكافآت","bonus",""],["الخصم","deductions","−"]].map(([l,k,s])=>`<div><dt>${l}</dt><dd>${payN(t[k],Number(t[k])?s:"")}</dd></div>`).join("")}</dl></section>`;
  exportMount($("#main .pghead"),()=>payrollExport(a));payrollBonusButton(rows,load);
  $("#pybody").querySelectorAll("tbody tr").forEach(tr=>tr.onclick=e=>{if(!e.target.closest("button"))tr.querySelector("[data-u]").click()});
  $("#pybody").querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>{payGo={id:b.dataset.u,y:payAll.y,m:payAll.m,tab:"pay"};openPerson(b.dataset.u)});
  $("#pybody").querySelectorAll("[data-set]").forEach(b=>b.onclick=()=>{const r=rows.find(x=>x.user_id===b.dataset.set);paySetup(r,payAll,load)});
}
