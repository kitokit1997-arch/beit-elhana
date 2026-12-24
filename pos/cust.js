/* ---------- العملاء: القايمة، صفحة العميل، الإعدادات ---------- */
const custState={q:"",per:"",has:"",gov:"",sort:""};
const CUST_HAS=[["","كل العملاء"],["points","عنده نقاط"],["cash","عنده كاش باك"],["comm","له عمولة"],["nocode","من غير كود خصم"],["nophone","من غير تليفون"],["mkt","موافق على العروض"]];
const custHas=(c,k)=>!k||({points:c.points_lifetime>0,cash:c.cashback_balance>0,comm:c.commission_balance>0,nocode:!c.code,nophone:!c.phone,mkt:!!c.marketing_opt_in})[k];
const custF=()=>[{k:"has",opts:CUST_HAS},{k:"per",opts:[["","اتسجل في أي وقت"],...PERIOD.slice(1)]},{k:"gov",opts:[["","كل المحافظات"],...[...new Set((S.custs||[]).map(c=>c.governorate).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ar")).map(g=>[g,g])]},{k:"sort",opts:[["","الأحدث الأول"],["name","بالاسم"],["points","الأعلى نقاط"],["cash","الأعلى كاش باك"]]}];
/* اللينك اللي جوه كيو آر العميل: رمز عشوائي من غير كود الخصم. من بره بيفتح الموقع بس */
const custLink=token=>"https://beit-elhana-live.vercel.app/?m="+encodeURIComponent(token);
const siteQr=()=>S.settings.get("site_qr_url")||"https://beit-elhana-live.vercel.app/";
/* المستوى مش متخزن في جدول العملاء: بنعرفه لما صفحة العميل تتفتح */
const custLv=new Map();
const pctT=f=>num(Math.round((Number(f)||0)*1000)/10)+"%";
const lvName=v=>v&&v!=="—"?v:"";
function spanT(days){
  if(days%30)return num(days)+" يوم";
  const m=days/30;return m===1?"شهر":m===2?"شهرين":num(m)+(m<=10?" شهور":" شهر");
}
async function refreshCusts(){
  const {data,error}=await sb.from("customers").select("*").order("created_at",{ascending:false}).limit(800);
  if(error)throw error;S.custs=data||[];
}
function vCust(){
  $("#main").innerHTML=`<div class="row pghead"><h2 class="sp">العملاء</h2>${canEdit("cust")?`<button class="btn" id="add">عميل جديد</button>`:""}</div>
  <div class="muted" style="margin-bottom:8px">كل عميل له كود خصم وكيو آر خاص بيه. دوس على العميل تفتح صفحته.</div>
  <div class="plbar"><div class="search"><input type="search" id="q" placeholder="رقم التليفون أو الاسم أو الكود" value="${esc(custState.q)}"></div><button type="button" class="plscan" id="cscan" aria-label="امسح كيو آر العميل">${ic.scan}</button></div><div id="cf"></div><div class="muted" id="ccnt" style="margin-bottom:8px"></div>
  <div id="cl" class="muted">جاري التحميل...</div>`;
  if($("#add"))$("#add").onclick=()=>custEdit(null);
  $("#q").oninput=e=>{custState.q=e.target.value;paintCusts()};
  $("#cscan").onclick=scanToCustomer;
  const list=$("#cl"),paint=()=>{fbar($("#cf"),custState,custF(),paintCusts);paintCusts()};
  fbar($("#cf"),custState,custF(),paintCusts);
  if(S.custs&&S.custs.length)paint();
  refreshCusts().then(()=>{if($("#q"))paint()}).catch(e=>{const el=$("#cl");if(!el)return;
    if(el===list&&!(S.custs||[]).length){el.innerHTML=`<div class="err">${esc(e.message)}</div><button class="btn ghost" id="crt">جرّب تاني</button>`;$("#crt").onclick=vCust}
    else toast(e.message,true)});
}
function paintCusts(){
  const el=$("#cl");if(!el)return;
  const q=norm(custState.q||"");
  const list=(S.custs||[]).filter(c=>!q||norm((c.name||"")+" "+(c.phone||"")+" "+(c.code||"")).includes(q)).filter(c=>custHas(c,custState.has)&&(!custState.gov||c.governorate===custState.gov)&&(!custState.per||inPeriod(c.created_at,custState.per)));
  const k=custState.sort;if(k)list.sort(k==="name"?(a,b)=>String(a.name||"").localeCompare(String(b.name||""),"ar"):(a,b)=>{const f=k==="points"?"points_lifetime":"cashback_balance";return Number(b[f]||0)-Number(a[f]||0)});
  $("#ccnt").textContent=num(list.length)+" عميل";
  el.className="cu-list";
  el.innerHTML=list.map(c=>`<button type="button" class="cu-row" data-c="${esc(c.user_id)}"><span class="cu-who"><b>${esc(c.name||"—")}</b><small dir="ltr">${esc(c.phone||"—")}</small></span><span class="cu-meta">${c.code?`<b class="cu-code" dir="ltr">${esc(c.code)}</b>`:""}${custLv.get(c.user_id)?`<span class="tag">${esc(custLv.get(c.user_id))}</span>`:""}<small>${num(Math.round(c.points_lifetime||0))} نقطة</small></span></button>`).join("")||`<div class="muted">${(S.custs||[]).length?"مفيش عملاء مطابقين":"لسه مفيش عملاء"}</div>`;
  el.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>openCustomer(b.dataset.c));
}

/* ---------- صفحة العميل ---------- */
let custBack=0,custArg="";
async function openCustomer(idOrCode){
  if(!(can("cust")||permLv("sell")>=2)){toast("مش مسموح لك تفتح صفحة العميل",true);return}
  /* سجل الرجوع (لو الهيكل بيوفره) لازم يتسجل قبل ما الصفحة تتغير */
  if(typeof navPush==="function")navPush("openCustomer",idOrCode);
  custArg=idOrCode;
  if(window.closeScan)closeScan();
  closeSheet();
  if(!$("#custpg"))custBack=scrollY;
  $("#cartbar").innerHTML="";
  const title=$(".top .where b");if(title)title.textContent="صفحة العميل";
  $("#main").innerHTML=`<div id="custpg"><button type="button" class="chip cu-back" id="cback">→ رجوع</button><div id="cbody" class="muted">جاري التحميل...</div></div>`;
  scrollTo(0,0);
  $("#cback").onclick=()=>{if(typeof navBack==="function")return navBack();const y=custBack;render();scrollTo(0,y)};
  const body=$("#cbody"),v=String(idOrCode||"").trim(),byId=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  let c,error;
  try{({data:c,error}=await sb.rpc("app_customer_card",byId?{p_id:v}:{p_code:v.toUpperCase()}))}catch(e){error=e}
  if(!body.isConnected)return;
  if(error){body.innerHTML=`<div class="err">${esc(error.message)}</div><button class="btn ghost" id="crt">جرّب تاني</button>`;$("#crt").onclick=()=>openCustomer(v);return}
  if(!c||!c.found){body.innerHTML=`<div class="card">العميل ده مش موجود. اتأكد من الكود.</div>`;return}
  if(lvName(c.level))custLv.set(c.user_id,c.level);
  paintCustomer(body,c);
}
/* الحرفين اللي مكان الصورة. مفيش صورة للعميل في القاعدة */
/* «عبد الرحمن» و«أبو بكر» اسم واحد، و«ال» ما بتتحسبش حرف */
const initials=n=>String(n||"").trim().replace(/(^|\s)(عبد|أبو|ابو|أم)\s+/g,"$1$2").split(/\s+/).map(w=>w.replace(/^ال(?=..)/,"")).filter(w=>/^[\p{L}\p{N}]/u.test(w)).slice(0,2).map(w=>[...w][0].toUpperCase()).join("\u200A");
/* دايرة مشترياته: بتتملي لحد مبلغ المستوى اللي بعده */
function custRing(c,name){
  const span=spanT(Number(c.window_days)||180),spent=Number(c.spent)||0,n=c.next,top=!n&&!!lvName(c.level);
  /* طول ما لسه فاضل حاجة الدايرة ما تبانش مقفولة */
  const pct=n?Math.min(96,Math.max(0,spent/Number(n.min_total)*100||0)):top?100:0;
  const amt=spent.toLocaleString("ar-EG-u-nu-latn",{minimumFractionDigits:2,maximumFractionDigits:2});
  const next=n?`فاضل <b>${money2(n.left)}</b> ويوصل مستوى <b>${esc(n.name)}</b>`:top?`وصل لأعلى مستوى، مستوى <b>${esc(c.level)}</b>`:"لسه مفيش مستويات متسجلة";
  const label="اشترى بـ "+money2(spent)+" في آخر "+span+(n?"، وفاضل "+money2(n.left)+" ويوصل مستوى "+n.name:top?"، ووصل لأعلى مستوى":"");
  return `<div class="cu-ring${top?" full":""}" role="img" aria-label="${esc(label)}">
    <svg viewBox="0 0 200 200" aria-hidden="true"><circle class="trk" cx="100" cy="100" r="92"/>${pct>0?`<circle class="arc" cx="100" cy="100" r="92" pathLength="100" style="stroke-dashoffset:${(100-pct).toFixed(2)}"/>`:""}</svg>
    <div class="cu-in" aria-hidden="true"><span class="cu-av">${esc(initials(name))||"؟"}</span>
      <b class="cu-amt${amt.length>9?" sm":""}">${amt}</b><small>ج.م. في آخر ${span}</small></div></div>
  <div class="cu-next">${next}</div>`;
}
const CU_BILL='<svg viewBox="0 0 24 24"><path d="M5.500 3.500h13v17l-2.200-1.500-2.200 1.500-2.100-1.500-2.100 1.500-2.200-1.500-2.200 1.500z"/><path d="M9 8.500h6M9 12.500h6"/></svg>';
function paintCustomer(body,c){
  const name=String(c.name||"").trim(),link=c.qr_token?custLink(c.qr_token):"";
  const fig=(t,v)=>`<div class="cu-fig"><b>${v}</b><span>${t}</span></div>`;
  const pcts=[["خصمه",c.own_pct],["خصم غيره بكوده",c.buyer_pct],["عمولته",c.commission_pct]].filter(x=>Number(x[1])>0);
  const buys=c.purchases||[];
  body.className="";
  body.innerHTML=`<div class="cu-cols"><div>
  <div class="card cu-hero">
    <div class="cu-top"><h2 class="${!name||name.length>24?"long":""}">${esc(name||"عميل من غير اسم")}</h2>${canEdit("cust")?`<button type="button" class="chip cu-edit" id="cedit" aria-label="تعديل البيانات">${ic.pen}<span>تعديل</span></button>`:""}</div>
    <div class="cu-sub">${c.phone?`<a class="cu-phone" href="tel:${esc(c.phone)}" dir="ltr">${esc(c.phone)}</a>`:`<span class="muted">من غير رقم تليفون</span>`}<span class="tag">${lvName(c.level)?"المستوى: "+esc(c.level):"لسه من غير مستوى"}</span></div>
    ${custRing(c,name)}
  </div>
  <div class="cu-acts">
    ${link?`<button type="button" class="cu-sq" id="cqr" aria-label="الكيو آر بتاعه" title="الكيو آر">${ic.qr}</button><a class="cu-sq wa" id="cwa" target="_blank" rel="noopener" aria-label="ابعت صفحته واتساب" title="واتساب">${ic.wa}</a>`:`<span class="muted">لسه ملوش كيو آر</span>`}
  </div>
  ${canEdit("sell")?`<button type="button" class="btn cta cu-sell" id="csell">ابدأ فاتورة للعميل</button>`:""}
  </div><div>
  ${pcts.length?`<div class="cu-figs cu-pcts">${pcts.map(([t,v])=>fig(t,pctT(v))).join("")}</div>`:""}
  <div class="cu-figs">${fig("نقاط",num(Math.round(c.points||0)))}${fig("كاش باك",money2(c.cashback))}${fig("عمولة متاحة",money2(c.commission_balance))}${fig("عمولة معلقة",money2(c.commission_pending))}</div>
  <div class="card cu-buys"><b>آخر مشترياته</b>${buys.map((p,i)=>{const web=p.kind==="order",bad=p.status==="returned"||p.status==="cancelled";
    return `<button type="button" class="cu-buy" data-buy="${i}" ${p.id?"":"disabled"}><span class="cu-bic${web?" web":""}" aria-hidden="true">${web?ic.bag:CU_BILL}</span><span class="cu-bnm"><b>${web?"طلب موقع":"فاتورة كاشير"} <bdi dir="ltr">#${esc(p.no??"")}</bdi></b><small>${esc([qDate(p.at),!web&&p.place&&(S.locs.some(l=>l.id===p.place)?locShort(p.place):p.place)].filter(Boolean).join(" · "))}</small>${bad||web?`<span class="tag${bad?" out":""}">${esc(p.status==="returned"?"مرتجع":ORDST[p.status]||p.status)}</span>`:""}</span><b class="cu-bv">${money2(p.total)}</b></button>`}).join("")||`<div class="muted" style="margin-top:6px">لسه مفيش مشتريات</div>`}</div>
  </div></div>`;
  if($("#cwa")){
    const ph=phoneOf(c.phone);
    /* رسالة العميل فصحى زي الموقع */
    const msg=["*بيت الهنا* 🌿","مرحبًا"+(c.name?" "+c.name:"")+"،","ادخل بحسابك على موقعنا لتشاهد صفحتك."+(c.code?" كود الخصم الخاص بك: "+c.code:""),link].join("\n");
    $("#cwa").href="https://wa.me/"+(isPhone(ph)?"2"+ph:"")+"?text="+encodeURIComponent(msg);
  }
  if($("#cqr"))$("#cqr").onclick=()=>qrCard({title:c.name||"",code:c.code,url:link,note:"أظهر هذه البطاقة عند الشراء",file:"beit-elhana-"+(c.code||"card"),copy:!!c.code});
  body.querySelectorAll("[data-buy]").forEach(b=>b.onclick=()=>{const p=buys[b.dataset.buy];openBill(p.kind,p.id,{cust:{name,phone:c.phone||""},returned:p.status==="returned"})});
  if($("#cedit"))$("#cedit").onclick=()=>custEdit(c);
  if($("#csell"))$("#csell").onclick=()=>{
    S.cust={id:c.user_id,name:c.name||"",phone:c.phone||"",code:c.code||"",info:"عميل مسجل · "+num(Math.round(c.points||0))+" نقطة · كاش باك "+money2(c.cashback)};
    S.saleReq=null;S.view="sell";S.q=S.cat="";render();scrollTo(0,0);toast("الفاتورة هتتسجل على "+(name||"العميل"));
  };
}
/* إضافة عميل أو تعديله. c = بطاقة العميل، أو null لعميل جديد */
async function custEdit(c){
  let row=null;
  if(c){
    /* العنوان مش في البطاقة، ولو حفظنا من غيره هيتمسح */
    row=(S.custs||[]).find(x=>x.user_id===c.user_id);
    if(!row){const {data,error}=await sb.from("customers").select("*").eq("user_id",c.user_id).maybeSingle();
      if(error||!data){toast(error?error.message:"مقدرتش أجيب بيانات العميل",true);return}row=data}
  }
  if(!$("#main")||$(".sheet"))return;
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box">
  <h2>${c?"تعديل بيانات العميل":"عميل جديد"}</h2>
  <label>الاسم<input type="text" id="cn" maxlength="80" value="${esc(row?row.name||"":"")}"></label>
  <label>رقم التليفون<input type="text" id="cp" dir="ltr" inputmode="tel" value="${esc(row?row.phone||"":"")}"></label>
  <label>العنوان (اختياري)<input type="text" id="ca" value="${esc(row?row.address||"":"")}"></label>
  <div class="row" style="margin-top:14px"><button class="btn ghost sp" id="cc">إلغاء</button><button class="btn sp" id="ok">حفظ</button></div></div></div>`);
  $("#cc").onclick=closeSheet;
  $("#ok").onclick=async()=>{
    const ok=$("#ok");ok.disabled=true;
    const {data,error}=await sb.rpc("app_customer_save",{p_id:c?c.user_id:null,p_name:$("#cn").value.trim(),p_phone:$("#cp").value.trim(),p_address:$("#ca").value.trim()});
    if(error){toast(error.message,true);ok.disabled=false;return}
    const {data:code}=await sb.rpc("app_customer_code",{p_id:data});
    try{await refreshCusts()}catch(e){}
    toast("اتحفظ"+(code?" · كود الخصم "+code:""));/* نفس القيمة اللي اتفتحت بيها الصفحة، عشان ما يتعملش سجل رجوع تاني */
    openCustomer(c?custArg:data);
  };
}

/* ---------- بطاقة كيو آر (للعميل أو للموقع): صورة تتطبع أو تتبعت ---------- */
async function qrCard({title,code,url,note,file,copy}){
  const W=720,H=1000,cv=document.createElement("canvas");cv.width=W;cv.height=H;
  const x=cv.getContext("2d");
  const logo=await new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src="brand.webp"});
  try{await Promise.all([document.fonts.load("800 40px Cairo","بيت"),document.fonts.load("700 30px Cairo","بيت")])}catch(e){}
  x.fillStyle="#fff";x.fillRect(0,0,W,H);
  x.textAlign="center";x.direction="rtl";x.fillStyle="#07292A";
  if(logo){const h=170,w=logo.width*h/logo.height;x.drawImage(logo,(W-w)/2,30,w,h)}
  /* الاسم الطويل بيصغر، ولو لسه مش داخل بيتقص */
  const line=(t,y,size,weight=800)=>{
    do x.font=`${weight} ${size}px Cairo, Tahoma, sans-serif`;while(x.measureText(t).width>W-60&&(size-=2)>24);
    while(t.length>4&&x.measureText(t).width>W-60)t=t.slice(0,-2)+"…";
    x.fillText(t,W/2,y)};
  line("بيت الهنا",250,44);
  if(title)line(title,315,40);
  qrDraw(x,url,(W-480)/2,title?345:300,480);
  x.fillStyle="#07292A";x.textAlign="center";
  if(code){x.direction="ltr";line(code,895,56);x.direction="rtl"}
  else line(url.replace(/^https:\/\//,"").replace(/\/$/,""),860,26,700);
  line(note,960,30,700);
  const src=cv.toDataURL("image/png");
  const blob=await new Promise(ok=>cv.toBlob(ok,"image/png"));
  const f=new File([blob],file+".png",{type:"image/png"}),share=!!(navigator.canShare&&navigator.canShare({files:[f]}));
  closeSheet();
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box cu-cardbox"><img class="cu-card" src="${src}" alt="${esc(note)}">
  <div class="cu-btns noprint">${copy?`<button class="btn ghost cu-wide" id="ccopy">نسخ الكود <b dir="ltr">${esc(code)}</b></button>`:""}<button class="btn" id="cpr">طباعة</button>${share?`<button class="btn cta" id="csh">مشاركة</button>`:""}<a class="btn ghost" id="cdl" href="${src}" download="${esc(file)}.png">تنزيل الصورة</a><button class="btn ghost" id="cc">إغلاق</button></div></div></div>`);
  $("#cc").onclick=closeSheet;$("#cpr").onclick=()=>window.print();
  if(copy)$("#ccopy").onclick=async()=>{try{await navigator.clipboard.writeText(code);toast("الكود اتنسخ")}catch(e){toast("مقدرتش أنسخ. انسخ الكود بإيدك",true)}};
  if(share)$("#csh").onclick=()=>navigator.share({files:[f]}).catch(e=>{if(e.name!=="AbortError")toast("المشاركة ما اشتغلتش. نزّل الصورة وابعتها",true)});
}

/* ---------- الإعدادات ---------- */
function vSet(){
  const g=k=>S.settings.get(k)||"",ed=canEdit("set"),off=ed?"":"disabled";
  const p100=v=>v==null||v===""?"":Math.round(Number(v)*1000)/10;
  const win=Number(g("level_window_days")||180),months=Math.round(win/30*10)/10;
  $("#main").innerHTML=`<h2>الإعدادات</h2><div class="cu-set">
  <fieldset class="plain" ${off}><div class="card"><b>كود الخصم: النسبة العامة</b>
    <div class="cu-grid"><label>خصم اللي يستخدم كود غيره %<input type="number" id="bp" step="0.5" min="0" max="50" inputmode="decimal" value="${p100(g("code_buyer_discount")||0.01)}"></label>
    <label>عمولة صاحب الكود %<input type="number" id="cp" step="0.5" min="0" max="50" inputmode="decimal" value="${p100(g("code_owner_commission")||0.01)}"></label></div>
    <div class="muted">أي مستوى تسيب خانته فاضية تحت بياخد النسبة دي.</div>
    <button class="btn cu-full" id="sc">حفظ النسبة العامة</button></div></fieldset>
  <fieldset class="plain" ${off}><div class="card"><b>مستويات العملاء</b>
    <div class="muted">العميل بيطلع مستوى لوحده حسب اللي اشتراه في آخر <input type="number" id="win" min="1" max="60" step="1" inputmode="numeric" value="${months}" aria-label="عدد الشهور"> شهور.</div>
    <div id="lvlist"></div>
    <button class="btn cu-full" id="slv">حفظ المستويات</button></div></fieldset>
  <div class="card"><b>كيو آر الموقع</b>
    <div class="muted">بيظهر على كل فاتورة، والعميل لما يمسحه يدخل على الموقع.</div>
    <div class="qrbox" id="sqr">${qrSvg(siteQr())}</div>
    <label>رابط الموقع<input type="url" id="surl" dir="ltr" maxlength="300" value="${esc(siteQr())}" ${off}></label>
    <button class="btn cu-full" id="ssave" ${off}>حفظ الرابط</button>
    <button class="btn ghost cu-full" id="sprint">طباعة أو تنزيل الكيو آر</button></div>
  <fieldset class="plain" ${off}><div class="card"><b>أماكن الفروع</b>
    <div class="muted">وإنت واقف جوه الفرع دوس «سجّل مكاني الحالي للفرع». بعدها تقرير الحضور يبيّن الموظف كان بعيد قد إيه عن الفرع.</div>
    <div id="geo"></div></div></fieldset></div>`;

  const paintLv=()=>{
    const field=(l,k,t,v,extra="")=>`<label>${t}<input type="number" inputmode="decimal" min="0" data-${k}="${esc(l.id)}" value="${esc(v)}" ${extra}></label>`;
    $("#lvlist").innerHTML=(S.levels||[]).map(l=>`<div class="cu-lv">
      <label class="cu-wide">اسم المستوى<input type="text" data-ln="${esc(l.id)}" value="${esc(l.name)}"></label>
      ${field(l,"lm","يوصله لما يشتري بـ (ج.م)",l.min_total)}
      ${field(l,"ld","خصمه هو %",p100(l.discount_pct),'step="0.5" max="100"')}
      ${field(l,"lb","خصم اللي يستخدم كوده %",p100(l.buyer_pct),'step="0.5" max="50" placeholder="العامة"')}
      ${field(l,"lc","عمولته %",p100(l.commission_pct),'step="0.5" max="50" placeholder="العامة"')}</div>`).join("")||`<div class="muted">لسه مفيش مستويات</div>`;
  };
  const loadLv=async()=>{const {data,error}=await sb.from("customer_levels").select("*").order("sort");
    if(error){toast(error.message,true);return}S.levels=data||[];if($("#lvlist"))paintLv()};
  paintLv();
  const save=async(k,v)=>{const {error}=await sb.rpc("app_setting_set",{p_key:k,p_value:v});
    if(error){toast(error.message,true);return false}S.settings.set(k,v);return true};
  $("#sc").onclick=async()=>{
    const b=Number($("#bp").value)/100,c=Number($("#cp").value)/100;
    if(!(b>=0&&b<=0.5)||!(c>=0&&c<=0.5)){toast("النسبة لازم تكون بين 0 و50%",true);return}
    if(await save("code_buyer_discount",String(b))&&await save("code_owner_commission",String(c)))toast("اتحفظت النسب")};
  $("#slv").onclick=async()=>{
    const val=(k,id)=>document.querySelector(`#lvlist [data-${k}="${id}"]`).value.trim();
    const opt=v=>v===""?null:Number(v)/100;
    const rows=(S.levels||[]).map(l=>({id:l.id,name:val("ln",l.id),min_total:Number(val("lm",l.id)),discount_pct:Number(val("ld",l.id))/100,buyer_pct:opt(val("lb",l.id)),commission_pct:opt(val("lc",l.id))}));
    for(const r of rows){
      if(!r.name){toast("كل مستوى لازم يكون له اسم",true);return}
      if(!(r.min_total>=0)){toast("مبلغ المستوى مينفعش يكون بالسالب",true);return}
      if(!(r.discount_pct>=0&&r.discount_pct<=1)){toast("خصم العميل لازم يكون بين 0 و100%",true);return}
      if([r.buyer_pct,r.commission_pct].some(v=>v!==null&&!(v>=0&&v<=0.5))){toast("خصم الكود والعمولة لازم يكونوا بين 0 و50%",true);return}
    }
    /* مدة المستوى بتتحفظ بس لو اتغيرت، عشان تقريب الشهور ما يغيّرش الأيام */
    const m=Number($("#win").value),newWin=m!==months;
    if(newWin&&!(m>=1&&m<=60)){toast("عدد الشهور من 1 لـ 60",true);return}
    for(const {id,...r} of rows){
      const {error}=await sb.from("customer_levels").update(r).eq("id",id);
      if(error){toast(error.message,true);return}
    }
    if(newWin&&!await save("level_window_days",String(Math.round(m*30))))return;
    await loadLv();toast("اتحفظت المستويات")};

  $("#ssave").onclick=async()=>{
    const u=$("#surl").value.trim();
    if(!/^https:\/\/[^\s]+$/.test(u)||u.length>300){toast("الرابط لازم يبدأ بـ https:// ومن غير مسافات",true);return}
    if(await save("site_qr_url",u)){if($("#sqr"))$("#sqr").innerHTML=qrSvg(u);toast("اتحفظ، وهيظهر على الفواتير الجاية")}};
  $("#sprint").onclick=()=>qrCard({title:"",code:"",url:siteQr(),note:"امسح الكود وادخل على موقعنا",file:"beit-elhana-site-qr"});
  paintGeo();
}
const GEO_ERR={1:"الموبايل رافض يدّي المكان. افتح إعدادات المتصفح، اسمح للموقع ده بـ «الموقع / Location»، وجرّب تاني.",2:"مش قادر أعرف المكان. شغّل اللوكيشن (GPS) في الموبايل وجرّب تاني.",3:"اللوكيشن اتأخر. قرّب من الشباك أو الباب وجرّب تاني."};
function paintGeo(){
  const host=$("#geo");if(!host)return;
  const has=l=>l.lat!=null&&l.lng!=null;
  host.innerHTML=S.locs.map(l=>`<div class="cu-lv" data-g="${esc(l.id)}">
    <div class="row cu-wide"><b class="sp">${esc(locShort(l.id))}</b><span class="tag ${has(l)?"in":"out"}">${has(l)?"المكان متسجل":"لسه متسجلش"}</span></div>
    <label class="cu-wide">المسافة المسموحة حوالين الفرع (بالمتر)<input type="number" inputmode="numeric" min="20" max="5000" step="10" value="${esc(l.radius_m||200)}"></label>
    <button type="button" class="btn cu-wide" data-here>${ic.pin} سجّل مكاني الحالي للفرع</button>
    ${has(l)?`<button type="button" class="chip cu-wide" data-rad>حفظ المسافة بس</button>`:""}
    <div class="err cu-wide" role="status"></div></div>`).join("");
  host.querySelectorAll("[data-g]").forEach(box=>{
    const l=S.locs.find(x=>x.id===box.dataset.g),msg=box.querySelector(".err");
    const radius=()=>{const r=Math.round(Number(box.querySelector("input").value));
      if(!(r>=20&&r<=5000)){msg.textContent="المسافة من 20 لـ 5000 متر";return 0}return r};
    const put=async(lat,lng,r)=>{
      const {error}=await sb.rpc("app_loc_geo_set",{p_location:l.id,p_lat:lat,p_lng:lng,p_radius:r});
      if(error){msg.textContent=error.message;return}
      Object.assign(l,{lat,lng,radius_m:r});paintGeo();toast("اتحفظ مكان "+locShort(l.id))};
    const rad=box.querySelector("[data-rad]");
    if(rad)rad.onclick=()=>{const r=radius();msg.textContent="";if(r)put(l.lat,l.lng,r)};
    const btn=box.querySelector("[data-here]");
    btn.onclick=()=>{
      const r=radius();if(!r)return;
      if(!navigator.geolocation){msg.textContent="المتصفح ده مش بيعرف يحدد المكان. جرّب من موبايل.";return}
      msg.textContent="";btn.disabled=true;
      navigator.geolocation.getCurrentPosition(async p=>{
        btn.disabled=false;if(!box.isConnected)return;
        const {latitude,longitude,accuracy}=p.coords;
        if(confirm(`هنسجل المكان اللي إنت واقف فيه دلوقتي كمكان «${locShort(l.id)}».\nدقة المكان حوالي ${num(Math.round(accuracy))} متر.\nإنت جوه الفرع؟`))await put(latitude,longitude,r);
      },e=>{btn.disabled=false;msg.textContent=GEO_ERR[e.code]||"مقدرتش أحدد المكان. جرّب تاني."},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
    };
  });
}
