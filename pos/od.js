/* ---------- أوبن داي (للمدير). كل الأسماء بتبدأ بـ od ---------- */
const OD_STATE={active:["شغال","in"],scheduled:["جاي",""],ended:["خلص","out"],closed:["اتقفل",""]};
let odList=[],odSeq=0,odDraft=null,odNames=null;
const odOk=()=>isMgr()||permLv("set")>=2;
const odDay=d=>new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG-u-nu-latn",{day:"numeric",month:"long",timeZone:"UTC"});
const odRange=o=>!o.from?"من غير مدة":!o.to||o.to===o.from?odDay(o.from):`من ${odDay(o.from)} لـ ${odDay(o.to)}`;
const odTag=o=>{const s=OD_STATE[o.state]||[o.state,""];return `<span class="tag ${s[1]}">${esc(s[0])}</span>`};
const odSum=(l,k)=>(l||[]).reduce((a,x)=>a+(Number(x[k])||0),0);
const odWait=lkLoad(2);
function odErr(host,msg,retry){
  host.innerHTML=`<div class="card"><div>${esc(msg)}</div><button type="button" class="btn" data-re>جرّب تاني</button></div>`;
  host.querySelector("[data-re]").onclick=retry;
}
const odBackBtn=`<button type="button" class="chip od-back" data-back>→ رجوع</button>`;
const odWire=()=>document.querySelectorAll("#odroot [data-back]").forEach(b=>b.onclick=navBack);
async function odFetch(){
  const {data,error}=await sb.rpc("app_od_list");
  if(error)throw error;
  return odList=(data||[]).map(o=>o.source_name?{...o,source_name:lat(o.source_name)}:o);
}
/* بعد أي حركة: الأماكن (مكان جديد) والأرصدة */
async function odRefresh(){
  const l=await sb.from("locations").select("*").order("sort");
  if(l.data)S.locs=l.data;
  /* كنا واقفين على أوبن داي اتقفل: نرجع لفرع مفتوح */
  const ls=openLocs();
  if(ls.length&&!ls.some(x=>x.id===S.loc)){S.loc=(ls.find(x=>x.id==="main")||ls[0]).id;S.cart.clear();S.gifts.clear();S.saleReq=null}
  await refreshStock().catch(()=>{});
}
function odPage(html){
  $("#main").innerHTML=`<div id="odroot">${html}</div>`;
  odWire();return $("#odroot");
}

/* ---------- القايمة ---------- */
async function vOd(){
  if(!odOk()){$("#main").innerHTML=lkEmpty("shield","مفيش صلاحية للصفحة دي");return}
  const root=odPage(`<div class="row pghead lk-head"><h2 class="sp">أوبن داي</h2><button type="button" class="btn cta" id="odadd" hidden>+ أوبن داي</button></div><div id="odl">${odWait}</div>`);
  const host=$("#odl"),seq=++odSeq;
  try{await odFetch()}
  catch(e){
    if(seq!==odSeq||!root.isConnected)return;
    if(noFn(e)){host.innerHTML=`<div class="card">صفحة الأوبن داي لسه محتاجة تحديث القاعدة. لحد ما يتعمل، ابعت البضاعة من <b>المخزون ← صرف ← + أوبن داي</b>.</div>`;return}
    return odErr(host,e.message,vOd);
  }
  if(seq!==odSeq||!root.isConnected)return;
  $("#odadd").hidden=false;$("#odadd").onclick=()=>{odDraft=null;odNew("new")};
  const order=["active","scheduled","ended","closed"];
  host.innerHTML=[...odList].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||String(b.from||"").localeCompare(String(a.from||""))).map(o=>`<button type="button" class="od-card" data-od="${esc(o.id)}">
    <span class="row"><b class="sp">${esc(o.name)}</b>${odTag(o)}</span>
    <span class="muted">${esc(odRange(o))}${o.source_name?" · من "+esc(o.source_name):""}</span>
    <span class="muted">${num((o.users||[]).length)} موظف · الباقي ${num(odSum(o.items,"left"))} من ${num(odSum(o.items,"sent"))}</span>
    <span class="row"><span class="sp">${num(Number(o.sales_count)||0)} فاتورة</span><b>${money2(o.sales_total)}</b></span></button>`).join("")
    ||lkEmpty("bag","مفيش أوبن داي لسه","دوس «+ أوبن داي» وابدأ أول واحد.");
  host.querySelectorAll("[data-od]").forEach(b=>b.onclick=()=>odOpen(b.dataset.od));
}

