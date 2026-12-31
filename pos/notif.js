/* ---------- الإشعارات: الجرس، القايمة، وإعدادات الأنواع ---------- */
const NT_TOPIC={prints:["المطبوعات وإعادة الطباعة","box"],work:["مهام ووقت العمل","staff"],fulfillment:["التجهيز والصرف","box"],receive:["استلام","recv"],issue:["صرف","issue"],return:["مرتجع","ret"],withdrawal:["سحب","wd"],daily_sales:["مبيعات اليوم","rep"],sale:["بيع","sell"],sale_edit:["تعديل بيع","pen"],balance_edit:["تعديل رصيد","pen"],expense:["مصروف","exp"],low_stock:["نقص مخزون","box"],site_order:["طلب من الموقع","bag"],feedback:["شكوى أو اقتراح","chat"],signup:["تسجيل جديد","cust"]};
const NT_X='<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const NS={uid:null,items:[],loaded:false,known:new Set(),filter:"",visible:[],view:null,timer:null,last:0,seenT:0};
const ntTopicLabel=t=>NT_TOPIC[t]?NT_TOPIC[t][0]:t;
const ntDay=at=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo"}).format(new Date(at));
const ntDayLabel=at=>{const k=ntDay(at);if(k===cairoDay(0))return "النهارده";if(k===cairoDay(1))return "امبارح";return new Date(at).toLocaleDateString("ar-EG-u-nu-latn",{weekday:"long",day:"numeric",month:"long",timeZone:"Africa/Cairo"})};
const ntTime=at=>new Date(at).toLocaleTimeString("ar-EG-u-nu-latn",{hour:"numeric",minute:"2-digit",timeZone:"Africa/Cairo"});
const ntUnread=()=>NS.items.filter(r=>!r.read).length;
const ntAllowed=()=>!!S.me;

/* ---------- السحب: كل دقيقة والصفحة ظاهرة، وبيقف لما الحساب يتقفل ---------- */
function resetNotifs(uid){NS.uid=uid;NS.items=[];NS.loaded=false;NS.known=new Set();NS.filter="";clearTimeout(NS.seenT)}
function startNotifs(){if(NS.timer)return;NS.timer=setInterval(()=>{if(!S.me)return stopNotifs();pollNotifs()},60000)}
function stopNotifs(){clearInterval(NS.timer);NS.timer=null;resetNotifs(null);if(NS.view){closeSheet();NS.view=null}paintBell()}
async function pollNotifs(){
  if(!S.me)return stopNotifs();
  const uid=S.me.user_id;
  if(NS.uid!==uid)resetNotifs(uid);
  NS.last=Date.now();
  if(document.hidden||!ntAllowed())return paintBell();
  const {data,error}=await sb.rpc("app_notifs",{p_limit:50});
  if(error||NS.uid!==uid)return;
  const rows=data||[];
  /* أول تحميل بيتسجل من غير تنبيه، والجديد بعده بس بيطلع تنبيه */
  const fresh=NS.loaded?rows.filter(r=>!r.read&&!NS.known.has(r.id)):[];
  rows.forEach(r=>NS.known.add(r.id));
  NS.items=rows;NS.loaded=true;
  if(fresh.length)ntAlert(fresh);
  paintBell();
  if(NS.view==="list")renderNotifList();
}
function ntAlert(fresh){
  toast(fresh.length>1?`${fresh[0].title} (و${num(fresh.length-1)} تاني)`:fresh[0].title);
  if("Notification" in window&&Notification.permission==="granted")
    fresh.slice(0,3).forEach(r=>{try{new Notification(r.title,{body:String(r.body||"").slice(0,140),tag:String(r.id)})}catch(e){}});
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&NS.timer&&Date.now()-NS.last>=60000)pollNotifs()});

/* الجرس: العدّاد بيتحدّث بعد كل رسم للشاشة، ولو اتغيّر المستخدم بنجيب إشعاراته هو */
function paintBell(){
  if(S.me){if(!NS.timer)startNotifs();if(NS.uid!==S.me.user_id&&!document.hidden)pollNotifs()}
  const b=$("#bell");if(!b)return;
  const n=ntUnread();
  b.setAttribute("aria-label",n?`الإشعارات (${num(n)} جديد)`:"الإشعارات");
  let el=b.querySelector(".nbadge");
  if(!n){if(el)el.remove();return}
  if(!el){el=document.createElement("i");el.className="nbadge";el.setAttribute("aria-hidden","true");b.append(el)}
  el.textContent=n>99?"99+":num(n);
}
startNotifs();

