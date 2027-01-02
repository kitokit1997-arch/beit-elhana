/* ---------- الموظفين، صفحتي، الوظايف والصلاحيات ---------- */
const PERM_SECTIONS=[
  ["البيع",["sell","ord"]],
  ["المخزون",["dispatch_plan","move_recv","move_issue","move_ret","stock","all","valuation","prints","prod","sup","review"]],
  ["العملاء",["cust","revs","fb"]],
  ["الحسابات",["collect","exp","wd","rep","online_rep","costs","branch_fin","log"]],
  ["الفريق والمهام",["work","people"]],
  ["الإدارة",["jobs","disc","zones","set","notif"]]
];
const PERM_T={collect:"التحصيل والحسابات الفعلية",valuation:"تقييم المخزون بسعر البيع",prints:"المطبوعات والاستيكرات",work:"مهام العمل وتحميل الأجور",sell:"بيع",ord:"طلبات الأونلاين",dispatch_plan:"إنشاء وإدارة تكليفات الصرف",online_rep:"تقارير الأونلاين",costs:"تكاليف المنتجات وتقييم المخزون",branch_fin:"حسابات الفروع والعروض",move_recv:"استلام",move_issue:"صرف",move_ret:"مرتجع",stock:"مخزوني",all:"كل المخازن",prod:"الأصناف",sup:"الموردين",review:"عكس إذن",cust:"العملاء",revs:"آراء العملاء",fb:"الشكاوى والاقتراحات",exp:"المصروفات",wd:"المسحوبات",rep:"التقارير",log:"سجل الحركة",people:"الموظفين",jobs:"الوظايف والصلاحيات",disc:"الخصومات",zones:"أسعار الشحن",set:"الإعدادات",notif:"الإشعارات"};
const ACTION_RULES={"sale_add": ["sell", 2], "sale_edit": ["rep", 2], "sale_void": ["rep", 3], "online_add": ["ord", 2], "online_manage": ["ord", 2], "online_cancel": ["ord", 2], "online_track": ["ord", 2], "dispatch_add": ["dispatch_plan", 2], "dispatch_edit": ["dispatch_plan", 2], "dispatch_cancel": ["dispatch_plan", 2], "dispatch_correct": ["dispatch_plan", 3], "dispatch_config": ["dispatch_plan", 3], "task_execute": [null, 0], "task_track": [null, 0], "export_data": [null, 0], "sale_backdate": ["rep", 2]};
Object.assign(PERM_T,{"sale_add": "تسجيل بيع فرع", "sale_edit": "تعديل فاتورة مسجلة", "sale_void": "إلغاء فاتورة مسجلة", "online_add": "إنشاء طلب واتساب / ماسنجر", "online_manage": "اعتماد وإسناد ومتابعة طلب أونلاين", "online_cancel": "إلغاء طلب أونلاين", "online_track": "تعديل بيانات تتبع الأونلاين", "dispatch_add": "إنشاء تكليف صرف للفروع", "dispatch_edit": "تعديل كميات التكليف وإعادة إسناده", "dispatch_cancel": "إلغاء المتبقي من التكليف", "dispatch_correct": "تصحيح كمية تم صرفها فعليًا", "dispatch_config": "إعداد مخزن ومسؤول التجهيز", "task_execute": "تأكيد تنفيذ التكليفات المسندة فقط", "task_track": "تعديل التتبع للتكليف المسند", "export_data": "تصدير التقارير والقوائم", "sale_backdate": "تغيير تاريخ فاتورة مسجلة"});
PERM_SECTIONS.push(["أفعال مستقلة — ممنوع أو مسموح",Object.keys(ACTION_RULES)]);
const PERM_LV=["مخفية","يشوف بس","يشوف ويعدّل","يشوف ويعدّل ويحذف"];
const pplF={q:"",job:"",loc:"",st:""};
let ppList=[],ppJobs=[],ppSeq=0;
const ppUrls=new Map();