/* ---------- اختيار المنتجات من فرع (للإضافة وللسحب الزيادة) ---------- */
function odPicker(host,d,onChange){
  const have=id=>getQty(d.source,id);
  let only=false;
  /* الكمية واللون بيترسموا على الصف نفسه، من غير ما يتبني من جديد والخانة مفتوحة */
  const paint=()=>{bulkPaint();host.querySelectorAll(".od-step").forEach(s=>{const id=s.dataset.p,q=d.items.get(id)||0,row=s.closest(".prow"),i=s.querySelector("input");
    if(i.value!==String(q||""))i.value=q||"";
    row.classList.toggle("od-short",q>have(id));row.classList.toggle("od-on",q>0&&q<=have(id))})};
  const set=(id,n)=>{
    n=Math.max(0,Math.floor(Number(n)||0));
    const max=Math.max(0,have(id));
    if(n>max){n=max;toast(max?"المتاح "+num(max)+" بس":"الصنف ده خلص في الفرع",true)}
    n?d.items.set(id,n):d.items.delete(id);d.req=null;
    if(only&&!n)pl.redraw();else paint();
    onChange();
  };
  const st={q:"",cat:""};
  /* الفئة كلها مرة واحدة: كمية لكل صنف، أو كل المتاح لو الخانة فاضية */
  const inCat=()=>S.prods.filter(p=>!isBundle(p.id)&&have(p.id)>0&&(!st.cat||p.category===st.cat));
  const allIn=l=>l.length>0&&l.every(p=>d.items.has(p.id));
  const bulkPaint=()=>{const b=host.querySelector("[data-all]");if(!b)return;const l=inCat(),off=allIn(l);
    b.textContent=(off?"شيل كل ":"إضافة كل ")+(st.cat||"المنتجات")+` (${num(l.length)})`;b.disabled=!l.length;b.classList.toggle("ghost",off)};
  const bulk=()=>{
    const l=inCat(),i=host.querySelector("[data-each]"),each=Math.floor(Number(i.value)||0);
    if(allIn(l)){l.forEach(p=>d.items.delete(p.id));toast("اتشال "+num(l.length)+" صنف")}
    else{
      if(i.value!==""&&each<1){toast("اكتب كمية من 1 أو أكتر، أو سيبها فاضية لكل المتاح",true);i.focus();return}
      let less=0;
      for(const p of l){if(d.items.has(p.id))continue;const h=have(p.id),n=each?Math.min(each,h):h;if(each>h)less++;d.items.set(p.id,n)}
      toast("اتضافت "+(st.cat||"كل المنتجات")+(less?`. ${num(less)} صنف أقل من ${num(each)}، فاتاخد المتاح`:""));
    }
    d.req=null;pl.redraw();onChange();
  };
  const pl=prodList(host,{st,loc:d.source,showQty:true,stickyTop:false,
    pool:()=>S.prods.filter(p=>!isBundle(p.id)&&(have(p.id)>0||d.items.has(p.id))),
    filter:p=>!only||d.items.has(p.id),
    right:p=>`<div class="step od-step" data-p="${esc(p.id)}"><button type="button" data-om aria-label="نقص ${esc(p.name)}">−</button><input type="number" inputmode="numeric" min="0" placeholder="0" aria-label="كمية ${esc(p.name)}"><button type="button" data-op aria-label="زود ${esc(p.name)}">+</button></div>`,
    onDraw:paint,
    extra:(el,redraw)=>{el.innerHTML=`<div class="od-bulk"><label>كمية كل صنف<input type="number" data-each inputmode="numeric" min="1" placeholder="كل المتاح"></label><button type="button" class="btn" data-all></button></div><button type="button" class="chip od-only" aria-pressed="false">المختار بس</button>`;
      el.querySelector("[data-all]").onclick=bulk;
      const b=el.querySelector(".od-only");b.onclick=()=>{only=!only;b.classList.toggle("on",only);b.setAttribute("aria-pressed",only);redraw()}}});
  host.addEventListener("click",e=>{const b=e.target.closest("[data-om],[data-op]");if(!b)return;
    const id=b.parentElement.dataset.p;set(id,(d.items.get(id)||0)+(b.hasAttribute("data-op")?1:-1))});
  host.addEventListener("input",e=>{const s=e.target.closest(".od-step");if(s&&e.target.value!=="")set(s.dataset.p,e.target.value)});
  host.addEventListener("change",e=>{const s=e.target.closest(".od-step");if(s)set(s.dataset.p,e.target.value)});
  paint();
  return pl;
}
const odShort=d=>[...d.items].filter(([id,q])=>q>getQty(d.source,id)).map(([id])=>S.byId.get(id)?.name||"صنف");
const odItems=d=>[...d.items].map(([product_id,qty])=>({product_id,qty}));
const odPieces=d=>{let n=0;for(const q of d.items.values())n+=q;return n};
const odItemList=d=>[...d.items].map(([id,q])=>{const p=S.byId.get(id)||{name:"صنف"};return `<div class="od-line"><span>${esc(p.name)} <span class="muted">${esc(p.size_label||"")}</span></span><b>× ${num(q)}</b></div>`}).join("");
/* شيت تأكيد: الغلط بيظهر جوه الشيت، وإعادة المحاولة بنفس p_request */
function odSheet(title,body,okText,run){
  closeSheet();
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box"><h2>${title}</h2>${body}<div class="od-err" id="oderr" role="alert"></div>
    <div class="row od-acts"><button type="button" class="btn ghost" id="cc">رجوع</button><button type="button" class="btn cta sp" id="ok">${okText}</button></div></div></div>`);
  const sh=$("#sh"),ok=$("#ok");
  sh.onclick=e=>{if(e.target===sh)closeSheet()};
  $("#cc").onclick=closeSheet;
  ok.onclick=async()=>{
    ok.disabled=true;$("#oderr").textContent="";
    let error;try{error=await run()}catch(e){error=e}
    if(error){if(sh.isConnected){$("#oderr").textContent=error.message;ok.disabled=false}else toast(error.message,true)}
  };
}

/* ---------- إضافة أوبن داي ---------- */
async function odNew(v){
  if(!odOk())return;
  navPush("odNew",v||"new");
  const today=cairoDay(0),srcs=S.locs.filter(l=>!l.id.startsWith("od-"));
  const d=odDraft??={name:"",from:today,to:today,source:(srcs.find(l=>l.id==="main")||srcs[0]||{}).id||"",items:new Map(),users:new Set(),req:null};
  const root=odPage(`${odBackBtn}<div class="row pghead lk-head"><h2 class="sp">إضافة أوبن داي</h2></div>
    <div class="card od-form"><label>الاسم<input type="text" id="odname" maxlength="60" placeholder="مثلا: أوبن داي النادي" value="${esc(d.name)}"></label>
      <div class="od-two"><label>من يوم<input type="date" id="odfrom" value="${d.from}" min="${today}"></label><label>لحد يوم<input type="date" id="odto" value="${d.to}" min="${d.from}"></label></div>
      <label>البضاعة هتتسحب من<select id="odsrc">${srcs.map(l=>`<option value="${esc(l.id)}" ${l.id===d.source?"selected":""}>${esc(locShort(l.id))}</option>`).join("")}</select></label></div>
    <h3>الموظفين</h3><div id="odusers">${odWait}</div>
    <h3>المنتجات</h3><div class="muted">اختار الفئة وضيفها كلها مرة واحدة، أو ضيف صنف صنف.</div><div id="odpl">${odWait}</div>
    <div class="mvbar"><button type="button" class="btn cta" id="odgo"></button></div>`);
  const paint=()=>{const b=$("#odgo");if(b)b.textContent=d.items.size?`راجع واحفظ · ${num(d.items.size)} صنف، ${num(odPieces(d))} قطعة`:"راجع واحفظ"};
  const dirty=()=>{d.req=null};
  $("#odname").oninput=e=>{d.name=e.target.value;dirty()};
  $("#odfrom").onchange=e=>{d.from=e.target.value||today;if(d.to<d.from)d.to=$("#odto").value=d.from;$("#odto").min=d.from;dirty()};
  $("#odto").onchange=e=>{d.to=e.target.value||d.from;dirty()};
  $("#odsrc").onchange=e=>{d.source=e.target.value;dirty();if(d.items.size){d.items.clear();toast("المنتجات اتفضت عشان الفرع اتغيّر")}paint();odProducts(d,paint)};
  $("#odgo").onclick=()=>odReview(d);
  paint();
  odUsers($("#odusers"),d.users,dirty);
  try{await refreshStock()}catch(e){if(root.isConnected)odErr($("#odpl"),e.message,()=>odNew("new"));return}
  if(root.isConnected)odProducts(d,paint);
}
function odProducts(d,paint){
  /* عنصر جديد كل مرة، عشان الأحداث ما تتكررش */
  const old=$("#odpl");if(!old)return;
  const host=old.cloneNode(false);old.replaceWith(host);
  odPicker(host,d,paint);
}
async function odUsers(host,set,onChange){
  try{odNames=await ppRpc("app_people_names")||[]}
  catch(e){if(host.isConnected)odErr(host,e.message,()=>{host.innerHTML=odWait;odUsers(host,set,onChange)});return}
  if(!host.isConnected)return;
  host.innerHTML=odNames.length?`<div class="od-users" role="group" aria-label="الموظفين">${odNames.map(n=>`<button type="button" class="chip ${set.has(n.user_id)?"on":""}" aria-pressed="${set.has(n.user_id)}" data-u="${esc(n.user_id)}">${esc(n.name)}</button>`).join("")}</div>`
    :`<div class="muted">مفيش موظفين</div>`;
  host.querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>{const id=b.dataset.u;set.has(id)?set.delete(id):set.add(id);
    b.classList.toggle("on",set.has(id));b.setAttribute("aria-pressed",set.has(id));onChange()});
}
const odUserNames=set=>[...set].map(id=>(odNames||[]).find(n=>n.user_id===id)?.name||"موظف").join("، ");
function odCheck(name,from,to,users){
  if(!name.trim())return "اكتب اسم الأوبن داي";
  if(!from||!to||to<from)return "راجع التواريخ";
  if(!users.size)return "اختار موظف واحد على الأقل";
}
function odReview(d){
  const bad=odCheck(d.name,d.from,d.to,d.users)||(d.to<cairoDay(0)&&"المدة دي خلصت")||(!d.items.size&&"اختار المنتجات اللي هتروح")||(odShort(d).length&&"المخزون مش كفاية من: "+odShort(d).join("، "));
  if(bad){toast(bad,true);return}
  odSheet("راجع قبل الحفظ",`<div class="od-line"><span>الاسم</span><b>${esc(d.name.trim())}</b></div>
    <div class="od-line"><span>المدة</span><b>${esc(odRange(d))}</b></div>
    <div class="od-line"><span>من فرع</span><b>${esc(locShort(d.source))}</b></div>
    <div class="od-line"><span>الموظفين</span><b>${esc(odUserNames(d.users))}</b></div>
    <h3>${num(d.items.size)} صنف · ${num(odPieces(d))} قطعة</h3>${odItemList(d)}`,"حفظ ونقل البضاعة",async()=>{
    d.req??=uid();
    const {error}=await sb.rpc("app_od_create",{p_name:d.name.trim(),p_from:d.from,p_to:d.to,p_source:d.source,p_items:odItems(d),p_users:[...d.users],p_request:d.req});
    if(error){await refreshStock().catch(()=>{});return error}
    odDraft=null;await odRefresh();closeSheet();toast("اتعمل الأوبن داي والبضاعة اتنقلت");
    if($("#odroot"))navBack();
  });
}

/* ---------- جوه الأوبن داي ---------- */
/* بيرجّع الأوبن داي من القايمة، أو null بعد ما يعرض السبب */
async function odLoad(host,id,retry){
  try{await odFetch()}catch(e){if(host.isConnected)odErr(host,e.message,retry);return null}
  if(!host.isConnected)return null;
  const o=odList.find(x=>String(x.id)===String(id));
  if(!o)host.innerHTML=`<div class="card muted">الأوبن داي ده مش موجود.</div>`;
  return o||null;
}
async function odOpen(id){
  if(!odOk())return;
  navPush("odOpen",id);
  odPage(`${odBackBtn}<div id="odd">${odWait}</div>`);scrollTo(0,0);
  const host=$("#odd"),o=await odLoad(host,id,()=>odOpen(id));
  if(!o)return;
  const items=o.items||[],edit=o.can_edit&&o.state!=="closed";
  host.innerHTML=`<div class="row pghead lk-head"><h2 class="sp">${esc(o.name)}</h2>${odTag(o)}</div>
    <div class="card od-info"><div>${esc(odRange(o))}</div>${o.source_name?`<div class="muted">البضاعة من ${esc(o.source_name)}</div>`:""}
      <div class="muted">الموظفين: ${esc((o.users||[]).map(u=>u.name).join("، ")||"—")}</div></div>
    <div class="od-kpi"><div><span>المبيعات</span><b>${money2(o.sales_total)}</b></div><div><span>الفواتير</span><b>${num(Number(o.sales_count)||0)}</b></div>
      <div><span>المبعوت</span><b>${num(odSum(items,"sent"))}</b></div><div><span>الباقي</span><b>${num(odSum(items,"left"))}</b></div></div>
    ${edit?`<div class="od-btns">${o.source?`<button type="button" class="btn" id="odmore">سحب زيادة</button>`:""}<button type="button" class="btn ghost" id="odedit">تعديل</button>${o.source?`<button type="button" class="btn ghost od-danger" id="odclose">إقفال وإرجاع الباقي</button>`:""}</div>`:""}
    ${pageOk("locs")&&myLocs().some(l=>l.id===o.location_id)?`<button type="button" class="chip od-back" id="odrep">الأيام والأكثر مبيعًا والصافي</button>`:""}
    <h3>البضاعة</h3>${items.map(x=>{const p=S.byId.get(x.product_id)||{code:""},pic=picOf(p);return `<div class="od-item"><span class="od-pic">${pic?`<img src="${thumb(pic)}" alt="" loading="lazy">`:ic.box}</span>
      <span class="od-nm"><b>${esc(x.name)}</b><span class="muted">${esc(x.size_label||"")}</span></span><span class="od-num"><span>مبعوت</span><b>${num(Number(x.sent)||0)}</b></span><span class="od-num"><span>باقي</span><b>${num(Number(x.left)||0)}</b></span></div>`}).join("")||`<div class="card muted">مفيش بضاعة</div>`}`;
  if($("#odrep"))$("#odrep").onclick=()=>locOpen(o.location_id);
  if($("#odmore"))$("#odmore").onclick=()=>odMore(o.id);
  if($("#odedit"))$("#odedit").onclick=()=>odEdit(o.id);
  if($("#odclose")){
    let req=null;
    $("#odclose").onclick=()=>odSheet("إقفال الأوبن داي",`<p><b>${esc(o.name)}</b> هيتقفل، والباقي (${num(odSum(items,"left"))} قطعة) هيرجع لـ ${esc(o.source_name||"فرع المصدر")}. بعد الإقفال مفيش بيع منه.</p>`,"أيوه، اقفل ورجّع الباقي",async()=>{
      req??=uid();
      const {error}=await sb.rpc("app_od_close",{p_id:o.id,p_request:req});
      if(error)return error;
      await odRefresh();closeSheet();toast("اتقفل والباقي رجع");
      if($("#odroot"))odOpen(o.id);
    });
  }
}
async function odMore(id){
  if(!odOk())return;
  navPush("odMore",id);
  odPage(`${odBackBtn}<div id="odm">${odWait}</div>`);scrollTo(0,0);
  const host=$("#odm"),o=await odLoad(host,id,()=>odMore(id));
  if(!o)return;
  if(!o.source||o.state==="closed"){host.innerHTML=`<div class="card muted">مينفعش سحب زيادة للأوبن داي ده.</div>`;return}
  try{await refreshStock()}catch(e){if(host.isConnected)odErr(host,e.message,()=>odMore(id));return}
  if(!host.isConnected)return;
  const d={source:o.source,items:new Map(),req:null};
  host.innerHTML=`<div class="row pghead lk-head"><h2 class="sp">سحب زيادة</h2></div><div class="muted">${esc(o.name)} · من ${esc(o.source_name||locShort(o.source))}</div><div id="odpl"></div><div class="mvbar"><button type="button" class="btn cta" id="odgo">تأكيد السحب</button></div>`;
  odPicker($("#odpl"),d,()=>{$("#odgo").textContent=d.items.size?`تأكيد السحب · ${num(odPieces(d))} قطعة`:"تأكيد السحب"});
  $("#odgo").onclick=()=>{
    if(!d.items.size){toast("اختار المنتجات الأول",true);return}
    if(odShort(d).length){toast("المخزون مش كفاية من: "+odShort(d).join("، "),true);return}
    odSheet("تأكيد السحب",odItemList(d),"اسحب",async()=>{
      d.req??=uid();
      const {error}=await sb.rpc("app_od_add",{p_id:o.id,p_items:odItems(d),p_request:d.req});
      if(error){await refreshStock().catch(()=>{});return error}
      await odRefresh();closeSheet();toast("اتسحبت البضاعة");
      if($("#odroot"))navBack();
    });
  };
}
async function odEdit(id){
  if(!odOk())return;
  navPush("odEdit",id);
  odPage(`${odBackBtn}<div id="ode">${odWait}</div>`);scrollTo(0,0);
  const host=$("#ode"),o=await odLoad(host,id,()=>odEdit(id));
  if(!o)return;
  const users=new Set((o.users||[]).map(u=>u.user_id)),today=cairoDay(0),from=o.from||today,to=o.to||from;
  host.innerHTML=`<div class="row pghead lk-head"><h2 class="sp">تعديل الأوبن داي</h2></div><div class="card od-form"><label>الاسم<input type="text" id="odname" maxlength="60" value="${esc(o.name)}"></label>
    <div class="od-two"><label>من يوم<input type="date" id="odfrom" value="${from}"></label><label>لحد يوم<input type="date" id="odto" value="${to}"></label></div></div>
    <h3>الموظفين</h3><div id="odusers">${odWait}</div><div class="mvbar"><button type="button" class="btn cta" id="odsave">حفظ التعديل</button></div>`;
  odUsers($("#odusers"),users,()=>{});
  $("#odsave").onclick=async e=>{
    const b=e.target,name=$("#odname").value,f=$("#odfrom").value,t=$("#odto").value,bad=odCheck(name,f,t,users);
    if(bad){toast(bad,true);return}
    b.disabled=true;
    const {error}=await sb.rpc("app_od_update",{p_id:o.id,p_name:name.trim(),p_from:f,p_to:t,p_users:[...users]});
    if(error){toast(error.message,true);b.disabled=false;return}
    await odRefresh();toast("اتحفظ التعديل");
    if($("#odroot"))navBack();
  };
}
