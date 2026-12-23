/* ---------- expenses ---------- */
const EXP_KIND={expense:"مصروف",personal:"استخدام شخصي",withdrawal:"مسحوبات"};
const expState={kind:"expense",amount:"",details:"",date:"",loc:"",req:null};
const wdState={kind:"personal",person:"",note:"",lines:new Map(),open:false,q:"",limit:20};
function wdLinesHtml(){if(!wdState.lines.size)return `<div class="muted">مفيش أصناف لسه</div>`;
  return [...wdState.lines].map(([id,q])=>{const p=S.byId.get(id);return `<div class="line"><div class="nm">${esc(p.name)} <span class="muted">${esc(p.code)} · ${esc(p.size_label||"")}</span></div><div class="step"><button data-wm="${id}">−</button><b>${num(q)}</b><button data-wp2="${id}">+</button></div></div>`}).join("")}
function wdTotal(){let t=0;for(const [id,q] of wdState.lines)t+=(S.byId.get(id).price||0)*q;return t}
function wireWdLines(){
  document.querySelectorAll("#wlines [data-wm]").forEach(b=>b.onclick=()=>{const id=b.dataset.wm,q=(wdState.lines.get(id)||0)-1;q<=0?wdState.lines.delete(id):wdState.lines.set(id,q);$("#wlines").innerHTML=wdLinesHtml();wdState.req=null;wireWdLines()});
  document.querySelectorAll("#wlines [data-wp2]").forEach(b=>b.onclick=()=>{const id=b.dataset.wp2;wdState.lines.set(id,(wdState.lines.get(id)||0)+1);$("#wlines").innerHTML=wdLinesHtml();wdState.req=null;wireWdLines()});
}
const expF={kind:"",per:""};
async function vExp(){
  const mgr=S.me.role==="manager";
  expState.loc=mgr?(expState.loc||S.loc):S.me.location_id;
  expState.date=expState.date||new Date().toLocaleDateString("en-CA",{timeZone:"Africa/Cairo"});
  $("#main").innerHTML=`<h2>المصروفات</h2><div class="card"><div class="chips" id="kchips">${Object.entries(EXP_KIND).map(([k,t])=>`<button class="chip ${expState.kind===k?"on":""}" data-k="${k}">${t}</button>`).join("")}</div>
  <div class="row" style="flex-wrap:wrap;margin-top:10px"><label class="sp">المبلغ<input type="number" id="ea" min="0" step="any" inputmode="decimal" placeholder="0" value="${esc(expState.amount)}" style="max-width:150px"></label>
  <label class="sp">التاريخ<input type="date" id="ed" value="${esc(expState.date)}" style="max-width:180px"></label>
  ${mgr?`<label class="sp">المكان<select id="el">${S.locs.map(l=>`<option value="${l.id}" ${l.id===expState.loc?"selected":""}>${esc(l.name)}</option>`).join("")}</select></label>`:`<label class="sp">المكان<div><b>${esc(locName(expState.loc))}</b></div></label>`}</div>
  <input type="text" id="et" placeholder="التفاصيل، مثلا: إيه المصروف؟" value="${esc(expState.details)}" style="margin:10px 0">
  <button class="btn cta" id="go" style="width:100%">تسجيل</button></div>
  <div class="card" style="margin-top:14px"><h2 style="margin-top:0">سحب منتجات</h2>
    <div class="chips" id="wchips"><button class="chip ${wdState.kind==="personal"?"on":""}" data-wk="personal">استخدام شخصي</button><button class="chip ${wdState.kind==="salary"?"on":""}" data-wk="salary">جزء من المرتب</button></div>
    <div class="row" style="flex-wrap:wrap;margin-top:10px">
      ${wdState.kind==="salary"?`<label class="sp">الموظف<select id="wp">${(S.staff.filter(s=>s.active&&s.location_id===expState.loc).map(s=>`<option ${wdState.person===s.name?"selected":""}>${esc(s.name)}</option>`).join(""))||`<option value="">مفيش موظفين في المكان ده</option>`}</select></label>`:`<label class="sp">الاسم<input type="text" id="wp" value="${esc(wdState.person)}" placeholder="اسم اللي خد المنتجات"></label>`}
      <label class="sp">التاريخ<input type="date" id="wdt" value="${esc(expState.date)}"></label>
    </div>
    <div style="margin-top:10px">
      <button type="button" class="wopen" id="wopen" aria-expanded="${wdState.open?"true":"false"}" aria-controls="wpanel"><span>اختار صنف</span><span class="whint">تفتح القائمة، وبدون كتابة</span></button>
      <div class="wpanel" id="wpanel" ${wdState.open?"":"hidden"}>
        <div class="whead"><b>القائمة</b><button type="button" class="wdone" id="wdone">تم</button></div>
        <input type="search" id="wq" placeholder="ابحث بالاسم أو الكود (اختياري)" style="margin-bottom:8px"><div id="wf"></div>
        <div class="muted wcount" id="wcount"></div>
        <div id="wlist"></div>
        <button type="button" class="wmore" id="wmore" hidden></button>
      </div>
    </div>
    <div id="wlines" style="margin-top:10px">${wdLinesHtml()}</div>
        <input type="text" id="wn" placeholder="ملاحظة (اختياري)" value="${esc(wdState.note)}" style="margin:10px 0">
    <button class="btn cta" id="wgo" style="width:100%">تسجيل السحب</button>
    <div class="muted" style="margin-top:8px">السحب بيخصم من مخزون المكان ومش بيتحسب بيع ولا مصروف نقدي.</div>
  </div>
  <div class="row" style="margin-top:22px"><h2 class="sp">آخر المصروفات</h2>${mgr?`<select id="ehl" style="max-width:220px"><option value="">كل الأماكن</option>${S.locs.map(l=>`<option value="${l.id}" ${l.id===S.expLoc?"selected":""}>${esc(l.name)}</option>`).join("")}</select>`:""}</div><div id="ehf"></div><div id="eh" class="table-wrap"></div>`;
  document.querySelectorAll("#kchips .chip").forEach(b=>b.onclick=()=>{expState.kind=b.dataset.k;document.querySelectorAll("#kchips .chip").forEach(x=>x.classList.toggle("on",x===b))});
  $("#ea").oninput=e=>expState.amount=e.target.value;
  $("#ed").onchange=e=>expState.date=e.target.value;
  $("#et").oninput=e=>expState.details=e.target.value;
  if($("#el"))$("#el").onchange=e=>expState.loc=e.target.value;
  if($("#ehl"))$("#ehl").onchange=e=>{S.expLoc=e.target.value;vExp()};
  document.querySelectorAll("#wchips .chip").forEach(b=>b.onclick=()=>{wdState.kind=b.dataset.wk;wdState.person="";vExp()});
  if($("#wp")){$("#wp").oninput=e=>wdState.person=e.target.value;$("#wp").onchange=e=>wdState.person=e.target.value;}
  if($("#wdt"))$("#wdt").onchange=e=>expState.date=e.target.value;
  if($("#wn"))$("#wn").oninput=e=>wdState.note=e.target.value;
  const wdRender=()=>{
    if(!$("#wlist"))return;
    const q=norm(wdState.q||"");
    const all=S.prods.filter(p=>(!wdState.cat||p.category===wdState.cat)&&(!q||norm(p.name).includes(q)||String(p.code).includes(q)));
    const lim=wdState.limit||20,shown=all.slice(0,lim);
    if($("#wcount"))$("#wcount").textContent=(q||wdState.cat)?("نتائج البحث: "+num(all.length)+" من "+num(S.prods.length)):("كل الأصناف: "+num(S.prods.length));
    $("#wlist").innerHTML=shown.map(p=>{const n=wdState.lines.get(p.id)||0;return `<button type="button" class="wpick${n?" on":""}" data-add="${p.id}" aria-label="أضف ${esc(p.name)} ${esc(p.size_label||"")}"><span class="wcode">${esc(p.code)}</span><span class="wmain"><span class="wname">${esc(p.name)}</span><span class="wsize">${esc(p.size_label||"")}</span></span><span class="wprice${p.price==null?" unset":""}">${p.price==null?"بدون سعر":money2(p.price)}</span><span class="wadd">${n?num(n):"أضف"}</span></button>`}).join("")||`<div class="muted" style="padding:8px">مفيش صنف بالاسم أو الكود ده</div>`;
    const more=$("#wmore");if(more){more.hidden=all.length<=lim;more.textContent="عرض باقي النتائج ("+num(Math.max(all.length-lim,0))+")"}
    $("#wlist").querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{const id=b.dataset.add;wdState.req=null;wdState.lines.set(id,(wdState.lines.get(id)||0)+1);$("#wlines").innerHTML=wdLinesHtml();wireWdLines();wdRender()});
  };
  const wdOpen=o=>{wdState.open=!!o;if($("#wpanel"))$("#wpanel").hidden=!o;if($("#wopen"))$("#wopen").setAttribute("aria-expanded",o?"true":"false");if(o){wdRender();setTimeout(()=>{if($("#wq"))$("#wq").focus()},30)}};
  if($("#wopen"))$("#wopen").onclick=()=>wdOpen(!wdState.open);
  if($("#wdone"))$("#wdone").onclick=()=>wdOpen(false);
  if($("#wq")){$("#wq").value=wdState.q||"";$("#wq").oninput=e=>{wdState.q=e.target.value;wdState.limit=20;wdRender()}}
  if($("#wmore"))$("#wmore").onclick=()=>{wdState.limit=(wdState.limit||20)+40;wdRender()};
  fbar($("#wf"),wdState,[{k:"cat",opts:catOpts()}],()=>{wdState.limit=20;wdRender()});
  wdRender();
  wireWdLines();
  if($("#wgo"))$("#wgo").onclick=async e=>{
    if(!wdState.lines.size){toast("ضيف صنف واحد على الأقل",true);return}
    if(wdState.kind==="salary"&&!wdState.person){toast("اختار الموظف",true);return}
    e.target.disabled=true;
    const items=[...wdState.lines].map(([product_id,qty])=>({product_id,qty}));
    const req=wdState.req=wdState.req||uid();
    const {error}=await sb.rpc("app_withdrawal_add",{p_location:expState.loc,p_kind:wdState.kind,p_person:wdState.person||null,p_items:items,p_note:wdState.note||null,p_date:expState.date,p_request:req});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    wdState.req=null;wdState.lines.clear();wdState.note="";await refreshStock();vExp();toast("اتسجل السحب واتخصم من المخزون");
  };
  $("#go").onclick=async e=>{
    const amt=Number(expState.amount);
    if(!(amt>0)){toast("اكتب المبلغ",true);return}
    if(!expState.date){toast("اختار التاريخ",true);return}
    e.target.disabled=true;
    expState.req=expState.req||uid();
    const {error}=await sb.rpc("app_add_expense",{p_location:expState.loc,p_kind:expState.kind,p_amount:amt,p_details:expState.details||null,p_date:expState.date,p_request:expState.req});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    expState.req=null;expState.amount="";expState.details="";toast("اتسجل");vExp()};
  let q=sb.from("expenses").select("*").order("expense_date",{ascending:false}).order("created_at",{ascending:false}).limit(100);
  if(mgr&&S.expLoc)q=q.eq("location_id",S.expLoc);
  if(expF.kind)q=q.eq("kind",expF.kind);
  if(expF.per){const n=Number(expF.per);q=n===1?q.eq("expense_date",cairoDay(1)):q.gte("expense_date",cairoDay(n?n-1:0))}
  fbar($("#ehf"),expF,[{k:"kind",opts:[["","كل الأنواع"],...Object.entries(EXP_KIND)]},{k:"per",opts:PERIOD}],()=>vExp());
  const {data,error}=await q;
  if(error||!$("#eh"))return;
  $("#eh").innerHTML=`<table><thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th class="l">التفاصيل</th>${mgr?"<th>المكان</th>":""}<th>سجّله</th></tr></thead><tbody>${(data||[]).map(x=>`<tr><td style="white-space:nowrap">${esc(new Date(x.expense_date+"T00:00:00Z").toLocaleDateString("ar-EG",{day:"numeric",month:"short",timeZone:"UTC"}))}</td><td><span class="tag ${x.kind==="expense"?"out":""}">${EXP_KIND[x.kind]||x.kind}</span></td><td dir="ltr"><b>${money2(x.amount)}</b></td><td class="l">${esc(x.details||"")}</td>${mgr?`<td>${esc(locName(x.location_id))}</td>`:""}<td>${esc(x.recorded_by||"")}</td></tr>`).join("")||`<tr><td colspan="6" class="muted">مفيش مصروفات مطابقة</td></tr>`}</tbody></table>`;
}
async function vWithdraw(){
  const loc=S.loc;
  const val=()=>[...wd2.lines].reduce((a,[id,q])=>a+((S.byId.get(id)||{}).price||0)*q,0);
  $("#main").innerHTML=`<h2>سحب منتجات</h2><div class="card">
   <div class="row" style="flex-wrap:wrap;gap:8px"><span class="muted sp">النوع</span>
     <button class="chip ${wd2.kind==="personal"?"on":""}" data-k="personal">استخدام شخصي</button>
     <button class="chip ${wd2.kind==="salary"?"on":""}" data-k="salary">خصم من المرتب</button></div>
   <div class="muted" style="margin-top:6px">القيمة بتتحسب بسعر الصنف المسجل وبتتثبت وقت السحب.</div>
   <div id="ed" style="margin-top:8px"></div>
   <input type="text" id="nt" placeholder="ملاحظة (اختياري)" value="${esc(wd2.note)}" style="margin:10px 0">
   <div class="row"><b class="sp" id="val">قيمة السحب ${money2(val())}</b><button class="btn cta" id="go">تسجيل السحب</button></div>
   <div class="muted" style="margin-top:8px">بيخصم من مخزون ${esc(locShort(loc))}، وبيوصل إشعار للمدير فوراً.</div></div>
   <h2 style="margin-top:22px">آخر السحوبات</h2><div id="hist" class="table-wrap"><div class="muted">جاري التحميل...</div></div>`;
  const upd=()=>{const v=$("#val");if(v)v.textContent="قيمة السحب "+money2(val())};
  document.querySelectorAll("[data-k]").forEach(b=>b.onclick=()=>{wd2.kind=b.dataset.k;wd2.req=null;vWithdraw()});
  $("#nt").oninput=e=>{wd2.note=e.target.value;wd2.req=null};
  vpick($("#ed"),wd2,loc);upd();
  $("#ed").addEventListener("input",upd);$("#ed").addEventListener("click",()=>setTimeout(upd,0));
  $("#go").onclick=async e=>{
    if(!wd2.lines.size){toast("ضيف أصناف الأول",true);return}
    e.target.disabled=true;
    const items=[...wd2.lines].map(([product_id,qty])=>({product_id,qty}));
    wd2.req=wd2.req||uid();
    const {error}=await sb.rpc("app_withdrawal_staff",{p_location:loc,p_kind:wd2.kind,p_items:items,p_note:wd2.note||null,p_date:null,p_request:wd2.req});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    wd2.lines.clear();wd2.note="";wd2.req=null;await refreshStock();
    toast("اتسجل السحب واتخصم من المخزون، والمدير اتبعتله إشعار");vWithdraw();
  };
  try{
    const wd=await rows(sb.from("withdrawals").select("*").order("created_at",{ascending:false}).limit(20));
    const ids=wd.map(w=>w.id);
    const its=ids.length?await rows(sb.from("withdrawal_items").select("*").in("withdrawal_id",ids)):[];
    const byId=new Map();its.forEach(i=>{const a=byId.get(i.withdrawal_id)||[];a.push(i);byId.set(i.withdrawal_id,a)});
    $("#hist").innerHTML=`<table class="vt"><thead><tr><th>الوقت</th><th>النوع</th><th class="l">الأصناف</th><th>القيمة</th></tr></thead><tbody>${wd.map(w=>{const l=byId.get(w.id)||[];const nm=l.map(i=>{const p=S.byId.get(i.product_id);return (p?esc(p.name):"؟")+" ×"+num(i.qty)}).join(" · ");const tot=w.total!=null?w.total:l.reduce((a,i)=>a+(i.price||0)*i.qty,0);return `<tr><td>${esc(qDate(w.created_at))}</td><td><span class="tag">${w.kind==="salary"?"من المرتب":"شخصي"}</span></td><td class="l">${nm||"—"}<div class="muted">${esc(w.note||"")} · ${esc(w.person||"")}</div></td><td class="nw">${money(tot)}</td></tr>`}).join("")||`<tr><td colspan="4" class="muted">لسه مفيش سحوبات</td></tr>`}</tbody></table>`;
  }catch(e){$("#hist").innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}
