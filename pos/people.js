/* ---------- الموظفين، صفحتي، الوظايف والصلاحيات ---------- */
const PERM_SECTIONS=[
  ["البيع",["sell","ord"]],
  ["المخزون",["move_recv","move_issue","move_ret","stock","all","prod","sup","review"]],
  ["العملاء",["cust","revs","fb"]],
  ["الحسابات",["exp","wd","rep","log"]],
  ["الإدارة",["people","jobs","disc","zones","set","notif"]]
];
const PERM_T={sell:"بيع",ord:"طلبات الموقع",move_recv:"استلام",move_issue:"صرف",move_ret:"مرتجع",stock:"مخزوني",all:"كل المخازن",prod:"الأصناف",sup:"الموردين",review:"عكس إذن",cust:"العملاء",revs:"آراء العملاء",fb:"الشكاوى والاقتراحات",exp:"المصروفات",wd:"المسحوبات",rep:"التقارير",log:"سجل الحركة",people:"الموظفين",jobs:"الوظايف والصلاحيات",disc:"الخصومات",zones:"أسعار الشحن",set:"الإعدادات",notif:"الإشعارات"};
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
  host.innerHTML=PERM_SECTIONS.map(([t,keys])=>`<div class="pp-sec">${esc(t)}</div>`+keys.filter(k=>permKeys().includes(k)).map(k=>`<fieldset class="pp-perm"><legend>${esc(PERM_T[k])}</legend><div>${PERM_LV.map((l,i)=>`<label><input type="radio" name="pm_${k}" value="${i}" ${Number(perms[k]||0)===i?"checked":""}><span>${l}</span></label>`).join("")}</div></fieldset>`).join("")).join("");
  return ()=>Object.fromEntries(permKeys().map(k=>[k,Number(host.querySelector(`[name="pm_${k}"]:checked`).value)]));
}

