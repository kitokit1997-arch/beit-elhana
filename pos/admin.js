/* ---------- الإدارة: الوظايف، الفروع، الشحن، الإعدادات ----------
   ad مشترك · jb الوظايف · lo الفروع · zn الشحن · st الإعدادات */
const adSvg=p=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const adIc={
  off:adSvg('<path d="M4 4l16 16M9.9 5.8A9.5 9.5 0 0 1 12 5.5c5 0 8.3 4 9.5 6.5a14 14 0 0 1-2.8 3.7M6.3 7.7A14 14 0 0 0 2.5 12c1.2 2.5 4.5 6.5 9.5 6.5a9 9 0 0 0 4.2-1"/>'),
  eye:adSvg('<path d="M2.5 12C3.7 9.5 7 5.5 12 5.5s8.3 4 9.5 6.5c-1.2 2.5-4.5 6.5-9.5 6.5S3.7 14.5 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  pen:ic.pen,
  del:adSvg('<path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5"/>'),
  lock:adSvg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
  ok:adSvg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  go:adSvg('<path d="m14.5 6-6 6 6 6"/>'),
  pct:adSvg('<path d="M6 18 18 6"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>')
};
const adNo=()=>{$("#main").innerHTML=lkEmpty("shield","مفيش صلاحية للصفحة دي")};
const adBack=`<button type="button" class="chip ad-back" id="adback">→ رجوع</button>`;
const adN=v=>Number(v)||0;
const adInt=n=>num(Math.round(adN(n)));

/* تعديلات لسه ما اتحفظتش: بتفضل لو خرج من الصفحة ورجع، وبتتمسح لو الأصل اتغيّر أو الحساب اتغيّر */
const adDrafts=new Map();
function adDraft(key,orig){
  const base=JSON.stringify(orig),d=adDrafts.get(key);
  if(d&&d.base===base&&d.u===S.me.user_id)return d;
  const n={u:S.me.user_id,base,v:JSON.parse(base)};adDrafts.set(key,n);return n;
}
const adDirty=d=>JSON.stringify(d.v)!==d.base;
/* شريط الحفظ: بيظهر بس لما في تغيير */
const adBarHtml=`<div class="ad-bar" id="adbar" hidden><span class="sp" role="status">في تغييرات لسه ما اتحفظتش</span><button type="button" class="btn ghost" id="adundo">رجّع القديم</button><button type="button" class="btn cta" id="adsave">حفظ</button></div>`;
function adBar(d,{save,reset}){
  const bar=$("#adbar"),paint=()=>{bar.hidden=!adDirty(d)};
  $("#adundo").onclick=()=>{d.v=JSON.parse(d.base);reset();paint()};
  $("#adsave").onclick=async()=>{
    const b=$("#adsave");b.disabled=true;b.textContent="بيتحفظ…";
    try{await save()}catch(e){toast(e.message,true)}
    if(b.isConnected){b.disabled=false;b.textContent="حفظ";paint()}
  };
  paint();return paint;
}
async function adSetting(k,v){
  const {error}=await sb.rpc("app_setting_set",{p_key:k,p_value:v});
  if(error)throw error;S.settings.set(k,v);
}
/* خانة نص بتطول مع الكلام، عشان الاسم الطويل يبان كله */
const adGrow=t=>{t.style.height="0";t.style.height=t.scrollHeight+3+"px"};
const adGrowAll=()=>document.querySelectorAll("#main textarea[data-grow]").forEach(t=>{if(t.offsetParent)adGrow(t)});
addEventListener("resize",adGrowAll);
/* قفل الصفحة أو إعادة تحميلها وفي حاجة لسه ما اتحفظتش */
addEventListener("beforeunload",e=>{if(!S.me)return;if(jb.cur.size||$("#adbar")&&!$("#adbar").hidden)e.preventDefault()});

/* ==================== الوظايف والصلاحيات ==================== */
const JB_LV=[["مخفي",adIc.off,"الصفحة مش ظاهرة"],["يشوف",adIc.eye,"يشوف بس"],["يعدل",adIc.pen,"يشوف ويعدّل"],["يحذف",adIc.del,"يشوف ويعدّل ويحذف"]];
const JB_WAIT=1000;
/* cur: الخانات اللي اتغيرت ولسه ما اتأكدتش: "وظيفة|صفحة" ← {j,k,lv,t}. q: الحفظ واحد ورا التاني */
const jb={seq:0,jobs:[],cur:new Map(),q:Promise.resolve(),undo:[],old:false,note:null,focus:""};
const jbJob=key=>jb.jobs.find(j=>j.key===key);
const jbSaved=(j,k)=>adN((j.perms||{})[k]);
const jbLv=(j,k)=>{const e=jb.cur.get(j.key+"|"+k);return e?e.lv:jbSaved(j,k)};
const jbKeys=()=>PERM_SECTIONS.map(([t,ks])=>[t,ks.filter(k=>permKeys().includes(k))]).filter(x=>x[1].length);
const jbChip=lv=>`<span class="jb-lv lv${lv}">${JB_LV[lv][1]}<b>${JB_LV[lv][0]}</b></span>`;

async function vJobs(){
  if(!can("jobs"))return adNo();
  const seq=++jb.seq,mgr=isMgr();
  $("#main").innerHTML=`<div id="jbroot"><div class="row pghead lk-head"><h2 class="sp">الوظايف والصلاحيات</h2>${mgr?`<button type="button" class="chip" id="jbaudit">سجل الصلاحيات</button><button type="button" class="btn" id="jbnew" disabled>+ وظيفة</button>`:""}</div>
    <div class="jb-key"><span class="jb-keyt">${mgr?"كل ضغطة على الخانة بتجيب اللي بعدها، والحفظ لوحده":"للعرض بس. المدير هو اللي بيعدّل"}</span><span class="jb-keys">${JB_LV.map((x,i)=>`<span title="${x[2]}">${jbChip(i)}</span>`).join(`<i aria-hidden="true">←</i>`)}</span></div>
    <div id="jbl"><div class="ad-sk" aria-label="جاري التحميل"></div></div>
    <div class="ad-bar" id="jbbar" hidden></div></div>`;
  if($("#jbaudit"))$("#jbaudit").onclick=accessAudit;
  jbBar();
  /* حفظ لسه شغال من قبل كده: الجدول يستناه عشان ما يقراش القيمة القديمة */
  jbFlush();await jb.q;
  let jobs;
  try{jobs=await ppRpc("app_jobs")}
  catch(e){if(seq===jb.seq&&$("#jbl"))odErr($("#jbl"),e.message,vJobs);return}
  if(seq!==jb.seq||!$("#jbl"))return;
  /* المدير العام صلاحيته ثابتة، فعموده آخر واحد */
  jb.jobs=(jobs||[]).sort((a,b)=>(a.key==="gm")-(b.key==="gm")||(a.sort||0)-(b.sort||0));ppJobs=jb.jobs;
  if(mgr){$("#jbnew").disabled=false;$("#jbnew").onclick=()=>jbForm(null)}
  jbPaint();
}
function jbPaint(){
  const mgr=isMgr(),l=jb.jobs;
  $("#jbl").innerHTML=`<div class="ad-wrap jb-wrap" tabindex="0" role="region" aria-label="جدول الصلاحيات"><table class="ad-t jb-t"><thead><tr><th scope="col" class="jb-pg">الصفحة</th>${l.map(j=>{
    const inner=`<b>${esc(j.name)}</b><small>${num(adN(j.people))} موظف</small><small>${j.all_locs||j.key==="gm"?"كل الفروع":"فرعه بس"}</small>`;
    return `<th scope="col" data-col="${esc(j.key)}" class="${j.name.length>16?"wide":""}">${mgr&&j.key!=="gm"?`<button type="button" class="jb-h" data-job="${esc(j.key)}" aria-label="تعديل اسم وفروع ${esc(j.name)}">${inner}<i>${adIc.pen}</i></button>`:`<span class="jb-h">${inner}</span>`}</th>`}).join("")}</tr></thead>
    <tbody>${jbKeys().map(([t,ks])=>`<tr class="jb-sec"><th scope="rowgroup">${esc(t)}</th><td colspan="${l.length}"></td></tr>`+ks.map(k=>`<tr><th scope="row" class="jb-pg">${esc(PERM_T[k])}</th>${l.map(j=>jbCell(j,k)).join("")}</tr>`).join("")).join("")}</tbody></table></div>`;
  $("#jbl").onclick=e=>{
    const c=e.target.closest("[data-k]"),h=e.target.closest("[data-job]");
    if(c)jbTap(c.dataset.j,c.dataset.k);else if(h)jbForm(jbJob(h.dataset.job));
  };
  if(jb.focus){
    const th=[...document.querySelectorAll("#jbl [data-col]")].find(x=>x.dataset.col===jb.focus),w=$(".jb-wrap");jb.focus="";
    if(th){const a=th.getBoundingClientRect(),b=w.getBoundingClientRect(),p=$(".jb-pg").offsetWidth;w.scrollLeft+=a.right-(b.right-p);th.classList.add("hot")}
  }
}
function jbCell(j,k){
  if(j.key==="gm")return `<td><span class="jb-lv lv3 jb-gm" aria-label="المدير العام: كل حاجة">${adIc.lock}<b>كامل</b></span></td>`;
  const lv=jbLv(j,k);
  if(!isMgr())return `<td>${jbChip(lv)}</td>`;
  if(k in ACTION_RULES)return `<td><button type="button" class="jb-c" data-j="${esc(j.key)}" data-k="${k}">${lv>0?"مسموح":"ممنوع"}</button></td>`;
  return `<td><button type="button" class="jb-c" data-j="${esc(j.key)}" data-k="${k}" aria-label="${esc(PERM_T[k]+"، "+j.name+": "+JB_LV[lv][2]+". اضغط للي بعده")}">${jbChip(lv)}</button></td>`;
}
function jbPaintCell(j,k){
  const b=[...document.querySelectorAll(`#jbl [data-k="${k}"]`)].find(x=>x.dataset.j===j.key);if(!b)return;
  const lv=jbLv(j,k);b.innerHTML=k in ACTION_RULES?(lv>0?"مسموح":"ممنوع"):jbChip(lv);
  b.setAttribute("aria-label",PERM_T[k]+"، "+j.name+": "+JB_LV[lv][2]+". اضغط للي بعده");
}
function jbTap(key,k){
  const j=jbJob(key);if(!j||!isMgr()||key==="gm")return;
  jbPut(j,k,k in ACTION_RULES?(jbLv(j,k)>0?0:1):(jbLv(j,k)+1)%4,JB_WAIT);
}
function jbPut(j,k,lv,wait,undo=false){
  const id=j.key+"|"+k,e=jb.cur.get(id)||{j,k,t:0};
  clearTimeout(e.t);e.j=j;e.lv=lv;e.undo=undo;
  /* آخر خانة اتلمست بتبقى آخر الطابور، عشان التراجع يرجّعها هي */
  jb.cur.delete(id);jb.cur.set(id,e);
  e.t=wait?setTimeout(()=>{e.t=0;jbSave(id)},wait):0;
  if(!wait)jbSave(id);
  jbPaintCell(j,k);jbBar();
}
/* المستويات اللي في النص ما بتتبعتش: الحفظ بياخد آخر قيمة وقفت عندها الخانة */
function jbSave(id){jb.q=jb.q.then(()=>jbSend(id)).catch(()=>{})}
async function jbSend(id){
  const e=jb.cur.get(id);if(!e||e.t)return;  /* اتلمست تاني: المؤقت الجديد هيحفظ */
  const {j,k,lv,undo}=e,from=jbSaved(j,k);
  if(lv===from){jb.cur.delete(id);jbBar();return}
  let err=null;
  try{
    let r=null;
    if(!jb.old){
      const x=await sb.rpc("app_job_perm_set",{p_key:j.key,p_perm:k,p_level:lv});
      if(noFn(x.error))jb.old=true;else if(x.error)throw x.error;else r=x.data;
    }
    /* قبل تحديث القاعدة: حفظ الوظيفة كلها بالقيم المحفوظة + الخانة دي بس */
    if(jb.old)await ppRpc("app_job_save",{p_key:j.key,p_name:j.name,p_all_locs:!!j.all_locs,p_perms:{...jbPerms(j),[k]:lv}});
    r=r&&r.perms||r;
    j.perms={...j.perms,...(r&&typeof r==="object"?r:{}),[k]:lv};
  }catch(x){err=x}
  const same=e.lv===lv&&!e.t;
  if(same)jb.cur.delete(id);
  if(err){
    if(undo)jb.undo.push({j,k,from:lv});
    jb.note={bad:true,t:`${j.name} · ${PERM_T[k]}: ما اتحفظش${same?" ورجع زي ما كان":""}`};
    toast(jb.note.t+". "+err.message,true);
  }else{
    if(!undo)jb.undo.push({j,k,from});
    jb.note={t:`${j.name} · ${PERM_T[k]}: ${JB_LV[lv][0]}`};
  }
  if($("#jbl"))for(const [,ks] of jbKeys())for(const x of ks)if(x===k||!err)jbPaintCell(j,x);
  jbBar();
}
const jbPerms=j=>Object.fromEntries(permKeys().map(k=>[k,jbSaved(j,k)]));
/* الخروج من الصفحة: المستني بيتحفظ على طول */
function jbFlush(){for(const [id,e] of jb.cur)if(e.t){clearTimeout(e.t);e.t=0;jbSave(id)}}
document.addEventListener("click",e=>{if(jb.cur.size&&!e.target.closest("#jbroot"))jbFlush()},true);
addEventListener("popstate",jbFlush);addEventListener("pagehide",jbFlush);
document.addEventListener("visibilitychange",()=>{if(document.hidden)jbFlush()});
function jbUndo(){
  const wait=[...jb.cur].filter(([,e])=>e.t).pop();
  if(wait){
    const [id,e]=wait;clearTimeout(e.t);e.t=0;
    /* لو قيمة قبلها بتتحفظ دلوقتي، jbSend هيقارن ويرجّعها */
    e.lv=jbSaved(e.j,e.k);jbSave(id);jbPaintCell(e.j,e.k);jbBar();return;
  }
  const u=jb.undo.pop();if(!u)return;
  jbPut(jbJob(u.j.key)||u.j,u.k,u.from,0,true);
}
function jbBar(){
  const bar=$("#jbbar");if(!bar)return;
  const busy=jb.cur.size>0,n=jb.note;
  bar.hidden=!busy&&!n;if(bar.hidden)return;
  const st=busy?"busy":n.bad?"bad":"ok";
  if(!bar.firstChild){bar.innerHTML=`<i class="jb-st" aria-hidden="true"></i><span class="sp" role="status"></span><button type="button" class="btn ghost">${ic.ret}تراجع</button>`;bar.lastChild.onclick=jbUndo}
  bar.dataset.st=st;bar.children[0].innerHTML=st==="ok"?adIc.ok:st==="bad"?"!":"";
  bar.children[1].innerHTML=busy?"بيتحفظ…":`<b>${n.bad?"محاولة فشلت":"اتحفظ"}</b> <span>${esc(n.t)}</span>`;
  bar.children[2].disabled=!jb.undo.length&&![...jb.cur.values()].some(e=>e.t);
}
/* اسم الوظيفة وفروعها. الصلاحيات من الجدول */
function jbForm(j){
  jbFlush();
  ppSheetOpen(j?"تعديل وظيفة":"وظيفة جديدة",`<h2>${j?"تعديل وظيفة":"وظيفة جديدة"}</h2><div class="pp-form">
    <label>اسم الوظيفة<input type="text" id="jbn" maxlength="60" value="${esc(j?j.name:"")}"></label>
    ${j?"":`<label>صلاحياتها تبدأ زي<select id="jbfrom"><option value="">كله مخفي</option>${jb.jobs.filter(x=>x.key!=="gm").map(x=>`<option value="${esc(x.key)}">${esc(x.name)}</option>`).join("")}</select></label>`}
    <label class="pp-check"><input type="checkbox" id="jba" ${j&&j.all_locs?"checked":""}>كل الفروع</label></div>
    <div class="muted">${j?"التغيير بيسري على كل اللي على الوظيفة دي.":"بعد الحفظ عدّل صلاحياتها من الجدول."}</div>${ppButtons("حفظ")}`);
  const key=j?j.key:"job_"+uid().slice(0,8);
  ppBusy($("#ppok"),async()=>{
    const name=$("#jbn").value.trim(),all=$("#jba").checked,src=j||jbJob($("#jbfrom").value);
    if(!name){toast("اكتب اسم الوظيفة",true);return}
    await jb.q;
    await ppRpc("app_job_save",{p_key:key,p_name:name,p_all_locs:all,p_perms:jbPerms(src||{perms:{}})});
    closeSheet();toast("اتحفظ");jb.focus=key;if(S.view==="jobs")vJobs();
  });
}

/* ==================== الفروع ==================== */
const LO_PER=[["0","النهارده"],["7","7 أيام"],["month","الشهر"],["last","الشهر اللي فات"],["custom","مخصص"]];
const LO_MAX=92;
const lo={per:"month",from:"",to:"",seq:0,id:"",tab:"over",card:null,err:null,team:null,teamSeq:0,st:{q:"",cat:""}};
const isOd=id=>String(id).startsWith("od-");
const loOk=()=>pageOk("locs"),loNums=()=>isMgr()||can("rep");
const loAdd=(day,n)=>{const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const loLen=r=>Math.round((Date.parse(r.to)-Date.parse(r.from))/864e5)+1;
const loDay=(d,o={day:"numeric",month:"short"})=>new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG-u-nu-latn",{...o,timeZone:"UTC"});
function loRange(){
  const t=cairoDay(0),m=t.slice(0,8)+"01";
  if(lo.per==="0")return {from:t,to:t};
  if(lo.per==="7")return {from:cairoDay(6),to:t};
  if(lo.per==="last"){const e=loAdd(m,-1);return {from:e.slice(0,8)+"01",to:e}}
  if(lo.per==="custom")return {from:lo.from||m,to:lo.to||t};
  return {from:m,to:t};
}
const loSpan=r=>r.from===r.to?loDay(r.from,{weekday:"long",day:"numeric",month:"long"}):`من ${loDay(r.from)} لـ ${loDay(r.to)}`;
function loPeriod(host,cb){
  const r=loRange(),t=cairoDay(0);
  host.innerHTML=`<div class="lo-per" role="group" aria-label="الفترة">${LO_PER.map(([k,n])=>`<button type="button" class="chip ${k===lo.per?"on":""}" aria-pressed="${k===lo.per}" data-p="${k}">${n}</button>`).join("")}</div>
    ${lo.per==="custom"?`<div class="lo-cust"><label>من<input type="date" id="lofrom" value="${r.from}" max="${t}"></label><label>لحد<input type="date" id="loto" value="${r.to}" max="${t}"></label></div>`:`<div class="muted lo-span">${loSpan(r)}</div>`}`;
  host.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{
    const k=b.dataset.p;if(k===lo.per&&k!=="custom")return;
    if(k==="custom"&&lo.per!=="custom"){const c=loRange();lo.from=c.from;lo.to=c.to}
    lo.per=k;loPeriod(host,cb);host.querySelector(`[data-p="${k}"]`).focus({preventScroll:true});cb()});
  if(lo.per!=="custom")return;
  const set=()=>{
    const f=$("#lofrom").value,x=$("#loto").value;if(!f||!x)return;
    const bad=x<f?"تاريخ النهاية قبل البداية":loLen({from:f,to:x})>LO_MAX?`أقصى مدة ${LO_MAX} يوم`:x>t?"التاريخ ده لسه ما جاش":"";
    if(bad){toast(bad,true);return}
    lo.from=f;lo.to=x;cb();
  };
  $("#lofrom").onchange=$("#loto").onchange=set;
}
const loErrTxt=e=>noFn(e)?"أرقام المبيعات والصافي محتاجة تحديث القاعدة. الموظفين والصلاحيات والمخزون شغالين.":e.message==="norep"?"أرقام المبيعات محتاجة صلاحية التقارير.":"أرقام المبيعات ما اتحمّلتش. "+e.message;
async function loCard(id,r){
  if(!loNums())throw new Error("norep");
  const c=await ppRpc("app_loc_card",{p_location:id,p_from:r.from,p_to:r.to});
  if(!c)throw new Error("مفيش بيانات");
  return c;
}
/* المبيعات بعد المرتجع. المرتجع ممكن يوصل رقم أو {count,total} */
const loRet=s=>typeof s.returns==="object"&&s.returns?adN(s.returns.total):adN(s.returns);
function loStock(id){let n=0,has=false;for(const [k,q] of S.stock)if(k.startsWith(id+"|")){has=true;n+=adN(q)}return has?n:null}
const loTeam=(l,id)=>l.filter(p=>p.active!==false&&(p.location_id===id||(p.locs||[]).includes(id)));
/* الموظفين والوظايف: للصلاحيات، وبديل لو كارت الفرع مش موجود */
function loPeople(){
  return Promise.all([can("people")?ppRpc("app_people").catch(()=>null):null,can("people")||can("jobs")?ppRpc("app_jobs").catch(()=>null):null]).then(([people,jobs])=>({people,jobs}));
}
/* مدة الأوبن داي. القديم تاريخه في رقمه */
function loOdSpan(id,o){
  if(o&&o.from)return {from:o.from,to:o.to||o.from};
  const m=/^od-(\d{4})(\d{2})(\d{2})/.exec(id);return m?{from:m.slice(1).join("-"),to:m.slice(1).join("-")}:null;
}

async function vLocs(){
  if(!loOk())return adNo();
  $("#main").innerHTML=`<div id="loroot"><div class="row pghead lk-head"><h2 class="sp">الفروع</h2>${odOk()?`<button type="button" class="btn cta" id="loodnew">+ أوبن داي</button>`:""}</div>
    <div id="loper"></div><div id="lomsg"></div><div id="lolist"></div>
    <p class="muted lo-note">الصافي = المبيعات بعد المرتجع ناقص المصروفات. مش ربح، لأن سعر الشراء مش متسجل في النظام.</p></div>`;
  if($("#loodnew"))$("#loodnew").onclick=()=>{odDraft=null;odNew("new")};
  loPeriod($("#loper"),loList);
  return loList();
}
async function loList(){
  const seq=++lo.seq,r=loRange(),host=$("#lolist"),alive=()=>seq===lo.seq&&host.isConnected;
  if(!host)return;
  if(host.firstChild)host.classList.add("ad-dim");else host.innerHTML=`<div class="ad-sk" aria-label="جاري التحميل"></div>`;
  const ods=odOk()?await odFetch().catch(()=>null):null;
  if(!alive())return;
  const odOf=id=>(ods||[]).find(o=>o.location_id===id),live=o=>o&&(o.state==="active"||o.state==="scheduled");
  const near=l=>{const s=loOdSpan(l.id,odOf(l.id));return !s||s.from<=r.to&&s.to>=r.from};
  const all=myLocs(),want=all.filter(l=>!isOd(l.id)||near(l)||live(odOf(l.id)));
  const [cards,team]=await Promise.all([Promise.all(want.map(l=>loCard(l.id,r).then(c=>({l,c}),e=>({l,e})))),can("people")?ppRpc("app_people").catch(()=>null):null]);
  if(!alive())return;
  const bad=cards.find(x=>x.e);
  $("#lomsg").innerHTML=bad?`<div class="card lo-msg"><span>${esc(loErrTxt(bad.e))}</span>${noFn(bad.e)||bad.e.message==="norep"?"":`<button type="button" class="chip">جرّب تاني</button>`}</div>`:"";
  if($("#lomsg .chip"))$("#lomsg .chip").onclick=loList;
  const row=({l,c})=>{
    const o=odOf(l.id),s=c&&c.sales||{},pcs=c&&c.stock?adN(c.stock.pieces):o?odSum(o.items,"left"):loStock(l.id);
    return {l,o,od:isOd(l.id),c,sales:c?adN(s.total):null,net:c?adN(c.net):null,busy:!!c&&(adN(s.count)>0||adN(c.expenses)>0),
      staff:o?(o.users||[]).length:c?(c.staff||[]).filter(p=>p.active!==false).length:team?loTeam(team,l.id).length:null,pcs};
  };
  const rows=cards.map(row),br=rows.filter(x=>!x.od&&(!x.l.closed||x.busy)),
    od=rows.filter(x=>x.od&&(live(x.o)||!x.o&&!x.l.closed||x.busy||x.o&&near(x.l)));
  const n=v=>v==null?`<span class="muted">—</span>`:adInt(v);
  const tr=x=>`<tr data-l="${esc(x.l.id)}" class="${x.od?"lo-od":""}"><th scope="row"><button type="button" class="lo-nm"><b>${esc(x.o?x.o.name:locShort(x.l.id))}</b>${x.od?`<small>${x.o?odTag(x.o)+" "+esc(odRange(x.o)):`<span class="tag">أوبن داي</span>`}</small>`:x.l.closed?`<small><span class="tag out">مقفول</span></small>`:""}</button></th>
    <td><b>${n(x.sales)}</b></td><td class="${adN(x.net)<0?"lo-neg":""}">${n(x.net)}</td><td>${n(x.staff)}</td><td>${n(x.pcs)}</td></tr>`;
  const sum=k=>{const v=[...br,...od];return v.some(x=>x[k]==null)?null:v.reduce((a,x)=>a+x[k],0)};
  const more=(ods||[]).length-od.length;
  host.classList.remove("ad-dim");
  host.innerHTML=`<div class="ad-wrap"><table class="ad-t lo-t"><thead><tr><th scope="col">الفرع</th><th scope="col">المبيعات</th><th scope="col">الصافي</th><th scope="col">موظفين</th><th scope="col">القطع</th></tr></thead>
    <tbody>${br.map(tr).join("")||`<tr><td colspan="5" class="muted">مفيش فروع</td></tr>`}</tbody>
    ${od.length?`<tbody><tr class="ad-sec"><th colspan="5" scope="rowgroup">أوبن داي</th></tr>${od.map(tr).join("")}</tbody>`:""}
    ${br.length+od.length>1&&!bad?`<tfoot><tr><th scope="row">الإجمالي</th><td>${n(sum("sales"))}</td><td>${n(sum("net"))}</td><td></td><td>${n(sum("pcs"))}</td></tr></tfoot>`:""}</table></div>
    ${odOk()&&more>0?`<button type="button" class="chip lo-more" id="loods">باقي الأوبن داي (${num(more)})</button>`:""}`;
  host.querySelector("table").onclick=e=>{
    const t=e.target.closest("[data-l]");if(!t)return;
    const o=odOf(t.dataset.l);o?odOpen(o.id):locOpen(t.dataset.l)};
  if($("#loods"))$("#loods").onclick=()=>goPage("od");
}

/* ---------- صفحة الفرع ---------- */
const LO_TABS=[["over","نظرة عامة"],["staff","الموظفين"],["perms","الصلاحيات"],["stock","المخزون"]];
async function locOpen(id){
  const l=myLocs().find(x=>x.id===id);
  if(!loOk()||!l)return adNo();
  navPush("locOpen",id);
  if(lo.id!==id){lo.id=id;lo.st={q:"",cat:""}}
  lo.card=lo.err=lo.team=null;lo.tab="over";
  $("#main").innerHTML=`<div id="loroot" class="lo-pg">${adBack}<div class="row pghead lk-head"><h2 class="sp">${esc(locShort(id))}</h2>${isOd(id)?`<span class="tag">أوبن داي</span>`:""}${l.closed?`<span class="tag out">مقفول</span>`:""}</div>
    <div id="lotabs"></div><div id="loper"></div><div id="lobody"></div><div id="logeo"></div></div>`;
  scrollTo(0,0);$("#adback").onclick=navBack;
  loPeriod($("#loper"),loLoad);
  loGeo(l);
  subTabs(LO_TABS,"over",k=>{lo.tab=k;loPaint()},$("#lotabs"));
  loPeople().then(t=>{if(lo.id===id&&$("#lobody")){lo.team=t;if(lo.tab==="perms"||lo.tab==="staff"&&lo.err)loPaint()}});
  return loLoad();
}
async function loLoad(){
  const seq=++lo.seq,id=lo.id,body=$("#lobody");if(!body)return;
  const quiet=lo.tab==="stock"||lo.tab==="perms";
  if(lo.card&&!quiet)body.classList.add("ad-dim");else if(!quiet)loPaint();
  let c=null,err=null;
  try{c=await loCard(id,loRange());await ppSign((c.staff||[]).map(p=>p.photo)).catch(()=>{})}catch(e){err=e}
  if(seq!==lo.seq||!body.isConnected)return;
  lo.card=c;lo.err=err;body.classList.remove("ad-dim");
  if(!(lo.tab==="stock"&&$("#lopl"))&&!(lo.tab==="perms"&&lo.team))loPaint();
}
function loPaint(){
  const body=$("#lobody");if(!body)return;
  body.classList.remove("ad-dim");
  $("#loper").hidden=lo.tab==="perms"||lo.tab==="stock";
  $("#logeo").hidden=lo.tab!=="over";
  LO_DRAW[lo.tab](body);
}
const loWait=`<div class="ad-sk" aria-label="جاري التحميل"></div>`;
function loMsg(e){
  const again=!noFn(e)&&e.message!=="norep";
  return `<div class="card lo-msg"><span>${esc(loErrTxt(e))}</span>${again?`<button type="button" class="chip" data-again>جرّب تاني</button>`:""}</div>`;
}
const loAgain=h=>{const b=h.querySelector("[data-again]");if(b)b.onclick=()=>{lo.err=null;loPaint();loLoad()}};
/* النهارده لسه ما خلصش، فالفرق رمادي مش أحمر */
function loDelta(now,prev){
  if(prev==null)return "";
  const p=adN(prev);if(p<=0)return `<small class="lo-d">قبلها ${adInt(p)}</small>`;
  const d=Math.round((now-p)/p*100),open=lo.per==="0";
  return `<small class="lo-d ${open||!d?"":d>0?"up":"down"}">${d?`${d>0?"▲":"▼"} ${num(Math.abs(d))}%`:"زي"} <span>قبلها ${adInt(p)}</span></small>`;
}
const LO_DRAW={
  over(host){
    if(lo.err){host.innerHTML=loMsg(lo.err);return loAgain(host)}
    if(!lo.card){host.innerHTML=loWait;return}
    const c=lo.card,r=loRange(),s=c.sales||{},p=c.prev||{},ret=loRet(s),net=adN(c.net),k=(t,v,x="")=>`<div><dt>${t}</dt><dd>${v}</dd>${x}</div>`;
    host.innerHTML=`<section class="card lo-hero"><div class="lo-net"><span class="lo-lb">الصافي بعد المصروفات</span>
        <b class="lo-big ${net<0?"lo-neg":""}">${adInt(net)} <small>ج.م.</small></b>${loDelta(net,p.net)}
        <span class="muted">مش ربح: سعر الشراء مش متسجل</span></div>
      <dl class="lo-kpi">${k("المبيعات",adInt(s.total),loDelta(adN(s.total),p.total))}${k("المصروفات",adInt(c.expenses))}${k("الفواتير",num(adN(s.count)))}${k("متوسط الفاتورة",adN(s.count)?adInt(s.avg):"—")}${k("الخصم",adInt(s.discount))}${k("المرتجع",adInt(ret))}</dl></section>
      ${loLen(r)>1?`<section class="card"><h3>المبيعات يوم بيوم</h3><div id="lochart"></div></section>`:""}
      <section class="card"><h3>الأكثر مبيعًا</h3><div id="lotop"></div></section>
      ${can("rep")&&!isOd(lo.id)?`<button type="button" class="btn ghost lo-rep" id="lorep">${ic.rep}التقرير الكامل للفرع</button>`:""}`;
    if($("#lochart"))loChart($("#lochart"),c.days||[],r);
    const top=c.top||[],max=Math.max(0,...top.map(x=>adN(x.total)));
    $("#lotop").innerHTML=top.map(x=>{const q=S.byId.get(x.product_id)||{code:"",image:x.image},pic=picOf(q);
      return `<div class="lo-row"><span class="lo-pic">${pic?`<img src="${thumb(pic)}" alt="" loading="lazy">`:ic.box}</span><span class="lo-main"><b>${esc(x.name)}</b><small>${esc([x.size_label,num(adN(x.qty))+" قطعة"].filter(Boolean).join(" · "))}</small></span><b class="lo-v">${adInt(x.total)}</b><i class="lo-bar"><i style="width:${max?Math.max(2,adN(x.total)/max*100):0}%"></i></i></div>`}).join("")||lkEmpty("rep","مفيش مبيعات في الفترة دي");
    if($("#lorep"))$("#lorep").onclick=()=>{if(typeof repState==="object")repState.loc=lo.id;goPage("rep")};
  },
  staff(host){
    const c=lo.card;
    if(!c&&!lo.err||lo.err&&!lo.team){host.innerHTML=loWait;return}
    const jobs=lo.team&&lo.team.jobs||[];
    const l=c?c.staff||[]:lo.team.people?loTeam(lo.team.people,lo.id).map(p=>({...p,job:p.job_name})):null;
    if(!l){host.innerHTML=loMsg(lo.err)+`<div class="card muted">أسماء الموظفين محتاجة صلاحية الموظفين.</div>`;return loAgain(host)}
    const open=can("people"),max=Math.max(0,...l.map(p=>adN(p.total)));
    host.innerHTML=(lo.err?loMsg(lo.err):"")+(l.length?`<section class="card">${[...l].sort((a,b)=>adN(b.total)-adN(a.total)).map(p=>{
      const tag=open?"button":"div";
      return `<${tag} ${open?`type="button" data-u="${esc(p.user_id)}"`:""} class="lo-row lo-emp">${ppPhoto(p)}<span class="lo-main"><b>${esc(p.name)}</b><small>${esc(p.job||(jobs.find(j=>j.key===p.job_key)||{}).name||"من غير وظيفة")}${c?" · "+num(adN(p.bills))+" فاتورة":""}${p.active===false?` <span class="tag out">موقوف</span>`:""}</small></span>${c?`<b class="lo-v">${adInt(p.total)}</b>`:""}${open?`<i class="lo-go">${adIc.go}</i>`:""}${c?`<i class="lo-bar"><i style="width:${max?adN(p.total)/max*100:0}%"></i></i>`:""}</${tag}>`}).join("")}</section>`:`<div class="card muted">مفيش موظفين على الفرع ده</div>`);
    loAgain(host);
    host.querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>openPerson(b.dataset.u));
  },
  perms(host){
    const c=lo.card,t=lo.team;
    if(!t||!c&&!lo.err){host.innerHTML=loWait;return}
    const l=c?(c.staff||[]).filter(p=>p.active!==false):t.people?loTeam(t.people,lo.id):null;
    if(!l||!t.jobs){host.innerHTML=`<div class="card muted">الصلاحيات محتاجة صلاحية الموظفين أو الوظايف.</div>`;return}
    host.innerHTML=l.map(p=>{
      const key=p.job_key||p.job,j=t.jobs.find(x=>x.key===key),full=(t.people||[]).find(x=>x.user_id===p.user_id);
      const cust=!!(p.custom_perms??p.perms_custom),gm=key==="gm";
      const perms=cust?full&&full.perms:j&&j.perms;
      const lines=gm?`<div class="lo-pl">${jbChip(3)}<span>صلاحية كاملة على كل الصفحات</span></div>`:!perms?`<div class="muted">${cust?"صلاحيات مخصصة. تفاصيلها في صفحة الموظف":"من غير وظيفة"}</div>`
        :[3,2,1].map(lv=>[lv,permKeys().filter(k=>adN(perms[k])===lv)]).filter(x=>x[1].length).map(([lv,ks])=>`<div class="lo-pl">${jbChip(lv)}<span>${esc(ks.map(k=>PERM_T[k]).join("، "))}</span></div>`).join("")||`<div class="muted">مفيش صفحات ظاهرة</div>`;
      const link=!isMgr()||gm?"":cust?`<button type="button" class="chip" data-u="${esc(p.user_id)}">تعديل</button>`:j?`<button type="button" class="chip" data-job="${esc(j.key)}">تعديل الوظيفة</button>`:"";
      return `<section class="card lo-perm"><div class="row"><span class="sp lo-main"><b>${esc(p.name)}</b><small>${esc(j?j.name:"من غير وظيفة")}${cust?` <span class="tag">مخصصة</span>`:""}</small></span>${link}</div>${lines}</section>`}).join("")||`<div class="card muted">مفيش موظفين على الفرع ده</div>`;
    host.querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>openPerson(b.dataset.u));
    host.querySelectorAll("[data-job]").forEach(b=>b.onclick=()=>{jb.focus=b.dataset.job;goPage("jobs")});
  },
  stock(host){
    const id=lo.id;
    host.innerHTML=`<div id="losum"></div><div id="lopl">${loWait}</div>`;
    refreshStock().catch(e=>toast("الأرصدة ممكن تكون قديمة. "+e.message,true)).then(()=>{
      const box=$("#lopl");if(!box||!host.contains(box)||lo.id!==id||lo.tab!=="stock")return;
      const pool=()=>S.prods.filter(p=>!isBundle(p.id)&&hasRow(id,p.id)),low=p=>getQty(id,p.id)<=LOW_QTY;
      const l=pool(),n=l.filter(low).length,pcs=l.reduce((a,p)=>a+Math.max(0,getQty(id,p.id)),0),val=l.reduce((a,p)=>a+Math.max(0,getQty(id,p.id))*adN(p.price),0);
      $("#losum").innerHTML=`<dl class="lo-kpi lo-kpi3"><div><dt>القطع</dt><dd>${num(pcs)}</dd></div><div><dt>الأصناف</dt><dd>${num(l.length)}</dd></div><div><dt>قيمتها بسعر البيع</dt><dd>${adInt(val)}</dd></div></dl>`;
      if(!l.length){box.innerHTML=lkEmpty("box","مفيش رصيد متسجل في الفرع ده");return}
      let only=false;
      prodList(box,{st:lo.st,loc:id,pool,filter:p=>!only||low(p),stickyTop:false,
        cls:p=>getQty(id,p.id)<=0?"out":"",
        right:p=>{const q=getQty(id,p.id);return `<span class="lo-q ${q<=0?"z":low(p)?"low":""}"><b>${num(q)}</b><small>${q<=0?"خلص":low(p)?"ناقص":"قطعة"}</small></span>`},
        extra:(el,redraw)=>{el.innerHTML=`<button type="button" class="chip lo-low" aria-pressed="false">الناقص بس (${num(n)})</button>`;
          const b=el.firstChild;b.onclick=()=>{only=!only;b.classList.toggle("on",only);b.setAttribute("aria-pressed",only);redraw()}}});
    });
  }
};
/* أعمدة الأيام: اللمس أو الأسهم بيختاروا اليوم */
function loChart(host,days,r){
  const n=loLen(r),by=new Map(days.map(d=>[String(d.day).slice(0,10),adN(d.total)])),l=[...Array(n)].map((_,i)=>{const d=loAdd(r.from,i);return {d,v:by.get(d)||0}});
  const max=Math.max(0,...l.map(x=>x.v));
  if(!max){host.innerHTML=lkEmpty("rep","مفيش مبيعات في الفترة دي");return}
  const top=l.findIndex(x=>x.v===max),txt=x=>`${loDay(x.d,{weekday:"long",day:"numeric",month:"long"})}: ${money(x.v)}`,step=Math.ceil(n/5);
  host.innerHTML=`<div class="lo-read" id="loread"></div><ol class="lo-days" tabindex="0" role="slider" aria-label="مبيعات كل يوم" aria-valuemin="1" aria-valuemax="${n}">${l.map(x=>`<li><i style="height:${x.v>0?Math.max(2,x.v/max*100):0}%"></i></li>`).join("")}</ol>
    <div class="lo-axis" aria-hidden="true">${l.map((x,i)=>`<span>${i%step===0&&(i===0||n-i>step/2)?loDay(x.d,{day:"numeric",month:"numeric"}):""}</span>`).join("")}</div>`;
  const ch=host.querySelector(".lo-days");let pick=-1;
  const show=()=>{const i=pick<0?top:pick;[...ch.children].forEach((x,k)=>x.classList.toggle("on",k===i));
    $("#loread").innerHTML=(pick<0?"<b>أعلى يوم</b> ":"")+esc(txt(l[i]));ch.setAttribute("aria-valuenow",i+1);ch.setAttribute("aria-valuetext",txt(l[i]))};
  const at=e=>{const b=ch.getBoundingClientRect();pick=Math.min(n-1,Math.max(0,Math.floor((b.right-e.clientX)/b.width*n)));show()};
  ch.onpointerdown=at;ch.onpointermove=e=>{if(e.pointerType==="mouse"||e.buttons)at(e)};
  ch.onkeydown=e=>{const s={ArrowLeft:1,ArrowUp:1,ArrowRight:-1,ArrowDown:-1}[e.key];if(!s)return;e.preventDefault();pick=Math.min(n-1,Math.max(0,(pick<0?top:pick)+s));show()};
  show();
}
/* مكان ومسافة الحضور: إعداد صغير آخر صفحة الفرع */
const GEO_ERR={1:"الموبايل رافض يدّي المكان. افتح إعدادات المتصفح، اسمح للموقع ده بـ «الموقع / Location»، وجرّب تاني.",2:"مش قادر أعرف المكان. شغّل اللوكيشن (GPS) في الموبايل وجرّب تاني.",3:"اللوكيشن اتأخر. قرّب من الشباك أو الباب وجرّب تاني."};
function loGeo(l,open=false){
  const host=$("#logeo");if(!host||!canEdit("set"))return;
  const has=l.lat!=null&&l.lng!=null;
  host.innerHTML=`<details class="lo-geo" ${open?"open":""}><summary><span class="sp">مكان ومسافة الحضور</span><span class="tag ${has?"in":""}">${has?"متسجل":"مش متسجل"}</span></summary>
    <label>المسافة المسموحة حوالين الفرع (بالمتر)<input type="number" inputmode="numeric" min="20" max="5000" step="10" value="${esc(l.radius_m||200)}"></label>
    <div class="row"><button type="button" class="btn ghost" data-here>${ic.pin} سجّل مكاني الحالي للفرع</button>${has?`<button type="button" class="btn ghost" data-rad>حفظ المسافة بس</button>`:""}</div>
    <div class="err" role="status"></div></details>`;
  const msg=host.querySelector(".err");
  const radius=()=>{const r=Math.round(Number(host.querySelector("input").value));
    if(!(r>=20&&r<=5000)){msg.textContent="المسافة من 20 لـ 5000 متر";return 0}return r};
  const put=async(lat,lng,r)=>{
    const {error}=await sb.rpc("app_loc_geo_set",{p_location:l.id,p_lat:lat,p_lng:lng,p_radius:r});
    if(error){msg.textContent=error.message;return}
    Object.assign(l,{lat,lng,radius_m:r});toast("اتحفظ مكان "+locShort(l.id));if(msg.isConnected)loGeo(l,true)};
  const rad=host.querySelector("[data-rad]"),btn=host.querySelector("[data-here]");
  if(rad)rad.onclick=()=>{const r=radius();if(r){msg.textContent="";put(l.lat,l.lng,r)}};
  btn.onclick=()=>{
    const r=radius();if(!r)return;
    if(!navigator.geolocation){msg.textContent="المتصفح ده مش بيعرف يحدد المكان. جرّب من موبايل.";return}
    msg.textContent="";btn.disabled=true;
    navigator.geolocation.getCurrentPosition(async p=>{
      btn.disabled=false;if(!btn.isConnected)return;
      const {latitude,longitude,accuracy}=p.coords;
      if(confirm(`هنسجل المكان اللي إنت واقف فيه دلوقتي كمكان «${locShort(l.id)}».\nدقة المكان حوالي ${num(Math.round(accuracy))} متر.\nإنت جوه الفرع؟`))await put(latitude,longitude,r);
    },e=>{btn.disabled=false;msg.textContent=GEO_ERR[e.code]||"مقدرتش أحدد المكان. جرّب تاني."},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  };
}

/* ==================== الشحن: جدول واحد بيتعدل مكانه (بيظهر في الموقع) ==================== */
const znSplit=t=>[...new Set(t.split(/[،,\n]/).map(a=>a.trim()).filter(Boolean))];
const znOrig=()=>Object.entries(zonesNow()).sort((a,b)=>(a[1].sort??a[1].fee)-(b[1].sort??b[1].fee)).map(([k,z])=>({k,label:z.label||"",fee:String(z.fee??""),eta:z.eta||"",areas:(z.areas||[]).join("، ")}));
function vZones(){
  if(!can("zones"))return adNo();
  const d=adDraft("zones",znOrig()),ed=canEdit("zones"),open=new Set();
  $("#main").innerHTML=`<div id="znroot"><div class="row pghead lk-head"><h2 class="sp">مناطق الشحن</h2>${ed?`<button type="button" class="btn ghost" id="za">+ منطقة</button>`:""}</div>
    <div class="muted">الأسعار والأماكن دي اللي العميل بيختار منها في الموقع.</div>
    <fieldset class="plain" ${ed?"":"disabled"}><div class="zn" role="table" aria-label="مناطق الشحن"><div class="zn-r zn-h" role="row"><span role="columnheader">المنطقة</span><span role="columnheader">السعر</span><span role="columnheader">المدة</span><span role="columnheader">الأماكن</span></div><div id="znl" role="rowgroup"></div></div></fieldset>${ed?adBarHtml:""}</div>`;
  const cnt=z=>num(znSplit(z.areas).length);
  const draw=()=>{
    $("#znl").innerHTML=d.v.map((z,i)=>{const n=esc(z.label||"المنطقة");return `<div class="zn-r ${open.has(z.k)?"open":""}" role="row" data-i="${i}">
      <span class="zn-n" role="cell"><textarea rows="1" data-grow data-k="label" aria-label="اسم المنطقة" placeholder="اسم المنطقة">${esc(z.label)}</textarea></span>
      <span role="cell"><input type="number" min="0" step="1" inputmode="numeric" data-k="fee" aria-label="سعر ${n}" value="${esc(z.fee)}"></span>
      <span role="cell"><textarea rows="1" data-grow data-k="eta" aria-label="مدة ${n}">${esc(z.eta)}</textarea></span>
      <span class="zn-c" role="cell"><button type="button" data-open aria-expanded="${open.has(z.k)}" aria-label="أماكن ${n}"><b>${cnt(z)}</b>${adIc.go}</button></span>
      <span class="zn-a" role="cell"><textarea rows="1" data-grow data-k="areas" aria-label="أماكن ${n}، افصل بينهم بفاصلة" placeholder="اكتب الأماكن وافصل بينهم بفاصلة">${esc(z.areas)}</textarea>${ed?`<button type="button" class="chip zn-x" data-x>حذف المنطقة</button>`:""}</span></div>`}).join("")||`<div class="muted zn-none">مفيش مناطق</div>`;
    adGrowAll();
  };
  draw();
  /* الفتح في وضع القراية شغال برضه، فالزرار بره تأثير fieldset */
  $("#znroot").addEventListener("click",e=>{
    const r=e.target.closest("[data-i]");if(!r||!e.target.closest(".zn-c"))return;
    const z=d.v[r.dataset.i],on=!open.has(z.k);on?open.add(z.k):open.delete(z.k);
    r.classList.toggle("open",on);r.querySelector("[data-open]").setAttribute("aria-expanded",on);if(on)adGrowAll()});
  if(!ed){document.querySelectorAll("#znl [data-open]").forEach(b=>{const s=document.createElement("span");s.className="zn-ro";s.tabIndex=0;s.setAttribute("role","button");s.setAttribute("aria-label",b.getAttribute("aria-label"));s.innerHTML=b.innerHTML;s.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();s.click()}};b.replaceWith(s);s.setAttribute("data-open","")});return}
  const paint=adBar(d,{reset:draw,save:async()=>{
    const out={},seen=new Map(),fail=(i,k,m)=>{toast(m,true);const r=$(`#znl [data-i="${i}"]`);if(k==="areas"&&!r.classList.contains("open"))r.querySelector("[data-open]").click();r.querySelector(`[data-k="${k}"]`).focus()};
    if(!d.v.length){toast("لازم منطقة واحدة على الأقل",true);return}
    for(const [i,z] of d.v.entries()){
      const label=z.label.trim(),fee=Number(z.fee),areas=znSplit(z.areas);
      if(!label)return fail(i,"label","اكتب اسم المنطقة");
      if(z.fee.trim()===""||!(fee>=0))return fail(i,"fee","اكتب سعر صحيح لـ"+label);
      if(!areas.length)areas.push(label);
      for(const a of areas){if(seen.has(a))return fail(i,"areas",a+" مكتوبة في "+seen.get(a)+" و"+label);seen.set(a,label)}
      out[z.k]={label,fee,eta:z.eta.trim(),sort:i+1,areas};
    }
    await adSetting("site_shipping_zones",JSON.stringify(out));
    adDrafts.delete("zones");toast("اتحفظت، وبقت ظاهرة في الموقع");if($("#znroot"))vZones();
  }});
  $("#znl").addEventListener("input",e=>{
    const t=e.target,r=t.closest("[data-i]"),k=t.dataset.k;if(!k)return;
    if(k!=="areas"&&/\n/.test(t.value))t.value=t.value.replace(/\n+/g," ");
    const z=d.v[r.dataset.i];z[k]=t.value;if(t.dataset.grow!==undefined)adGrow(t);
    if(k==="areas")r.querySelector("[data-open] b").textContent=cnt(z);paint()});
  $("#znl").addEventListener("click",e=>{
    const b=e.target.closest("[data-x]");if(!b)return;
    if(!b.dataset.sure){b.dataset.sure="1";b.textContent="متأكد؟ اضغط تاني";return}
    d.v.splice(b.closest("[data-i]").dataset.i,1);draw();paint()});
  $("#za").onclick=()=>{const k="z"+Date.now().toString(36);d.v.push({k,label:"",fee:"",eta:"",areas:""});open.add(k);draw();paint();$("#znl [data-i]:last-child textarea").focus()};
}