async function ppRpc(name,args){const {data,error}=await sb.rpc(name,args);if(error)throw error;return data}
async function ppSign(paths){
  const need=[...new Set(paths.filter(p=>p&&!ppUrls.has(p)))];if(!need.length)return;
  const {data}=await sb.storage.from("staff-photos").createSignedUrls(need,3600);
  (data||[]).forEach(r=>{if(r.signedUrl)ppUrls.set(r.path,r.signedUrl)});
  setTimeout(()=>need.forEach(p=>ppUrls.delete(p)),3500e3);
}
const ppInitials=n=>String(n||"").trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("\u200c");
const ppPhoto=p=>ppUrls.get(p.photo)?`<img class="pp-ph" src="${esc(ppUrls.get(p.photo))}" alt="">`:`<span class="pp-ph" aria-hidden="true">${esc(ppInitials(p.name))}</span>`;
const ppAllLocs=p=>p.role==="manager"||(p.locs||[]).includes("*")||(S.locs.length>1&&S.locs.every(l=>(p.locs||[]).includes(l.id)));
function ppBranch(p){
  if(ppAllLocs(p))return "كل الفروع";
  const ids=[...new Set([p.location_id,...(p.locs||[])].filter(Boolean))];
  return ids.map(locShort).join("، ")||"من غير فرع";
}
const ppStatus=p=>p.active===false?`<span class="tag out">موقوف</span>`:`<span class="tag in">شغال</span>`;
const ppDay=(d,o)=>new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG-u-nu-latn",{timeZone:"UTC",...(o||{weekday:"long",day:"numeric",month:"long"})});
const ppTime=t=>t?new Date(t).toLocaleTimeString("ar-EG-u-nu-latn",{hour:"numeric",minute:"2-digit",timeZone:"Africa/Cairo"}):"—";
const ppHours=h=>num(Math.round((Number(h)||0)*10)/10);
/* وقت بتوقيت القاهرة (يوم + ساعة) لوقت حقيقي */
function ppInstant(day,hm){
  const want=day+"T"+hm,base=Date.parse(want+":00Z");
  for(const h of [3,2]){const t=new Date(base-h*36e5).toISOString();if(cairoInput(t)===want)return t}
  return new Date(base-2*36e5).toISOString();
}
function ppSheetOpen(label,html){
  closeSheet();
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="box pp-box">${html}</div></div>`);
  $("#sh [data-x]").onclick=closeSheet;
}
const ppButtons=ok=>`<div class="row pp-actions"><button type="button" class="btn ghost" data-x>إلغاء</button><button type="button" class="btn sp" id="ppok">${esc(ok)}</button></div>`;
/* يقفل الزرار لحد ما العملية تخلص ويعرض رسالة الخطأ */
function ppBusy(btn,fn){
  btn.onclick=async()=>{btn.disabled=true;try{await fn()}catch(e){toast(e.message,true)}btn.disabled=false};
}

/* ---------- محرر الصلاحيات ---------- */
/* قبل تحديث القاعدة مفيش صلاحية خصومات، ولو اتبعتت الحفظ كله بيترفض */
const permKeys=()=>Object.keys(PERM_T).filter(k=>k!=="disc"||hasDisc());
function ppPermEditor(host,perms){
  host.innerHTML='<p class="muted">الصلاحية العامة تتيح الصفحة، والأفعال المستقلة تحدد المسموح داخلها. رؤية تكلفة المنتجات تحتاج صلاحية التكاليف أو حسابات الفروع. تفعيل فعل يفعّل مستوى الصفحة اللازم، وإخفاء الصفحة يلغي أفعالها.</p>'+PERM_SECTIONS.map(([t,keys])=>`<div class="pp-sec">${esc(t)}</div>`+keys.filter(k=>permKeys().includes(k)).map(k=>{const action=k in ACTION_RULES,levels=action?['ممنوع','مسموح']:PERM_LV;return `<fieldset class="pp-perm"><legend>${esc(PERM_T[k])}</legend><div>${levels.map((l,i)=>`<label><input type="radio" name="pm_${k}" value="${i}" ${(action?(Number(perms[k]||0)>0?1:0):Number(perms[k]||0))===i?'checked':''}><span>${l}</span></label>`).join('')}</div></fieldset>`}).join('')).join('');
  const get=k=>Number(host.querySelector(`[name="pm_${k}"]:checked`)?.value||0),set=(k,v)=>{const el=host.querySelector(`[name="pm_${k}"][value="${v}"]`);if(el)el.checked=true};
  host.querySelectorAll('input').forEach(e=>e.onchange=()=>{const k=e.name.slice(3),rule=ACTION_RULES[k];if(rule&&get(k)>0&&rule[0])set(rule[0],Math.max(get(rule[0]),rule[1]));if(!rule)for(const [a,[page,min]]of Object.entries(ACTION_RULES))if(page===k&&get(k)<min)set(a,0)});
  return ()=>Object.fromEntries(permKeys().map(k=>[k,get(k)]));
}

/* ---------- قائمة الموظفين ---------- */
async function vPeople(){
  if(!can("people")){toast("مش مسموح",true);return}
  const seq=++ppSeq;
  $("#main").innerHTML=`<div id="pproot"><div class="row pp-head lk-head"><h2 class="sp">الموظفين<small id="ppcnt"></small></h2>${isMgr()?`<button type="button" class="btn ghost" id="pppay">المرتبات</button>`:""}${canEdit("people")?`<button class="btn" id="ppnew" disabled>موظف جديد</button>`:""}</div>
  <div class="search"><input type="search" id="ppq" placeholder="اسم أو رقم" aria-label="دور بالاسم أو الرقم" value="${esc(pplF.q)}"></div><div id="ppf"></div>
  <div id="pplist">${lkLoad(5)}</div></div>`;
  if($("#pppay"))$("#pppay").onclick=()=>openPayroll("new");
  $("#ppq").oninput=e=>{pplF.q=e.target.value;ppPaintList()};
  try{
    const [list,jobs]=await Promise.all([ppRpc("app_people"),ppRpc("app_jobs")]);
    await ppSign((list||[]).map(p=>p.photo));
    if(seq!==ppSeq||!$("#pplist"))return;
    ppList=list||[];ppJobs=jobs||[];
  }catch(e){if(seq===ppSeq&&$("#pplist"))lkFail($("#pplist"),e.message,vPeople);return}
  if($("#ppnew")){$("#ppnew").disabled=false;$("#ppnew").onclick=()=>ppForm(null,vPeople)}
  fbar($("#ppf"),pplF,[{k:"job",opts:[["","كل الوظايف"],...ppJobs.map(j=>[j.key,j.name])]},{k:"loc",opts:[["","كل الفروع"],...myLocs().map(l=>[l.id,locShort(l.id)])]},{k:"st",opts:[["","كل الحالات"],["on","شغال"],["off","موقوف"]]}],ppPaintList);
  ppPaintList();
}
function ppPaintList(){
  const el=$("#pplist");if(!el)return;
  const q=norm(pplF.q),f=pplF;
  const list=ppList.filter(p=>(!q||norm(p.name+" "+(p.phone||"")).includes(q))&&(!f.job||p.job===f.job)&&(!f.loc||ppAllLocs(p)||p.location_id===f.loc||(p.locs||[]).includes(f.loc))&&(!f.st||(p.active===false)===(f.st==="off")));
  el.className="pp-list";
  const off=list.filter(p=>p.active===false).length;
  $("#ppcnt").textContent=ppList.length?lkCount(list.length,"موظف واحد","موظفين","موظفين","موظف")+(off?" · "+num(off)+" موقوف":""):"";
  /* لون الوظيفة ثابت: نفس اللون في الصورة والاسم */
  const tint=p=>p.job==="gm"?"gm":"j"+Math.max(0,ppJobs.filter(j=>j.key!=="gm").findIndex(j=>j.key===p.job))%4;
  el.innerHTML=list.map(p=>`<button type="button" class="pp-item ${tint(p)} ${p.active===false?"off":""}" data-u="${esc(p.user_id)}">${ppPhoto(p)}<span class="pp-main"><b>${esc(p.name)}</b><span class="pp-sub"><span class="pp-job">${esc(p.job_name||"من غير وظيفة")}</span><span>${esc(ppBranch(p))}</span></span><span class="muted" dir="ltr">${esc(p.phone||"—")}</span></span>${ppStatus(p)}</button>`).join("")||lkNone("users",pplF,"مفيش موظفين بالاختيار ده","لسه مفيش موظفين","ضيف أول موظف وحدد وظيفته وفرعه.");
  lkClr(el,pplF,vPeople);
  el.querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>openPerson(b.dataset.u));
}

/* ---------- إضافة / تعديل موظف ---------- */
async function ppForm(p,done){
  if(!ppJobs.length){try{ppJobs=await ppRpc("app_jobs")||[]}catch(e){toast(e.message,true);return}}
  /* فرع الشخص الأساسي لازم يفضل ظاهر حتى لو برة فروع اللي بيعدّل */
  const mine=S.locs.filter(l=>myLocs().some(m=>m.id===l.id)||(p&&l.id===p.location_id)),jobs=ppJobs.filter(j=>j.key!=="gm"||isMgr());
  const had=p?(p.locs||[]):[],hadAll=had.includes("*");
  const extra=!!p&&had.some(id=>id!==p.location_id);
  const custom=!!(p&&p.perms_custom);
  ppSheetOpen(p?"تعديل بيانات":"موظف جديد",`<h2>${p?"تعديل بيانات":"موظف جديد"}</h2><div class="pp-form">
  <section class="pp-grp"><h3>بيانات الدخول</h3><label>الاسم<input type="text" id="ppn" value="${esc(p?p.name:"")}"></label>
  <label>رقم التليفون (بيدخل بيه)<input type="text" id="ppp" dir="ltr" inputmode="tel" autocomplete="off" value="${esc(p?p.phone:"")}"></label>
  ${p?"":`<label>أول كلمة سر<input type="password" id="pppw" autocomplete="new-password" placeholder="6 حروف على الأقل"></label>`}
  <label>الإيميل (اختياري)<input type="text" id="ppe" dir="ltr" inputmode="email" autocapitalize="none" value="${esc(p?p.email:"")}"></label></section>
  <section class="pp-grp"><h3>الشغل</h3><label>الوظيفة<select id="ppj">${p&&jobs.some(j=>j.key===p.job)?"":`<option value="">اختار الوظيفة</option>`}${jobs.map(j=>`<option value="${esc(j.key)}" ${p&&p.job===j.key?"selected":""}>${esc(j.name)}</option>`).join("")}</select></label>
  <label>الفرع<select id="ppl">${mine.map(l=>`<option value="${esc(l.id)}" ${(p?p.location_id:S.loc)===l.id?"selected":""}>${esc(lat(l.name))}</option>`).join("")}</select></label>
  ${isMgr()?`<label class="pp-check" id="ppmw"><input type="checkbox" id="ppm" ${extra?"checked":""}>يبيع في أكتر من فرع</label>`:""}
  <fieldset class="pp-locs" id="ppls"><legend>الفروع اللي بيشتغل فيها</legend>${mine.map(l=>`<label class="pp-check"><input type="checkbox" value="${esc(l.id)}" ${hadAll||had.includes(l.id)?"checked":""}>${esc(lat(l.name))}</label>`).join("")}</fieldset></section>
  ${isMgr()?`<fieldset class="pp-locs" id="pppw2"><legend>الصلاحيات</legend><label class="pp-check"><input type="radio" name="ppmode" value="" ${custom?"":"checked"}>حسب الوظيفة</label><label class="pp-check"><input type="radio" name="ppmode" value="c" ${custom?"checked":""}>مخصصة للشخص ده</label><div id="pppm"></div></fieldset>`:""}
  </div>${ppButtons("حفظ")}`);
  const job=()=>ppJobs.find(j=>j.key===$("#ppj").value);
  const boxes=[...document.querySelectorAll("#ppls input")];
  const isCustom=()=>!!$('#sh [name="ppmode"][value="c"]:checked');
  let perms=null;
  const paintPerms=()=>{
    if(!isMgr())return;
    const gm=$("#ppj").value==="gm";
    $("#pppw2").hidden=gm;
    if(!gm&&isCustom()&&!perms)perms=ppPermEditor($("#pppm"),(custom?p.perms:(job()||{}).perms)||{});
    $("#pppm").hidden=!isCustom();
  };
  const paintLocs=()=>{
    const j=job(),all=!!(j&&j.all_locs),gm=$("#ppj").value==="gm";
    if($("#ppmw"))$("#ppmw").hidden=all||gm;
    $("#ppls").hidden=gm||!(all||!!($("#ppm")&&$("#ppm").checked));
    boxes.forEach(b=>{const home=b.value===$("#ppl").value;b.disabled=home;if(home)b.checked=true});
  };
  let home=$("#ppl").value;
  $("#ppl").onchange=()=>{const old=boxes.find(b=>b.value===home),j=job();if(old&&!(j&&j.all_locs)&&!had.includes(home))old.checked=false;home=$("#ppl").value;paintLocs()};
  $("#ppj").onchange=()=>{const j=job();boxes.forEach(b=>b.checked=!!(j&&j.all_locs)||hadAll||had.includes(b.value));paintLocs();paintPerms()};
  if($("#ppm"))$("#ppm").onchange=paintLocs;
  document.querySelectorAll('#sh [name="ppmode"]').forEach(r=>r.onchange=paintPerms);
  if(!p&&job()&&job().all_locs)boxes.forEach(b=>b.checked=true);
  paintLocs();paintPerms();
  ppBusy($("#ppok"),async()=>{
    const name=$("#ppn").value.trim(),phone=norm($("#ppp").value).replace(/[\s-]/g,""),email=$("#ppe").value.trim(),key=$("#ppj").value,loc=$("#ppl").value||null;
    if(!name){toast("اكتب الاسم",true);return}
    if(!/^\+?\d{8,15}$/.test(phone)){toast("اكتب رقم تليفون صح",true);return}
    if(!p&&$("#pppw").value.length<6){toast("كلمة السر لازم 6 حروف على الأقل",true);return}
    if(!key){toast("اختار الوظيفة",true);return}
    /* الفروع اللي برة نطاق اللي بيعدّل بتفضل زي ما هي */
    const outside=had.filter(id=>id!=="*"&&id!==(p&&p.location_id)&&!mine.some(l=>l.id===id));
    let locs;
    if(key==="gm"||(hadAll&&mine.length<S.locs.length))locs=["*"];
    else if(!$("#ppls").hidden){
      locs=boxes.filter(b=>b.checked).map(b=>b.value);
      locs=S.locs.length&&S.locs.every(l=>locs.includes(l.id))?["*"]:[...locs,...outside];
    }else if(!isMgr()&&extra)locs=hadAll?["*"]:[...new Set([loc,...had.filter(id=>id!==p.location_id)])];
    else locs=[loc];
    if(p){
      const pm=key==="gm"?null:isMgr()?(isCustom()?perms():null):custom?p.perms:null;
      await ppRpc("app_person_save",{p_user:p.user_id,p_name:name,p_phone:phone,p_email:email,p_job:key,p_location:loc,p_locs:locs,p_perms:pm,p_active:p.active!==false});
    }else{
      const id=await ppRpc("app_person_create",{p_phone:phone,p_password:$("#pppw").value,p_name:name,p_job:key,p_location:loc,p_locs:locs,p_email:email||null});
      if(isMgr()&&key!=="gm"&&isCustom()){
        /* الحساب اتعمل خلاص؛ لو الصلاحيات ما اتحفظتش ما نعملوش تاني */
        try{await ppRpc("app_person_save",{p_user:id,p_name:name,p_phone:phone,p_email:email,p_job:key,p_location:loc,p_locs:locs,p_perms:perms(),p_active:true})}
        catch(e){closeSheet();toast("الموظف اتضاف بس الصلاحيات ما اتحفظتش: "+e.message,true);done();return}
      }
    }
    closeSheet();toast("اتحفظ");done();
  });
}

/* ---------- اللوكيشن: بيتاخد لحظة الحضور والانصراف بس ---------- */
function ppPosition(opts){
  return new Promise((ok,no)=>{
    /* لو سؤال الإذن اتساب من غير رد، بعض المتصفحات مش بترجع خالص */
    const guard=setTimeout(()=>no({code:0}),opts.timeout+15000);
    navigator.geolocation.getCurrentPosition(p=>{clearTimeout(guard);ok(p.coords)},e=>{clearTimeout(guard);no(e)},opts);
  });
}
/* دقة عالية الأول، ولو المكان ما اتحددش محاولة كمان بدقة أقل */
async function ppLocate(onRetry){
  if(!navigator.geolocation)throw {code:-1};
  try{return await ppPosition({enableHighAccuracy:true,timeout:15000,maximumAge:0})}
  catch(e){
    if(e.code!==2&&e.code!==3)throw e;
    onRetry();return ppPosition({enableHighAccuracy:false,timeout:10000,maximumAge:30000});
  }
}
function ppGeoHelp(code,kind){
  const what=kind==="in"?"الحضور":"الانصراف";
  const why={"-1":"المتصفح ده مش بيعرف يحدد المكان. افتح الصفحة من Chrome أو Safari.",1:"الموقع مش مسموح له يعرف مكانك.",2:"الموبايل مش عارف يحدد مكانك. اتأكد إن اللوكيشن شغال.",3:"تحديد المكان أخد وقت طويل. اتأكد إن اللوكيشن شغال وقرّب من باب أو شباك.",0:"ما وصلناش رد. لو ظهرلك سؤال عن المكان دوس «سماح»."}[code];
  const how=code===-1?"":`<div><b>أندرويد:</b> اسحب من فوق الشاشة وشغّل «الموقع»، وبعدين دوس على العلامة اللي جنب عنوان الصفحة ← الأذونات ← الموقع الجغرافي ← سماح.</div>
  <div><b>آيفون:</b> الإعدادات ← الخصوصية والأمان ← خدمات الموقع ← شغّلها، وبعدين من نفس القايمة اختار المتصفح ← «أثناء استخدام التطبيق».</div>`;
  return `<b>${what} ما اتسجلش.</b><div>${why||"تحديد المكان ما نجحش."}</div>${how}<button type="button" class="btn" data-georetry>جرّب تاني</button>`;
}
async function ppAttend(btn,box,done,live=()=>true){
  const kind=btn.dataset.k;
  box.className="pp-geo";box.textContent="بنحدد مكانك… استنى ثواني. لو الموبايل سألك، دوس «سماح».";
  let c;
  try{c=await ppLocate(()=>{box.textContent="لسه بنحاول نحدد مكانك…"})}
  catch(e){
    box.className="pp-geo bad";box.innerHTML=ppGeoHelp(e.code,kind);
    box.querySelector("[data-georetry]").onclick=()=>btn.click();return;
  }
  if(!live())return;  /* قفل النافذة وهو بيتحدد: ما نسجّلش */
  box.textContent="بنسجّل…";
  try{await ppRpc("app_attend",{p_kind:kind,p_lat:c.latitude,p_lng:c.longitude,p_acc:c.accuracy})}
  catch(e){box.textContent="";throw e}
  toast(kind==="in"?"اتسجل حضورك":"اتسجل انصرافك");
  await done();
}
/* ---------- تذكير الحضور: بعد الدخول، وأول فتح في اليوم لو لسه ما سجلش ----------
   «تخطي» بيتحفظ لنفس الحساب ونفس اليوم، والدخول من جديد بيلغيه */
const ATT_SKIP="bh-att-skip";
let ppAskDay="";
async function ppAttendAsk(fresh){
  const me=S.me;if(!me||me.active===false)return;
  const day=cairoDay(0),mark=me.user_id+"|"+day;ppAskDay=day;
  try{if(fresh)localStorage.removeItem(ATT_SKIP);else if(localStorage.getItem(ATT_SKIP)===mark)return}catch(e){}
  let c;
  try{c=await ppRpc("app_person_card",{p_user:me.user_id,p_year:+day.slice(0,4),p_month:+day.slice(5,7)})}catch(e){return}
  /* من غير today = مالوش حضور */
  if(S.me!==me||!c||!c.today||c.today.in_at)return;
  ppAttendSheet(me,mark);
}
function ppAttendSheet(me,mark){
  if(S.me!==me||$("#attbox"))return;
  if($(".sheet,#scan,.acct-menu")){setTimeout(()=>ppAttendSheet(me,mark),1500);return}  /* مشغول في حاجة: بعد ما يخلص */
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet pp-att" id="sh" role="dialog" aria-modal="true" aria-labelledby="atttitle"><div class="box" id="attbox"><button type="button" class="pp-skip" id="cc">تخطي</button><h2 id="atttitle">سجّل حضورك</h2><div class="muted">اللوكيشن بيتسجل بس لحظة ما تدوس، ومفيش تتبّع طول اليوم.</div><button type="button" class="btn cta pp-attend" id="attgo" data-k="in">تحديد الموقع</button><div id="attgeo" role="status"></div></div></div>`);
  const btn=$("#attgo"),box=$("#attgeo");
  $("#cc").onclick=()=>{try{localStorage.setItem(ATT_SKIP,mark)}catch(e){}closeSheet()};
  btn.onclick=async()=>{
    btn.disabled=true;
    try{await ppAttend(btn,box,()=>{closeSheet();if(S.view==="me")render()},()=>btn.isConnected)}
    catch(e){box.className="pp-geo bad";box.textContent="الحضور ما اتسجلش. "+e.message}
    btn.disabled=false;
  };
  btn.focus({preventScroll:true});
}
/* نصف قطر أقرب فرع من فروع الشخص ليه مكان متسجل */
function ppRadius(p,lat,lng){
  const mine=S.locs.filter(l=>l.lat!=null&&l.lng!=null&&(ppAllLocs(p)||l.id===p.location_id||(p.locs||[]).includes(l.id)));
  const far=l=>Math.hypot(l.lat-lat,(l.lng-lng)*Math.cos(lat*Math.PI/180));
  return Number(mine.sort((a,b)=>far(a)-far(b))[0]?.radius_m)||200;
}
const ppMeters=m=>m<1000?num(Math.round(m))+" متر":num(Math.round(m/100)/10)+" كيلو";
function ppWhere(p,d,k,label){
  if(!d[k+"_at"])return "";
  if(d[k+"_lat"]==null||d[k+"_lng"]==null)return `<span class="pp-where"><span>${label}: <span class="muted">من غير لوكيشن</span></span></span>`;
  const lat=Number(d[k+"_lat"]),lng=Number(d[k+"_lng"]),dist=d[k+"_dist"];
  const [cls,text]=dist==null?["","مكان الفرع لسه ما اتسجلش"]:Number(dist)>ppRadius(p,lat,lng)?["out","بعيد "+ppMeters(Number(dist))]:["in","في الفرع"];
  return `<span class="pp-where"><span>${label}: <span class="tag ${cls}">${text}</span></span><a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noopener" aria-label="مكان ${label} على الخريطة">الخريطة</a></span>`;
}