/* ---------- قايمة الإشعارات ---------- */
function openNotifs(){
  closeSheet();NS.view="list";
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="nsh"><div class="box nt-box" role="dialog" aria-modal="true" aria-labelledby="nth">
    <div class="row nt-head"><h2 class="sp" id="nth">الإشعارات</h2><button class="nt-btn" id="nset">${ic.gear}<span>إعدادات</span></button><button class="nt-x" id="nx" aria-label="إغلاق">${NT_X}</button></div>
    <div class="row nt-tools"><button class="chip" id="nall">علّم الكل مقروء</button></div>
    <div class="chips" id="nchips" role="group" aria-label="فلتر الأنواع"></div>
    <div id="nlist" aria-live="polite"></div></div></div>`);
  const sh=$("#nsh");
  sh.onclick=e=>{if(e.target===sh)closeSheet()};
  $("#nx").onclick=closeSheet;
  $("#nset").onclick=notifSettings;
  $("#nall").onclick=markAllNotifs;
  renderNotifList();
  armNotifSeen();
  pollNotifs();
}
function renderNotifList(){
  const chips=$("#nchips"),list=$("#nlist");if(!chips||!list)return;
  const topics=[...new Set(NS.items.map(r=>r.topic).filter(Boolean))];
  if(NS.filter&&!topics.includes(NS.filter))NS.filter="";
  const f=NS.filter;
  chips.innerHTML=[["","الكل"],...topics.map(t=>[t,ntTopicLabel(t)])].map(([k,l])=>`<button class="chip ${k===f?"on":""}" data-f="${esc(k)}" aria-pressed="${k===f}">${esc(l)}</button>`).join("");
  chips.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>{NS.filter=b.dataset.f;renderNotifList();armNotifSeen()});
  $("#nall").disabled=!ntUnread();
  const rows=NS.items.filter(r=>!f||r.topic===f).slice().sort((a,b)=>new Date(b.at)-new Date(a.at));
  NS.visible=rows;
  list.innerHTML=rows.length?ntGroups(rows):`<div class="nt-empty">${ic.log}<b>${!NS.loaded?"بنجيب الإشعارات...":NS.items.length?"مفيش إشعارات من النوع ده":"مفيش إشعارات لسه"}</b></div>`;
  list.querySelectorAll("[data-wftasks]").forEach(b=>b.onclick=()=>{closeSheet();goPage("tasks")});
}
function ntGroups(rows){
  let out="",last="";
  for(const r of rows){
    const k=ntDay(r.at);
    if(k!==last){out+=`<h3 class="nt-day">${esc(ntDayLabel(r.at))}</h3>`;last=k}
    const [label,icon]=NT_TOPIC[r.topic]||["إشعار","log"];
    out+=`<article class="nt-item ${r.read?"":"unread"}"><i class="nt-ic">${ic[icon]||ic.log}</i><div class="nt-b"><div class="nt-top"><b class="nt-title">${esc(r.title)}</b>${r.read?"":'<span class="nt-new">جديد</span>'}</div>${r.body?`<div class="nt-body">${esc(r.body)}</div>`:""}<div class="nt-meta muted">${esc(label)} · ${esc(ntTime(r.at))}${r.location_id?` · ${esc(locTiny(r.location_id))}`:""}</div>${r.topic==="prints"?'<button class="chip" data-ntprints>المطبوعات</button>':r.topic==="work"?'<button class="chip" data-ntwork>مهام العمل</button>':r.topic==="fulfillment"?'<button class="chip" data-wftasks>مهام التجهيز والصرف</button>':""}</div></article>`;
  }
  return out;
}
/* الإشعارات اللي اتعرضت بتتعلّم مقروء بعد ثانيتين من الفتح أو من تغيير الفلتر */
function armNotifSeen(){clearTimeout(NS.seenT);NS.seenT=setTimeout(markShownSeen,2000)}
async function markShownSeen(){
  if(NS.view!=="list"||!$("#nsh"))return;
  const ids=NS.visible.filter(r=>!r.read).map(r=>r.id);
  if(!ids.length)return;
  const uid=NS.uid;
  const {error}=await sb.rpc("app_notif_seen",{p_ids:ids});
  if(error)return toast(error.message,true);
  if(NS.uid!==uid)return;
  NS.items.forEach(r=>{if(ids.includes(r.id))r.read=true});
  paintBell();renderNotifList();
}
async function markAllNotifs(){
  const {error}=await sb.rpc("app_notif_seen",{p_ids:null});
  if(error)return toast(error.message,true);
  NS.items.forEach(r=>{r.read=true});
  paintBell();renderNotifList();toast("كله بقى مقروء");
}

/* ---------- أنواع الإشعارات ---------- */
async function notifSettings(){
  closeSheet();NS.view="prefs";
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="nsh"><div class="box nt-box" role="dialog" aria-modal="true" aria-labelledby="nth">
    <div class="row nt-head"><button class="nt-btn" id="nback">رجوع</button><h2 class="sp" id="nth">أنواع الإشعارات</h2><button class="nt-x" id="nx" aria-label="إغلاق">${NT_X}</button></div>
    <p class="muted">اختار الإشعارات اللي عايز تيجيلك.</p>
    <div id="nprefs" aria-live="polite"><div class="muted">بنجيب الإعدادات...</div></div>
    <section class="card nt-browser" id="nbrow" aria-label="تنبيهات المتصفح"></section></div></div>`);
  const sh=$("#nsh");
  sh.onclick=e=>{if(e.target===sh)closeSheet()};
  $("#nx").onclick=closeSheet;
  $("#nback").onclick=openNotifs;
  paintBrowserNotif();
  const {data,error}=await sb.rpc("app_notif_prefs",{});
  const box=$("#nprefs");if(!box)return;
  if(error){box.innerHTML=`<div class="nt-err">مقدرناش نجيب الإعدادات دلوقتي. جرّب تاني.</div>`;return}
  box.innerHTML=(data||[]).map(p=>`<div class="nt-pref"><div class="nt-pt"><b id="npt-${esc(p.topic)}">${esc(p.title)}</b>${p.hint?`<span class="muted">${esc(lat(p.hint))}</span>`:""}</div><button type="button" role="switch" class="nt-sw ${p.on?"on":""}" aria-checked="${!!p.on}" aria-labelledby="npt-${esc(p.topic)}" data-topic="${esc(p.topic)}"><span></span></button></div>`).join("")||`<div class="muted">مفيش أنواع إشعارات تتضبط.</div>`;
  box.querySelectorAll("[role=switch]").forEach(b=>b.onclick=()=>toggleNotifPref(b));
}
function setNtSwitch(b,on){b.setAttribute("aria-checked",String(on));b.classList.toggle("on",on)}
async function toggleNotifPref(b){
  if(b.dataset.busy)return;
  const was=b.getAttribute("aria-checked")==="true",next=!was;
  setNtSwitch(b,next);b.dataset.busy="1";
  const {error}=await sb.rpc("app_notif_pref_set",{p_topic:b.dataset.topic,p_on:next});
  delete b.dataset.busy;
  if(error){setNtSwitch(b,was);toast(error.message,true)}
}
function paintBrowserNotif(){
  const el=$("#nbrow");if(!el)return;
  if(!("Notification" in window)){el.innerHTML=`<b>تنبيهات المتصفح</b><span class="muted">المتصفح ده مش بيدعم التنبيهات.</span>`;return}
  const p=Notification.permission;
  el.innerHTML=`<b>تنبيهات المتصفح</b><span class="muted">التنبيهات بتظهر وانت فاتح الصفحة بس. لو قفلتها مش هتوصلك تنبيهات.</span>`+
    (p==="granted"?`<span class="tag in">التنبيهات مفعّلة</span>`:p==="denied"?`<span class="muted">اتقفلت من إعدادات المتصفح. تقدر تفتحها من هناك.</span>`:`<button class="btn ghost" id="nperm">فعّل تنبيهات المتصفح</button>`);
  const btn=$("#nperm");
  if(btn)btn.onclick=async()=>{let r="default";try{r=await Notification.requestPermission()}catch(e){}paintBrowserNotif();if(r==="granted")toast("التنبيهات اتفعّلت")};
}

document.addEventListener("click",e=>{if(e.target.closest("[data-ntprints]")){closeSheet();goPage("prints")}if(e.target.closest("[data-ntwork]")){closeSheet();goPage("work")}});