/* ==================== الإعدادات: قايمة قصيرة، وكل حاجة في صفحتها ==================== */
const stGet=k=>S.settings.get(k)||"";
const stPct=v=>v==null||v===""?"":String(Math.round(Number(v)*1000)/10);
const stMonths=()=>Math.round(Number(stGet("level_window_days")||180)/30*10)/10;
const ST_PAGES={
  code:["كود الخصم",adIc.pct,()=>`خصم ${stPct(stGet("code_buyer_discount")||.01)}% · عمولة ${stPct(stGet("code_owner_commission")||.01)}%`],
  levels:["مستويات العملاء",ic.star,()=>`${(S.levels||[]).map(l=>l.name).join("، ")||"لسه مفيش مستويات"}`],
  qr:["كيو آر الموقع",ic.qr,()=>siteQr().replace(/^https:\/\//,"").replace(/\/$/,"")]
};
function vSet(){
  if(!can("set"))return adNo();
  $("#main").innerHTML=`<div id="stroot"><div class="row pghead lk-head"><h2 class="sp">الإعدادات</h2></div><div class="st-menu">${Object.entries(ST_PAGES).map(([k,[t,i,now]])=>`<button type="button" data-s="${k}"><i class="st-ic">${i}</i><span class="lo-main"><b>${t}</b><small ${k==="qr"?'dir="ltr"':""}>${esc(now())}</small></span><i class="lo-go">${adIc.go}</i></button>`).join("")}</div></div>`;
  document.querySelectorAll("#stroot [data-s]").forEach(b=>b.onclick=()=>setOpen(b.dataset.s));
}
async function setOpen(k){
  if(!can("set")||!ST_PAGES[k])return adNo();
  navPush("setOpen",k);
  $("#main").innerHTML=`<div id="stroot" class="st-pg">${adBack}<div class="row pghead lk-head"><h2 class="sp">${ST_PAGES[k][0]}</h2></div><div id="stbody">${loWait}</div></div>`;
  scrollTo(0,0);$("#adback").onclick=navBack;
  /* إعادة التحميل بتفتح الصفحة دي مباشرة، فالبيانات ممكن لسه ما وصلتش */
  try{await Promise.all([need("settings"),need("levels")])}
  catch(e){if($("#stbody"))odErr($("#stbody"),e.message,()=>setOpen(k));return}
  if($("#stbody"))ST_DRAW[k]($("#stbody"),canEdit("set"));
}
const ST_DRAW={
  code(host,ed){
    const d=adDraft("code",{b:stPct(stGet("code_buyer_discount")||.01),c:stPct(stGet("code_owner_commission")||.01)}),off=ed?"":"disabled";
    host.innerHTML=`<div class="card st-form"><label>خصم اللي يستخدم كود غيره<span class="st-pct"><input type="number" data-k="b" step="0.5" min="0" max="50" inputmode="decimal" ${off}><b>%</b></span></label>
      <label>عمولة صاحب الكود<span class="st-pct"><input type="number" data-k="c" step="0.5" min="0" max="50" inputmode="decimal" ${off}><b>%</b></span></label>
      <div class="muted">دي النسبة العامة. المستوى اللي خانته فاضية في «مستويات العملاء» بياخدها.</div></div>${ed?adBarHtml:""}`;
    const fill=()=>host.querySelectorAll("[data-k]").forEach(i=>i.value=d.v[i.dataset.k]);fill();
    if(!ed)return;
    const paint=adBar(d,{reset:fill,save:async()=>{
      const [b,c]=[d.v.b,d.v.c].map(v=>v===""?NaN:Number(v)/100);
      if(!(b>=0&&b<=.5)||!(c>=0&&c<=.5)){toast("النسبة لازم تكون بين 0 و50%",true);return}
      await adSetting("code_buyer_discount",String(b));await adSetting("code_owner_commission",String(c));
      adDrafts.delete("code");toast("اتحفظت النسب");if(host.isConnected)ST_DRAW.code(host,ed);
    }});
    host.querySelectorAll("[data-k]").forEach(i=>i.oninput=()=>{d.v[i.dataset.k]=i.value;paint()});
  },
  levels(host,ed){
    const orig=()=>({win:String(stMonths()),l:(S.levels||[]).map(l=>({id:l.id,name:l.name||"",min:String(l.min_total??""),disc:stPct(l.discount_pct),buyer:stPct(l.buyer_pct),comm:stPct(l.commission_pct)}))});
    const d=adDraft("levels",orig()),off=ed?"":"disabled";
    const COL=[["min","يوصله لما يشتري بـ","",""],["disc","خصمه هو %",'step="0.5" max="100"',""],["buyer","خصم كوده %",'step="0.5" max="50"',"العامة"],["comm","عمولته %",'step="0.5" max="50"',"العامة"]];
    const draw=()=>{
      host.querySelector("#stwin").value=d.v.win;
      host.querySelector("tbody").innerHTML=d.v.l.map((l,i)=>`<tr data-i="${i}"><th scope="row"><textarea rows="1" data-grow data-k="name" aria-label="اسم المستوى" ${off}>${esc(l.name)}</textarea></th>${COL.map(([k,t,x,ph])=>`<td><input type="number" min="0" inputmode="decimal" data-k="${k}" ${x} placeholder="${ph}" aria-label="${t}، ${esc(l.name)}" value="${esc(l[k])}" ${off}></td>`).join("")}</tr>`).join("")||`<tr><td colspan="5" class="muted">لسه مفيش مستويات</td></tr>`;
      adGrowAll();
    };
    host.innerHTML=`<div class="st-win">العميل بيطلع مستوى لوحده حسب مشترياته في آخر <input type="number" id="stwin" min="1" max="60" step="1" inputmode="numeric" aria-label="عدد الشهور" ${off}> شهور</div>
      <div class="ad-wrap"><table class="ad-t st-lv"><thead><tr><th scope="col">المستوى</th>${COL.map(c=>`<th scope="col">${c[1]}</th>`).join("")}</tr></thead><tbody></tbody></table></div>
      <div class="muted">خانة الكود أو العمولة الفاضية بتاخد النسبة العامة.</div>${ed?adBarHtml:""}`;
    draw();if(!ed)return;
    const paint=adBar(d,{reset:draw,save:async()=>{
      const opt=v=>v.trim()===""?null:Number(v)/100,req=v=>v.trim()===""?NaN:Number(v);
      const rows=d.v.l.map(l=>({id:l.id,name:l.name.trim(),min_total:req(l.min),discount_pct:req(l.disc)/100,buyer_pct:opt(l.buyer),commission_pct:opt(l.comm)}));
      const bad=(i,k,m)=>{toast(m,true);host.querySelector(`[data-i="${i}"] [data-k="${k}"]`).focus()};
      for(const [i,r] of rows.entries()){
        if(!r.name)return bad(i,"name","كل مستوى لازم يكون له اسم");
        if(!(r.min_total>=0))return bad(i,"min","اكتب مبلغ صحيح لمستوى "+r.name);
        if(!(r.discount_pct>=0&&r.discount_pct<=1))return bad(i,"disc","خصم العميل لازم يكون بين 0 و100%");
        for(const [k,v] of [["buyer",r.buyer_pct],["comm",r.commission_pct]])if(v!==null&&!(v>=0&&v<=.5))return bad(i,k,"خصم الكود والعمولة لازم يكونوا بين 0 و50%");
      }
      const base=JSON.parse(d.base),m=Number(d.v.win),newWin=d.v.win!==base.win;
      if(newWin&&!(m>=1&&m<=60)){toast("عدد الشهور من 1 لـ 60",true);return}
      /* اللي اتغيّر بس. لو واحد وقع، اللي قبله اتحفظ والباقي بيفضل في الشاشة */
      let err=null;
      try{
        for(const [i,{id,...r}] of rows.entries()){
          if(JSON.stringify(d.v.l[i])===JSON.stringify(base.l[i]))continue;
          const {error}=await sb.from("customer_levels").update(r).eq("id",id);if(error)throw error;
          Object.assign(S.levels.find(l=>l.id===id),r);
        }
        /* المدة بتتحفظ لو اتغيرت بس، عشان تقريب الشهور ما يغيّرش الأيام */
        if(newWin)await adSetting("level_window_days",String(Math.round(m*30)));
      }catch(e){err=e}
      d.base=JSON.stringify(orig());
      if(err)throw err;
      adDrafts.delete("levels");toast("اتحفظت المستويات");if(host.isConnected)ST_DRAW.levels(host,ed);
    }});
    host.oninput=e=>{const t=e.target,r=t.closest("[data-i]");if(t.dataset.grow!==undefined){t.value=t.value.replace(/\n+/g," ");adGrow(t)}if(t.id==="stwin")d.v.win=t.value;else if(r)d.v.l[r.dataset.i][t.dataset.k]=t.value;paint()};
  },
  qr(host,ed){
    const d=adDraft("qr",{u:siteQr()});
    host.innerHTML=`<div class="card st-form"><div class="muted">بيظهر على كل فاتورة، والعميل لما يمسحه يدخل على الموقع.</div>
      <div class="qrbox" id="sqr">${qrSvg(siteQr())}</div>
      <label>رابط الموقع<input type="url" id="surl" dir="ltr" maxlength="300" ${ed?"":"disabled"}></label>
      <button type="button" class="btn ghost" id="sprint">طباعة أو تنزيل الكيو آر</button></div>${ed?adBarHtml:""}`;
    const fill=()=>{$("#surl").value=d.v.u};fill();
    $("#sprint").onclick=()=>qrCard({title:"",code:"",url:siteQr(),note:"امسح الكود وادخل على موقعنا",file:"beit-elhana-site-qr"});
    if(!ed)return;
    const paint=adBar(d,{reset:fill,save:async()=>{
      const u=d.v.u.trim();
      if(!/^https:\/\/[^\s]+$/.test(u)||u.length>300){toast("الرابط لازم يبدأ بـ https:// ومن غير مسافات",true);return}
      await adSetting("site_qr_url",u);
      adDrafts.delete("qr");toast("اتحفظ، وهيظهر على الفواتير الجاية");if(host.isConnected)ST_DRAW.qr(host,ed);
    }});
    $("#surl").oninput=()=>{d.v.u=$("#surl").value;paint()};
  }
};