/* ---------- صفحة الموظف ----------
   فوق: الهوية وحضور النهارده. تحت: الشهر، وأربع تابات (الشهر، الحضور، المرتب، بياناتي). */
const ppSvg=d=>`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ppIc={ok:ppSvg('<path d="m5 12.500 4.500 4.500L19 7.500"/>'),clock:ppSvg('<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'),x:ppSvg('<path d="m7 7 10 10M17 7 7 17"/>'),
  leave:ppSvg('<path d="M12 21V11M4 11.500a8 8 0 0 1 16 0zM12 3.500V2"/>'),off:ppSvg('<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>'),dot:ppSvg('<circle cx="12" cy="12" r="2.500"/>'),
  warn:ppSvg('<path d="M12 4 2.800 19.500h18.400zM12 10v4.500M12 17v.01"/>'),pay:ppSvg('<rect x="2.500" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.600"/><path d="M6 9.500v.01M18 14.500v.01"/>'),
  prev:ppSvg('<path d="m9 5 7 7-7 7"/>'),next:ppSvg('<path d="m15 5-7 7 7 7"/>'),cam:ppSvg('<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.200"/>')};
/* حالة اليوم: [النص، الأيقونة] */
const PP_ST={present:["حاضر","ok"],late:["متأخر","clock"],absent:["غايب","x"],leave:["إجازة","leave"],off:["راحة","off"],today:["النهارده","dot"],future:["لسه ما جاش",""],untracked:["من غير تسجيل",""]};
const ppTag=s=>`<span class="pp-st ${s}">${ppIc[PP_ST[s][1]]||""}${PP_ST[s][0]}</span>`;
const PP_TABS=[["month","الشهر"],["days","الحضور"],["pay","المرتب"],["info","بياناتي"]];
const ppMonthBar=()=>`<div class="rp-per pp-per"><button type="button" id="ppprev" aria-label="الشهر اللي فات">${ppIc.prev}</button><b id="ppmon" aria-live="polite"></b><button type="button" id="ppnext" aria-label="الشهر اللي بعده">${ppIc.next}</button></div>`;
/* آخر شهر كان مفتوح لنفس الشخص: الرجوع بين التابات بيفضل عليه */
let ppKeep={};
function vMe(){return ppPerson(S.me.user_id,true)}
function openPerson(id){return ppPerson(id,false)}
function ppPerson(id,own){
  const now=cairoDay(0),cur={y:+now.slice(0,4),m:+now.slice(5,7)};
  const go=payGo&&payGo.id===id?payGo:null;payGo=null;
  const back=tabWant||(own?S.tab.k:""),keep=go||(back&&ppKeep.id===id?ppKeep:null);
  const st={id,own,self:id===S.me.user_id,y:keep?keep.y:cur.y,m:keep?keep.m:cur.m,cur,card:null,pay:null,day:"",seePay:isMgr()||id===S.me.user_id};
  const tabs=PP_TABS.filter(t=>t[0]!=="pay"||st.seePay).map(([k,t])=>[k,k==="info"&&!own?"البيانات":t]);
  st.tab=go?go.tab:own&&tabs.some(t=>t[0]===S.tab.k)?S.tab.k:"month";
  $("#main").innerHTML=`<div id="pproot" class="pp">${own?"":`<button type="button" class="chip pp-back" id="ppback">→ رجوع</button>`}<div id="pptop"><div class="pp-hsk" aria-hidden="true"></div></div>
  <div class="pp-ctl">${ppMonthBar()}<div id="pptabs"></div></div>
  <div id="ppbody">${lkLoad(3)}</div></div>`;
  st.root=$("#pproot");
  if(!own)$("#ppback").onclick=()=>{S.view==="people"?vPeople():render()};
  const move=d=>{[st.y,st.m]=payMonShift(st.y,st.m,d);st.day="";ppLoad(st)};
  $("#ppprev").onclick=()=>move(-1);
  $("#ppnext").onclick=()=>move(1);
  subTabs(tabs,st.tab,k=>{st.tab=k;ppBody(st)},$("#pptabs"));
  window.scrollTo(0,0);
  return ppLoad(st);
}
async function ppLoad(st){
  if(!st.root.isConnected)return;
  const seq=++ppSeq,alive=()=>seq===ppSeq&&st.root.isConnected,body=$("#ppbody");
  ppKeep={id:st.id,y:st.y,m:st.m};
  $("#ppmon").textContent=payMon(payYm(st.y,st.m));
  $("#ppnext").disabled=st.y===st.cur.y&&st.m===st.cur.m;
  body.setAttribute("aria-busy","true");if(st.card)body.classList.add("pp-dim");
  try{
    const [c,pay]=await Promise.all([ppRpc("app_person_card",{p_user:st.id,p_year:st.y,p_month:st.m}),payLoad(st)]);
    await ppSign([c.person.photo]).catch(()=>{});
    if(!alive())return;
    st.card=c;st.pay=pay;
  }catch(e){
    if(!alive())return;
    st.card=null;body.removeAttribute("aria-busy");body.className="";
    lkFail(body,e.message,()=>ppLoad(st));
    /* كلمة السر مكانها هنا بس، فما تستناش الكارت */
    if(st.own){body.insertAdjacentHTML("beforeend",`<button type="button" class="chip" id="pppass">تغيير كلمة السر</button>`);$("#pppass").onclick=changePwSheet}
    return;
  }
  const p=st.card.person;
  st.manage=!st.own&&canEdit("people")&&(isMgr()||(!st.self&&p.role!=="manager"));
  st.del=st.manage&&canDel("people");
  body.removeAttribute("aria-busy");body.className="";
  ppHero(st);ppBody(st);if(st.own)wfPersonalTasks();exportMount($("#pproot"),()=>employeeExport(st));
}
/* الهوية وحضور النهارده */
function ppHero(st){
  const c=st.card,p=c.person,own=st.own,t=c.today,on=p.active!==false;
  const act=own&&on?(!t||!t.in_at?["in","تسجيل حضور"]:!t.out_at?["out","تسجيل انصراف"]:null):null;
  /* من غير today = مالوش حضور */
  const now=!on||!t?"":!t.in_at?["wait",own?"لسه ما سجلتش حضور النهارده":"لسه ما سجلش حضور النهارده"]:!t.out_at?["on",`${own?"حضرت":"حضر"} الساعة <b>${ppTime(t.in_at)}</b>`]:["done",`من <b>${ppTime(t.in_at)}</b> لحد <b>${ppTime(t.out_at)}</b>`];
  $("#pptop").innerHTML=`<section class="rp-lead pp-hero"><div class="pp-id">${own?`<button type="button" class="pp-photo" id="ppphoto" aria-label="تغيير الصورة">${ppPhoto(p)}<i>${ppIc.cam}</i></button><input type="file" id="ppfile" accept="image/*" hidden>`:ppPhoto(p)}
    <div class="pp-main"><h2 class="${p.name.length>24?"long":""}">${esc(p.name)}</h2><b class="pp-role">${esc(p.job_name||"من غير وظيفة")}</b><span class="muted">كود الموظف: <bdi dir="ltr">${esc(p.employee_code||"—")}</bdi></span><span class="pp-br">${esc(ppBranch(p))}</span></div>${on?"":ppStatus(p)}</div>
    ${now?`<div class="pp-now ${now[0]}"><span class="pp-nowt">${now[0]==="wait"?ppIc.clock:ppIc.ok}<span>${now[1]}${now[0]==="done"&&own?"، شكرًا على تعبك":""}</span></span>${act?`<button type="button" class="btn cta pp-attend" id="ppatt" data-k="${act[0]}">${act[1]}</button><div id="ppgeo" role="status"></div><small class="pp-geonote">مكانك بيتسجل لحظة ما تدوس بس، ومفيش تتبّع طول اليوم.</small>`:""}</div>`:""}</section>`;
  if(!own)return;
  $("#ppphoto").onclick=()=>$("#ppfile").click();
  $("#ppfile").onchange=e=>{const f=e.target.files[0];if(f)ppUpload(st,f)};
  if($("#ppatt"))ppBusy($("#ppatt"),()=>ppAttend($("#ppatt"),$("#ppgeo"),async()=>{st.y=st.cur.y;st.m=st.cur.m;st.day="";await ppLoad(st)}));
}
function ppBody(st){
  if(!st.card)return;
  const host=$("#ppbody");
  ({month:ppMonthTab,days:ppDaysTab,pay:payTab,info:ppInfoTab})[st.tab](st,host);
  ppWire(st);
}
/* بونص وخصم وحذفهم: موجودين في أكتر من تاب */
function ppWire(st){
  const reload=()=>ppLoad(st);
  st.root.querySelectorAll("[data-adj]").forEach(b=>b.onclick=()=>ppAdjust(st.card.person,b.dataset.adj,reload));
  st.root.querySelectorAll("[data-del]").forEach(b=>ppBusy(b,async()=>{
    if(!confirm("تمسح البند ده؟"))return;
    await ppRpc("app_adjust_del",{p_id:b.dataset.del});toast("اتمسح");await reload();
  }));
  st.root.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{$(`#pptabs [data-t="${b.dataset.go}"]`).click();$(".pp-ctl").scrollIntoView({block:"nearest"})});
}
function ppAdjList(st){
  const adj=st.card.adjust||[];
  return `<h3>البونص والخصومات</h3>${adj.map(a=>`<div class="pp-row"><span class="pp-main"><span><span class="tag ${a.kind==="bonus"?"in":"out"}">${a.kind==="bonus"?"بونص":"خصم"}</span> <b>${money2(a.amount)}</b></span><span class="muted">${ppDay(a.day)}${a.note?" · "+esc(a.note):""}</span></span>${st.del?`<button type="button" class="chip" data-del="${esc(a.id)}">حذف</button>`:""}</div>`).join("")||`<div class="muted">مفيش بونص ولا خصومات في الشهر ده</div>`}${st.manage?`<div class="pp-tools"><button type="button" class="chip" data-adj="bonus">إضافة بونص</button><button type="button" class="chip" data-adj="deduct">إضافة خصم</button></div>`:""}`;
}