/* ---------- قائمة الموظفين ---------- */
async function vPeople(){
  if(!can("people")){toast("مش مسموح",true);return}
  const seq=++ppSeq;
  $("#main").innerHTML=`<div id="pproot"><div class="row pp-head lk-head"><h2 class="sp">الموظفين<small id="ppcnt"></small></h2>${canEdit("people")?`<button class="btn" id="ppnew" disabled>موظف جديد</button>`:""}</div>
  <div class="search"><input type="search" id="ppq" placeholder="اسم أو رقم" aria-label="دور بالاسم أو الرقم" value="${esc(pplF.q)}"></div><div id="ppf"></div>
  <div id="pplist">${lkLoad(5)}</div></div>`;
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

/* ---------- صفحة الموظف ---------- */
function vMe(){return ppPerson(S.me.user_id,true)}
function openPerson(id){return ppPerson(id,false)}
function ppPerson(id,own){
  const now=cairoDay(0),cur={y:+now.slice(0,4),m:+now.slice(5,7)};
  const st={id,own,self:id===S.me.user_id,...cur,cur,card:null};
  $("#main").innerHTML=`<div id="pproot" class="pp">${own?"":`<button type="button" class="chip pp-back" id="ppback">→ رجوع</button>`}<div id="pptop"></div>
  <div class="pp-month"><button type="button" class="chip" id="ppprev">الشهر اللي فات</button><b id="ppmon" aria-live="polite"></b><button type="button" class="chip" id="ppnext">الشهر اللي بعده</button></div>
  <div id="ppbody" class="muted">جاري التحميل...</div></div>`;
  st.root=$("#pproot");
  if(!own)$("#ppback").onclick=()=>{S.view==="people"?vPeople():render()};
  const move=d=>{const x=new Date(Date.UTC(st.y,st.m-1+d,1));st.y=x.getUTCFullYear();st.m=x.getUTCMonth()+1;ppLoad(st)};
  $("#ppprev").onclick=()=>move(-1);
  $("#ppnext").onclick=()=>move(1);
  window.scrollTo(0,0);
  return ppLoad(st);
}
async function ppLoad(st){
  if(!st.root.isConnected)return;
  const seq=++ppSeq,alive=()=>seq===ppSeq&&st.root.isConnected;
  $("#ppmon").textContent=ppDay(`${st.y}-${String(st.m).padStart(2,"0")}-01`,{month:"long",year:"numeric"});
  $("#ppnext").disabled=st.y===st.cur.y&&st.m===st.cur.m;
  $("#ppbody").setAttribute("aria-busy","true");
  try{
    const c=await ppRpc("app_person_card",{p_user:st.id,p_year:st.y,p_month:st.m});
    await ppSign([c.person.photo]);
    if(!alive())return;
    st.card=c;
  }catch(e){
    if(!alive())return;
    $("#ppbody").removeAttribute("aria-busy");$("#ppbody").className="";
    $("#ppbody").innerHTML=`<div class="card"><div>${esc(e.message)}</div><button type="button" class="btn" id="ppre">جرّب تاني</button></div>`;
    $("#ppre").onclick=()=>ppLoad(st);
    /* كلمة السر مكانها هنا بس، فما تستناش الكارت */
    if(st.own){$("#ppbody").insertAdjacentHTML("beforeend",`<button type="button" class="chip" id="pppass">تغيير كلمة السر</button>`);$("#pppass").onclick=changePwSheet}
    return;
  }
  ppPaint(st);
}
function ppPaint(st){
  const c=st.card,p=c.person,own=st.own;
  const manage=!own&&canEdit("people")&&(isMgr()||(!st.self&&p.role!=="manager"));
  const del=manage&&canDel("people");
  const reload=()=>ppLoad(st);
  /* صفحتي: app_me هو المرجع لتاريخ الميلاد والعنوان */
  const born=(own?S.me.birth_date:null)||p.birth_date,addr=(own?S.me.address:null)||p.address;
  $("#pptop").innerHTML=`<div class="card pp-profile">
    ${own?`<button type="button" class="pp-photo" id="ppphoto" aria-label="تغيير الصورة">${ppPhoto(p)}<span>غيّر الصورة</span></button><input type="file" id="ppfile" accept="image/*" hidden>`:ppPhoto(p)}
    <div class="pp-main"><h2>${esc(p.name)}</h2><div>${esc(p.job_name||"من غير وظيفة")} ${ppStatus(p)}</div><div class="muted">${esc(ppBranch(p))}</div>
    <div class="muted" dir="ltr">${esc(p.phone_contact||p.phone||"—")}</div>${p.email?`<div class="muted" dir="ltr">${esc(p.email)}</div>`:""}${born?`<div class="muted">تاريخ الميلاد ${ppDay(born,{day:"numeric",month:"long",year:"numeric"})} · ${num(ppAge(born))} سنة</div>`:""}${addr?`<div class="muted">${esc(addr)}</div>`:""}</div></div>
    ${own?`<div class="pp-tools"><button type="button" class="chip" id="ppcontact">تعديل بياناتي</button><button type="button" class="chip" id="pppass">تغيير كلمة السر</button></div>`:""}
    ${manage?`<div class="pp-tools"><button type="button" class="chip" id="ppedit">تعديل البيانات</button><button type="button" class="chip" data-adj="bonus">إضافة بونص</button><button type="button" class="chip" data-adj="deduct">إضافة خصم</button>${isMgr()?`<button type="button" class="chip" id="ppsetpw">كلمة سر جديدة</button>`:""}${st.self?"":`<button type="button" class="chip" id="pptoggle">${p.active===false?"تشغيل الحساب":"إيقاف الحساب"}</button>`}</div>`:""}`;

  const s=c.sales||{},today=c.today||{};
  const tiles=[["أيام الحضور",num(c.days_count||0)],["ساعات العمل",ppHours(c.hours)],["عدد المبيعات",num(s.count||0)],["قيمة المبيعات",money(s.total)],["مرتجعات",num(s.returns||0)],["بونص",money(c.bonus)],["خصومات",money(c.deduct)]];
  const act=own&&p.active!==false?(!today.in_at?["in","تسجيل حضور"]:!today.out_at?["out","تسجيل انصراف"]:null):null;
  const days=[...(c.days||[])].sort((a,b)=>b.day.localeCompare(a.day));
  const adj=c.adjust||[],wd=c.withdrawals||[];
  $("#ppbody").className="";$("#ppbody").removeAttribute("aria-busy");
  $("#ppbody").innerHTML=`<div class="cards pp-stats">${tiles.map(([t,v])=>`<div class="card stat"><span class="muted">${t}</span><b>${v}</b></div>`).join("")}</div>
  <section class="card"><h3>الحضور</h3>
    ${own?`<div class="pp-today"><span>النهارده: حضور <b>${ppTime(today.in_at)}</b></span><span>انصراف <b>${ppTime(today.out_at)}</b></span></div>${act?`<button type="button" class="btn cta pp-attend" id="ppatt" data-k="${act[0]}">${act[1]}</button><div id="ppgeo" role="status"></div>`:""}<div class="muted pp-geonote">اللوكيشن بيتسجل بس لحظة ما تدوس حضور أو انصراف، ومفيش تتبّع طول اليوم.</div>`:""}
    ${manage?`<div class="pp-tools"><button type="button" class="chip" id="ppadd">تسجيل يوم</button></div>`:""}
    ${days.map(d=>`<div class="pp-row"><span class="pp-main"><b>${ppDay(d.day)}</b><span class="muted">من ${ppTime(d.in_at)} إلى ${ppTime(d.out_at)} · ${d.out_at?ppHours(d.hours)+" ساعة":"لسه ما انصرفش"}</span>${own?"":ppWhere(p,d,"in","الحضور")+ppWhere(p,d,"out","الانصراف")}</span>${manage?`<button type="button" class="chip" data-day="${esc(d.day)}">تعديل</button>`:""}</div>`).join("")||`<div class="muted">مفيش حضور متسجل في الشهر ده</div>`}
  </section>
  <section class="card"><h3>المبيعات يوم بيوم</h3>${ppChart(st,c.daily||[])}</section>
  <section class="card"><h3>البونص والخصومات</h3>${adj.map(a=>`<div class="pp-row"><span class="pp-main"><span><span class="tag ${a.kind==="bonus"?"in":"out"}">${a.kind==="bonus"?"بونص":"خصم"}</span> <b>${money2(a.amount)}</b></span><span class="muted">${ppDay(a.day)}${a.note?" · "+esc(a.note):""}</span></span>${del?`<button type="button" class="chip" data-del="${esc(a.id)}">حذف</button>`:""}</div>`).join("")||`<div class="muted">مفيش بونص ولا خصومات في الشهر ده</div>`}</section>
  <section class="card"><h3>سحب المنتجات</h3>${wd.map(w=>`<div class="pp-row"><span class="pp-main"><b>${(w.items||[]).map(i=>esc(i.name)+" × "+num(i.qty)).join("، ")}</b><span class="muted">${ppDay(String(w.day).slice(0,10))}${w.note?" · "+esc(w.note):""}</span></span><b>${money2(w.total)}</b></div>`).join("")||`<div class="muted">مفيش مسحوبات في الشهر ده</div>`}</section>`;

  if(own){
    $("#ppphoto").onclick=()=>$("#ppfile").click();
    $("#ppfile").onchange=e=>{const f=e.target.files[0];if(f)ppUpload(st,f)};
    ppBusy($("#ppcontact"),()=>ppEditMe(p));
    $("#pppass").onclick=changePwSheet;
    if($("#ppatt"))ppBusy($("#ppatt"),()=>ppAttend($("#ppatt"),$("#ppgeo"),async()=>{st.y=st.cur.y;st.m=st.cur.m;await reload()}));
  }
  if(!manage)return;
  $("#ppedit").onclick=()=>ppForm(p,reload);
  st.root.querySelectorAll("[data-adj]").forEach(b=>b.onclick=()=>ppAdjust(p,b.dataset.adj,reload));
  if($("#ppsetpw"))$("#ppsetpw").onclick=()=>ppPassword(p);
  if($("#pptoggle"))ppBusy($("#pptoggle"),async()=>{
    const off=p.active!==false;
    if(!confirm((off?"توقف حساب ":"تشغّل حساب ")+p.name+"؟"))return;
    await ppRpc("app_person_save",{p_user:p.user_id,p_name:p.name,p_phone:p.phone,p_email:p.email||"",p_job:p.job,p_location:p.location_id,p_locs:p.locs,p_perms:p.perms_custom?p.perms:null,p_active:!off});
    toast(off?"الحساب اتوقف":"الحساب اشتغل");await reload();
  });
  $("#ppadd").onclick=()=>ppAttendForm(st,null,del,reload);
  st.root.querySelectorAll("[data-day]").forEach(b=>b.onclick=()=>ppAttendForm(st,days.find(d=>d.day===b.dataset.day),del,reload));
  st.root.querySelectorAll("[data-del]").forEach(b=>ppBusy(b,async()=>{
    if(!confirm("تمسح البند ده؟"))return;
    await ppRpc("app_adjust_del",{p_id:b.dataset.del});toast("اتمسح");await reload();
  }));
}
function ppChart(st,daily){
  const by=new Map(daily.map(d=>[Number(String(d.day).slice(8,10)),d]));
  if(!by.size)return `<div class="muted">مفيش مبيعات في الشهر ده</div>`;
  const last=new Date(Date.UTC(st.y,st.m,0)).getUTCDate(),max=Math.max(0,...daily.map(d=>Number(d.total)||0));
  const label=n=>`يوم ${num(n)}: ${num(by.get(n)?.count||0)} عملية بيع، ${money(by.get(n)?.total)}`;
  const all=Array.from({length:last},(_,i)=>i+1);
  return `<div class="muted">أعلى يوم: ${money(max)}</div>
  <ol class="pp-bars" aria-label="قيمة المبيعات لكل يوم">${all.map(n=>`<li aria-label="${label(n)}" title="${label(n)}"><i style="height:${Math.max(0,(Number(by.get(n)?.total)||0)/(max||1)*100)}%"></i></li>`).join("")}</ol>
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
function ppAttendForm(st,d,del,done){
  const hm=t=>t?cairoInput(t).slice(11,16):"";
  ppSheetOpen("الحضور",`<h2>${d?"تعديل يوم":"تسجيل يوم"}</h2><div class="muted">${esc(st.card.person.name)}</div><div class="pp-form">
  <label>اليوم<input type="date" id="ppdd" value="${d?esc(d.day):cairoDay(0)}" max="${cairoDay(0)}" ${d?"disabled":""}></label>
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

/* ---------- الوظايف والصلاحيات ---------- */
async function vJobs(){
  if(!can("jobs")){toast("مش مسموح",true);return}
  const seq=++ppSeq;
  $("#main").innerHTML=`<div id="pproot"><div class="row pp-head"><h2 class="sp">الوظايف والصلاحيات</h2>${isMgr()?`<button class="btn" id="ppnj" disabled>وظيفة جديدة</button>`:""}</div>
  <div class="muted">كل موظف بياخد صلاحيات وظيفته، إلا لو متحدد له صلاحيات مخصصة.</div><div id="ppjl" class="muted">جاري التحميل...</div></div>`;
  try{
    const jobs=await ppRpc("app_jobs");
    if(seq!==ppSeq||!$("#ppjl"))return;
    ppJobs=(jobs||[]).sort((a,b)=>(a.sort||0)-(b.sort||0));
  }catch(e){if(seq===ppSeq&&$("#ppjl"))$("#ppjl").textContent=e.message;return}
  if($("#ppnj")){$("#ppnj").disabled=false;$("#ppnj").onclick=()=>ppJobForm(null)}
  $("#ppjl").className="pp-jobs";
  $("#ppjl").innerHTML=ppJobs.map(j=>`<article class="card"><div class="row pp-head"><h3 class="sp">${esc(j.name)}</h3>${isMgr()&&j.key!=="gm"?`<button type="button" class="chip" data-j="${esc(j.key)}">تعديل</button>`:""}</div>
    <div class="muted">عدد الموظفين: ${num(j.people||0)} · ${j.all_locs||j.key==="gm"?"كل الفروع":"فرعه بس"}</div>${j.key==="gm"?`<div class="pp-full">صلاحية كاملة على كل الصفحات</div>`:ppMatrix(j.perms||{})}</article>`).join("");
  document.querySelectorAll("#ppjl [data-j]").forEach(b=>b.onclick=()=>ppJobForm(ppJobs.find(j=>j.key===b.dataset.j)));
}
function ppMatrix(perms){
  const hidden=[];
  const body=PERM_SECTIONS.map(([t,keys])=>{
    const rows=keys.filter(k=>permKeys().includes(k)).filter(k=>{const on=Number(perms[k])>0;if(!on)hidden.push(PERM_T[k]);return on});
    return rows.length?`<div class="pp-sec">${esc(t)}</div><dl class="pp-mx">${rows.map(k=>`<div><dt>${esc(PERM_T[k])}</dt><dd class="lv${Number(perms[k])}">${PERM_LV[perms[k]]||""}</dd></div>`).join("")}</dl>`:"";
  }).join("");
  if(!body)return `<div class="pp-full">مفيش صفحات ظاهرة</div>`;
  return body+(hidden.length?`<div class="muted pp-hidden">مخفي: ${esc(hidden.join("، "))}</div>`:"");
}
function ppJobForm(j){
  const key=j?j.key:"job_"+uid().slice(0,8);
  ppSheetOpen(j?"تعديل وظيفة":"وظيفة جديدة",`<h2>${j?"تعديل وظيفة":"وظيفة جديدة"}</h2>
  ${j?`<div class="muted">التغيير بيسري على كل اللي على الوظيفة دي ومالهمش صلاحيات مخصصة.</div>`:""}<div class="pp-form">
  <label>اسم الوظيفة<input type="text" id="ppjn" value="${esc(j?j.name:"")}"></label>
  <label class="pp-check"><input type="checkbox" id="ppja" ${j&&j.all_locs?"checked":""}>كل الفروع</label>
  <div id="ppjp"></div></div>${ppButtons("حفظ")}`);
  const perms=ppPermEditor($("#ppjp"),(j&&j.perms)||{});
  ppBusy($("#ppok"),async()=>{
    const name=$("#ppjn").value.trim();if(!name){toast("اكتب اسم الوظيفة",true);return}
    await ppRpc("app_job_save",{p_key:key,p_name:name,p_all_locs:$("#ppja").checked,p_perms:perms()});
    closeSheet();toast("اتحفظ");vJobs();
  });
}