/* ---------- تاب الشهر ---------- */
function ppMonthTab(st,host){
  const c=st.card,s=c.sales||{},d=(st.pay||{}).d,wd=c.withdrawals||[],cnt=num(s.count||0);
  const net=!st.seePay?"":d&&d.configured?`<button type="button" class="pp-sm net" data-go="pay"><span>صافي المرتب</span>${payTag(d.status)}<b class="${payNet(d)<0?"neg":""}">${payN(d.net)} <small>ج.م.</small></b><i>${ppIc.next}</i></button>`
    :`<button type="button" class="pp-sm net" data-go="pay"><span>صافي المرتب</span><em>${d?"لسه ما اتحددش":(st.pay||{}).err?"ما اتحمّلش، دوس وجرّب تاني":"بعد تحديث النظام"}</em><i>${ppIc.next}</i></button>`;
  host.innerHTML=`<div class="pp-sum">${net}
    <div class="pp-sm sale"><span>المبيعات</span><b>${money(s.total)}</b><small>${cnt} عملية بيع${Number(s.returns)?` · ${num(s.returns)} مرتجع`:""}</small></div>
    <button type="button" class="pp-sm att" data-go="days"><span>الحضور</span><b>${lkCount(Number(c.days_count)||0,"يوم واحد","يومين","أيام","يوم")}</b><small>${ppHours(c.hours)} ساعة${d&&d.configured?`<br>غياب ${num(d.absence_days||0)} · تأخير ${num(d.late_days||0)}`:""}</small></button></div>
  <section class="card"><h3>المبيعات يوم بيوم</h3>${ppChart(st,c.daily||[])}</section>
  ${st.seePay?"":`<section class="card">${ppAdjList(st)}</section>`}
  <section class="card"><h3>سحب المنتجات</h3>${wd.map(w=>`<div class="pp-row"><span class="pp-main"><b>${(w.items||[]).map(i=>esc(i.name)+" × "+num(i.qty)).join("، ")}</b><span class="muted">${ppDay(String(w.day).slice(0,10))}${w.note?" · "+esc(w.note):""}</span></span><b>${money2(w.total)}</b></div>`).join("")||`<div class="muted">مفيش مسحوبات في الشهر ده</div>`}</section>`;
}

/* ---------- تاب الحضور ---------- */
/* أيام الشهر كلها. الحالة من كشف المرتب لو متاح، والأوقات والمكان من سجل الحضور.
   من غير كشف (قاعدة قديمة، أو صاحب صلاحية الموظفين): حاضر أو من غير تسجيل بس */
function ppDaysOf(st){
  const c=st.card,pay=new Map((((st.pay||{}).d||{}).days||[]).map(d=>[String(d.day).slice(0,10),d])),att=new Map((c.days||[]).map(d=>[d.day,d])),now=cairoDay(0);
  const last=new Date(Date.UTC(st.y,st.m,0)).getUTCDate();
  return Array.from({length:last},(_,i)=>{
    const day=payYm(st.y,st.m).slice(0,8)+String(i+1).padStart(2,"0"),a=att.get(day),p=pay.get(day);
    const state=p&&PP_ST[p.state]?p.state:a?"present":day===now?"today":day>now?"future":"untracked";
    return {n:i+1,...p,...a,day,state,has:!!a};
  });
}
function ppDaysTab(st,host){
  const c=st.card,d=(st.pay||{}).d,full=!!(d&&d.configured),days=ppDaysOf(st),now=cairoDay(0);
  if(!days.some(x=>x.day===st.day))st.day=days.some(x=>x.day===now)?now:([...days].reverse().find(x=>x.has)||days[0]).day;
  /* الأسبوع بيبدأ السبت */
  const pad=(new Date(days[0].day+"T00:00:00Z").getUTCDay()+1)%7;
  const cells=[["حضور",payDaysN(c.days_count||0),"in"],...(full?[["غياب",Number(d.absence_days)?payDaysN(d.absence_days):"مفيش",Number(d.absence_days)?"bad":""],["تأخير",Number(d.late_days)?payDaysN(d.late_days):"مفيش",Number(d.late_days)?"late":"",Number(d.late_minutes)?payMinN(d.late_minutes):""]]:[]),["ساعات الشغل",ppHours(c.hours),""]];
  const locked=st.manage&&d&&d.configured&&d.status!=="open";
  const used=new Set(days.map(x=>x.state)),row=x=>`<div class="pp-row"><span class="pp-main"><b>${ppDay(x.day)}</b><span class="muted">${x.has?`من ${ppTime(x.in_at)} إلى ${ppTime(x.out_at)} · ${x.out_at?ppHours(x.hours)+" ساعة":"لسه ما انصرفش"}`:esc(x.note||"")}</span></span>${ppTag(x.state)}</div>`;
  const list=days.filter(x=>!["future","untracked","today"].includes(x.state)).reverse();
  host.innerHTML=`<dl class="pp-cnt">${cells.map(([t,v,k,s])=>`<div class="${k}"><dt>${t}</dt><dd>${v}</dd>${s?`<small>${s}</small>`:""}</div>`).join("")}</dl>
  <section class="card pp-calc"><div class="pp-cal" role="group" aria-label="أيام ${payMon(payYm(st.y,st.m))}">${PAY_DAYS.map(([,t])=>`<span class="pp-wd" aria-hidden="true">${t}</span>`).join("")}${days.map((x,i)=>`<button type="button" class="pp-d ${x.state} ${x.day===now?"now":""}" ${i?"":`style="grid-column-start:${pad+1}"`} data-cal="${x.day}" aria-pressed="${x.day===st.day}" aria-label="${ppDay(x.day)}، ${PP_ST[x.state][0]}"><b>${num(x.n)}</b>${ppIc[PP_ST[x.state][1]]||""}<small>${["future","untracked"].includes(x.state)?"":PP_ST[x.state][0]}</small></button>`).join("")}</div>
  <div id="ppday" class="pp-dayb" aria-live="polite"></div></section>
  ${locked?`<div class="py-msg warn">${ppIc.warn}<span>مرتب الشهر ده ${d.status==="paid"?"اتصرف":"معتمد"}، فتعديل الحضور مش هيغيّر الكشف.</span></div>`:""}
  ${d&&!full?`<div class="muted">الغياب والتأخير بيبانوا بعد ما المدير يحدد مواعيد الشغل.</div>`:""}
  ${st.manage?`<div class="pp-tools"><button type="button" class="chip" id="ppadd">تسجيل يوم</button></div>`:""}
  ${list.length?`<details class="card pp-all"><summary>كل الأيام بالمواعيد</summary>${list.map(row).join("")}</details>`:""}`;
  host.querySelectorAll("[data-cal]").forEach(b=>b.onclick=()=>{
    st.day=b.dataset.cal;host.querySelectorAll("[data-cal]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));
    ppDayBox(st,days);
    const r=$("#ppday").getBoundingClientRect(),nav=$(".tabs");
    if(r.bottom>innerHeight-(nav?nav.offsetHeight:0))$("#ppday").scrollIntoView({block:"center",behavior:calm()?"auto":"smooth"});
  });
  if($("#ppadd"))$("#ppadd").onclick=()=>ppAttendForm(st,null,st.del,()=>ppLoad(st));
  ppDayBox(st,days);
}
/* تفاصيل اليوم المختار تحت التقويم */
function ppDayBox(st,days){
  const x=days.find(d=>d.day===st.day),p=st.card.person,box=$("#ppday"),reload=()=>ppLoad(st),old=(st.pay||{}).old;
  const what=x.has?`<div class="pp-io"><span>الحضور<b>${ppTime(x.in_at)}</b></span><span>الانصراف<b>${x.out_at?ppTime(x.out_at):x.day===cairoDay(0)?"لسه":"ما اتسجلش"}</b></span><span>الساعات<b>${x.out_at?ppHours(x.hours):"—"}</b></span></div>`
    :`<div class="muted">${{absent:"مفيش حضور متسجل، واليوم محسوب غياب.",leave:x.note?esc(x.note):"إجازة بإذن، مش محسوبة غياب.",off:"يوم راحة.",today:"لسه مفيش حضور النهارده.",future:"اليوم ده لسه ما جاش.",untracked:"مفيش حضور متسجل."}[x.state]||""}</div>`;
  box.innerHTML=`<div class="pp-dh"><b>${ppDay(x.day)}</b>${ppTag(x.state)}</div>${what}${x.state==="late"&&x.late_min?`<div class="pp-lt">اتأخر ${payMinN(x.late_min)}</div>`:""}${x.has&&!st.own?ppWhere(p,x,"in","الحضور")+ppWhere(p,x,"out","الانصراف"):""}
  ${st.manage?`<div class="pp-tools">${x.has?`<button type="button" class="chip" id="ppde">تعديل اليوم</button>`:x.state!=="future"&&x.day<=cairoDay(0)?`<button type="button" class="chip" id="ppde">تسجيل حضور</button>`:""}${old||x.has||!isMgr()?"":x.state==="leave"?`<button type="button" class="chip" id="ppleave">إلغاء الإجازة</button>`:`<button type="button" class="chip" id="ppleave">إجازة بإذن</button>`}</div>`:""}`;
  if($("#ppde"))$("#ppde").onclick=()=>ppAttendForm(st,x.has?x:null,st.del,reload,x.day);
  if($("#ppleave"))$("#ppleave").onclick=()=>ppLeave(st,x,reload);
}
function ppLeave(st,x,done){
  const off=x.state==="leave",t=off?"إلغاء الإجازة":"إجازة بإذن";
  ppSheetOpen(t,`<h2>${t}</h2><div class="muted">${esc(st.card.person.name)} · ${ppDay(x.day)}</div>${off?`<p class="py-ask">اليوم هيرجع يتحسب عادي${x.day<cairoDay(0)?"، ولو مفيش حضور هيبقى غياب":""}.</p>`:`<div class="pp-form"><label>السبب (اختياري)<input type="text" id="pplv" maxlength="200"></label><div class="muted">اليوم مش هيتحسب غياب.</div></div>`}${ppButtons(off?"إلغاء الإجازة":"حفظ")}`);
  ppBusy($("#ppok"),async()=>{
    try{await ppRpc("app_leave_set",{p_user:st.id,p_day:x.day,p_on:!off,p_note:off?null:$("#pplv").value.trim()||null})}
    catch(e){if(payOld(e))throw new Error("الإجازات هتشتغل بعد تحديث النظام.");throw e}
    closeSheet();toast(off?"الإجازة اتلغت":"الإجازة اتسجلت");await done();
  });
}

/* ---------- تاب البيانات ---------- */
function ppInfoTab(st,host){
  const p=st.card.person,own=st.own,reload=()=>ppLoad(st),ltr=v=>v?`<span dir="ltr">${esc(v)}</span>`:"";
  /* صفحتي: app_me هو المرجع لتاريخ الميلاد والعنوان */
  const born=(own?S.me.birth_date:null)||p.birth_date,addr=(own?S.me.address:null)||p.address;
  const rows=[["رقم الدخول",ltr(p.phone)],["رقم التواصل",p.phone_contact&&p.phone_contact!==p.phone?ltr(p.phone_contact):""],["الإيميل",ltr(p.email)],["تاريخ الميلاد",born?`${ppDay(born,{day:"numeric",month:"long",year:"numeric"})} · ${num(ppAge(born))} سنة`:""],["العنوان",esc(addr||"")],["الوظيفة",esc(p.job_name||"من غير وظيفة")],["الفرع",esc(ppBranch(p))],["الحساب",ppStatus(p)]];
  host.innerHTML=`<section class="card"><dl class="pp-dl">${rows.filter(r=>r[1]).map(([t,v])=>`<div><dt>${t}</dt><dd>${v}</dd></div>`).join("")}</dl></section>
  ${own?`<div class="pp-tools"><button type="button" class="btn" id="ppcontact">تعديل بياناتي</button><button type="button" class="btn ghost" id="pppass">تغيير كلمة السر</button></div>`:""}
  ${st.manage?`<div class="pp-tools"><button type="button" class="btn" id="ppedit">تعديل البيانات</button>${isMgr()?`<button type="button" class="btn ghost" id="ppsetpw">كلمة سر جديدة</button>`:""}${st.self?"":`<button type="button" class="chip ${p.active===false?"":"pp-stop"}" id="pptoggle">${p.active===false?"تشغيل الحساب":"إيقاف الحساب"}</button>`}</div>`:""}`;
  if(own){ppBusy($("#ppcontact"),()=>ppEditMe(p));$("#pppass").onclick=changePwSheet}
  if(!st.manage)return;
  $("#ppedit").onclick=()=>ppForm(p,reload);
  if($("#ppsetpw"))$("#ppsetpw").onclick=()=>ppPassword(p);
  if($("#pptoggle"))ppBusy($("#pptoggle"),async()=>{
    const off=p.active!==false;
    if(!confirm((off?"توقف حساب ":"تشغّل حساب ")+p.name+"؟"))return;
    await ppRpc("app_person_save",{p_user:p.user_id,p_name:p.name,p_phone:p.phone,p_email:p.email||"",p_job:p.job,p_location:p.location_id,p_locs:p.locs,p_perms:p.perms_custom?p.perms:null,p_active:!off});
    toast(off?"الحساب اتوقف":"الحساب اشتغل");await reload();
  });
}
function ppChart(st,daily){
  const by=new Map(daily.map(d=>[Number(String(d.day).slice(8,10)),d]));
  if(!by.size)return `<div class="muted">مفيش مبيعات في الشهر ده</div>`;
  const last=new Date(Date.UTC(st.y,st.m,0)).getUTCDate(),max=Math.max(0,...daily.map(d=>Number(d.total)||0));
  const label=n=>`يوم ${num(n)}: ${num(by.get(n)?.count||0)} عملية بيع، ${money(by.get(n)?.total)}`;
  const all=Array.from({length:last},(_,i)=>i+1);
  return `<div class="muted">أعلى يوم: ${money(max)}</div>
  <ol class="pp-bars" aria-label="قيمة المبيعات لكل يوم">${all.map(n=>`<li aria-label="${label(n)}" title="${label(n)}"><i class="${max&&(Number(by.get(n)?.total)||0)===max?"mx":""}" style="height:${Math.max(0,(Number(by.get(n)?.total)||0)/(max||1)*100)}%"></i></li>`).join("")}</ol>
  <div class="pp-axis" aria-hidden="true"><span>${num(1)}</span><span>${num(Math.ceil(last/2))}</span><span>${num(last)}</span></div>
  <details><summary>الأرقام يوم بيوم</summary>${[...by.keys()].sort((a,b)=>a-b).map(n=>`<div class="pp-row">${label(n)}</div>`).join("")}</details>`;
}

/* ---------- نوافذ صفحة الموظف ---------- */
async function ppUpload(st,file){
  const btn=$("#ppphoto");btn.disabled=true;
  try{
    const bmp=await createImageBitmap(file),k=Math.min(1,600/Math.max(bmp.width,bmp.height));
    const cv=document.createElement("canvas");cv.width=Math.round(bmp.width*k);cv.height=Math.round(bmp.height*k);
    cv.getContext("2d").drawImage(bmp,0,0,cv.width,cv.height);
    const toBlob=t=>new Promise(ok=>cv.toBlob(ok,t,.85));
    let blob=await toBlob("image/webp");
    /* متصفحات مش بتعرف تطلّع webp */
    if(!blob||blob.type!=="image/webp")blob=await toBlob("image/jpeg");
    const path=`${S.me.user_id}/${uid()}.${blob.type==="image/webp"?"webp":"jpg"}`;
    const {error}=await sb.storage.from("staff-photos").upload(path,blob,{contentType:blob.type});
    if(error)throw error;
    try{await ppRpc("app_me_update",{p:{photo:path}})}
    catch(e){if(e.code!=="PGRST202")throw e;await ppRpc("app_me_save",{p_phone_contact:null,p_email:null,p_photo:path})}
    S.me.photo=path;paintAvatar();toast("الصورة اتغيرت");
    await ppLoad(st);
  }catch(e){toast("الصورة ما اترفعتش: "+e.message,true)}
  btn.disabled=false;
}
const ppAge=d=>{const t=cairoDay(0);return t.slice(0,4)-d.slice(0,4)-(t.slice(5)<d.slice(5,10)?1:0)};
/* كل البيانات الشخصية. قبل تحديث القاعدة (app_me من غير birth_date) بتفضل نافذة التواصل القديمة */
async function ppEditMe(p){
  const me=await ppRpc("app_me");
  if(!me||!("birth_date" in me))return ppContact(p,()=>render());
  const now={full_name:me.full_name||me.name||"",birth_date:String(me.birth_date||"").slice(0,10),contact_phone:me.contact_phone||me.phone_contact||"",email:me.email||"",address:me.address||""};
  ppSheetOpen("بياناتي",`<h2>بياناتي</h2><div class="pp-form">
  <label>الاسم<input type="text" id="men" autocomplete="name" maxlength="80" value="${esc(now.full_name)}"></label>
  <label>تاريخ الميلاد<span class="pp-born"><input type="date" id="meb" min="1920-01-01" max="${cairoDay(0)}" value="${esc(now.birth_date)}"><b id="meage" aria-live="polite"></b></span></label>
  <label>رقم التواصل<input type="text" id="mep" dir="ltr" inputmode="tel" autocomplete="tel" value="${esc(now.contact_phone)}"></label>
  <label>الإيميل<input type="text" id="mee" dir="ltr" inputmode="email" autocapitalize="none" autocomplete="email" value="${esc(now.email)}"></label>
  <div class="muted">الإيميل للتواصل بس، مش بتدخل بيه.</div>
  <label>العنوان<textarea id="mea" rows="2" maxlength="300" autocomplete="street-address">${esc(now.address)}</textarea></label>
  <dl class="pp-ro"><div><dt>الوظيفة</dt><dd>${esc(p.job_name||"من غير وظيفة")}</dd></div><div><dt>الفرع</dt><dd>${esc(ppBranch(p))}</dd></div></dl>
  <details><summary>صلاحياتي</summary>${p.job==="gm"||p.role==="manager"?`<div class="pp-full">صلاحية كاملة على كل الصفحات</div>`:ppMatrix(p.perms||{})}</details>
  <div class="muted">الوظيفة والفرع والصلاحيات بيغيّرهم المدير.</div>
  </div>${ppButtons("حفظ")}`);
  const age=()=>{const v=$("#meb").value;$("#meage").textContent=v&&v<=cairoDay(0)?num(ppAge(v))+" سنة":""};
  $("#meb").oninput=age;age();
  ppBusy($("#ppok"),async()=>{
    const v={full_name:$("#men").value.trim(),birth_date:$("#meb").value,contact_phone:norm($("#mep").value).replace(/[\s-]/g,""),email:$("#mee").value.trim(),address:$("#mea").value.trim()};
    if(!v.full_name){toast("اكتب الاسم",true);return}
    if(v.birth_date&&(v.birth_date>cairoDay(0)||v.birth_date<"1920-01-01")){toast("تاريخ الميلاد مش صح",true);return}
    if(v.contact_phone&&!/^\+?\d{8,15}$/.test(v.contact_phone)){toast("اكتب رقم تليفون صح",true);return}
    if(v.email&&!/^\S+@\S+\.\S+$/.test(v.email)){toast("الإيميل مش صح",true);return}
    const diff=Object.fromEntries(Object.entries(v).filter(([k,x])=>x!==now[k]));
    if(!Object.keys(diff).length){closeSheet();return}
    let old=false;
    try{await ppRpc("app_me_update",{p:diff})}
    catch(e){
      if(e.code!=="PGRST202")throw e;
      old=true;await ppRpc("app_me_save",{p_phone_contact:"contact_phone" in diff?diff.contact_phone:null,p_email:"email" in diff?diff.email:null,p_photo:null});
    }
    const fresh=await ppRpc("app_me").catch(()=>null);
    if(fresh){Object.assign(S.me,fresh);const n=S.names.find(x=>x.user_id===S.me.user_id);if(n)n.name=S.me.name}
    closeSheet();toast(old?"اتحفظ التليفون والإيميل بس. الباقي محتاج تحديث القاعدة.":"اتحفظ",old);render();
  });
}
function ppContact(p,done){
  ppSheetOpen("بيانات التواصل",`<h2>بيانات التواصل</h2><div class="pp-form">
  <label>رقم للتواصل<input type="text" id="ppcp" dir="ltr" inputmode="tel" value="${esc(p.phone_contact||"")}"></label>
  <label>الإيميل<input type="text" id="ppce" dir="ltr" inputmode="email" autocapitalize="none" value="${esc(p.email)}"></label></div>${ppButtons("حفظ")}`);
  ppBusy($("#ppok"),async()=>{
    const phone=norm($("#ppcp").value),email=$("#ppce").value.trim();
    await ppRpc("app_me_save",{p_phone_contact:phone===(p.phone_contact||"")?null:phone,p_email:email===(p.email||"")?null:email,p_photo:null});
    closeSheet();toast("اتحفظ");done();
  });
}
function ppPassword(p){
  ppSheetOpen("كلمة سر جديدة",`<h2>كلمة سر جديدة</h2><div class="muted">لحساب ${esc(p.name)}. قولهاله بنفسك، مش هتظهر تاني.</div><div class="pp-form">
  <label>كلمة السر<input type="password" id="ppnp" autocomplete="new-password" placeholder="6 حروف على الأقل"></label></div>${ppButtons("تغيير")}`);
  ppBusy($("#ppok"),async()=>{
    const v=$("#ppnp").value;if(v.length<6){toast("كلمة السر لازم 6 حروف على الأقل",true);return}
    await ppRpc("app_admin_set_password",{p_user:p.user_id,p_password:v});
    closeSheet();toast("كلمة السر اتغيرت");
  });
}
function ppAdjust(p,kind,done){
  const title=kind==="bonus"?"إضافة بونص":"إضافة خصم",req=uid();
  ppSheetOpen(title,`<h2>${title}</h2><div class="muted">${esc(p.name)}</div><div class="pp-form">
  <label>المبلغ<input type="number" id="ppam" min="0" step="any" inputmode="decimal"></label>
  <label>التاريخ<input type="date" id="ppad" value="${cairoDay(0)}" max="${cairoDay(0)}"></label>
  <label>السبب<input type="text" id="ppan"></label></div>${ppButtons("حفظ")}`);
  ppBusy($("#ppok"),async()=>{
    const amount=Number($("#ppam").value),day=$("#ppad").value,note=$("#ppan").value.trim();
    if(!(amount>0)){toast("اكتب المبلغ",true);return}
    if(!day){toast("اختار التاريخ",true);return}
    if(!note){toast("اكتب السبب",true);return}
    await ppRpc("app_adjust_add",{p_user:p.user_id,p_kind:kind,p_amount:amount,p_note:note,p_day:day,p_request:req});
    closeSheet();toast("اتحفظ");done();
  });
}
function ppAttendForm(st,d,del,done,day0){
  const hm=t=>t?cairoInput(t).slice(11,16):"";
  ppSheetOpen("الحضور",`<h2>${d?"تعديل يوم":"تسجيل يوم"}</h2><div class="muted">${esc(st.card.person.name)}</div><div class="pp-form">
  <label>اليوم<input type="date" id="ppdd" value="${esc(d?d.day:day0||cairoDay(0))}" max="${cairoDay(0)}" ${d?"disabled":""}></label>
  <label>وقت الحضور<input type="time" id="ppin" value="${d?hm(d.in_at):""}"></label>
  <label>وقت الانصراف (اختياري)<input type="time" id="ppout" value="${d?hm(d.out_at):""}"></label>
  <div class="muted">لو الانصراف قبل الحضور، بيتحسب تاني يوم.</div></div>${ppButtons("حفظ")}${d&&del?`<button type="button" class="chip pp-del" id="ppdel">حذف اليوم ده</button>`:""}`);
  ppBusy($("#ppok"),async()=>{
    const day=$("#ppdd").value,i=$("#ppin").value,o=$("#ppout").value;
    if(!day){toast("اختار اليوم",true);return}
    if(!i){toast("اكتب وقت الحضور",true);return}
    const next=new Date(day+"T00:00:00Z");next.setUTCDate(next.getUTCDate()+1);
    await ppRpc("app_attend_set",{p_user:st.id,p_day:day,p_in:ppInstant(day,i),p_out:o?ppInstant(o>i?day:next.toISOString().slice(0,10),o):null});
    closeSheet();toast("اتحفظ");done();
  });
  if($("#ppdel"))ppBusy($("#ppdel"),async()=>{
    if(!confirm("تمسح حضور اليوم ده؟"))return;
    await ppRpc("app_attend_del",{p_user:st.id,p_day:d.day});
    closeSheet();toast("اتمسح");done();
  });
}

/* ---------- ملخص الصلاحيات في «بياناتي». جدول الوظايف في admin.js ---------- */
function ppMatrix(perms){
  const hidden=[];
  const body=PERM_SECTIONS.map(([t,keys])=>{
    const rows=keys.filter(k=>permKeys().includes(k)).filter(k=>{const on=Number(perms[k])>0;if(!on)hidden.push(PERM_T[k]);return on});
    return rows.length?`<div class="pp-sec">${esc(t)}</div><dl class="pp-mx">${rows.map(k=>`<div><dt>${esc(PERM_T[k])}</dt><dd class="lv${Number(perms[k])}">${PERM_LV[perms[k]]||""}</dd></div>`).join("")}</dl>`:"";
  }).join("");
  if(!body)return `<div class="pp-full">مفيش صفحات ظاهرة</div>`;
  return body+(hidden.length?`<div class="muted pp-hidden">مخفي: ${esc(hidden.join("، "))}</div>`:"");
}
