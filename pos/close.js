/* ---------- التقفيلة. كل الأسماء بتبدأ بـ cz ---------- */
/* day:null يعني النهارده · loc:null فرع الشاشة الحالي، و"" كل الفروع */
const cz={day:null,loc:null};
let czSeq=0,czData=[];
const CZ_PAY=[["cash","كاش"],["instapay","إنستاباي"],["vodafone","فودافون كاش"]];
/* القاعدة بترجّع الأعداد موجبة للداخل والخارج: -1 يعني خصم من المخزن · adjusted بإشارته وفيه طلبات الموقع */
const CZ_STOCK=[["received","استلام",1],["issued","صرف",-1],["sold","بيع",-1],["returned","مرتجع",1],["withdrawn","مسحوبات",-1],["adjusted","جرد وطلبات موقع",1]];
const czN=v=>Number(v)||0;
const czSigned=n=>(n>0?"+":n<0?"−":"")+num(Math.abs(n));
const czSales=d=>d.sales_total!=null?czN(d.sales_total):CZ_PAY.reduce((a,[k])=>a+czN(d.pay&&d.pay[k]),0);
const czEmpty=d=>!czN(d.collection_count)&&!czN(d.collected)&&!czN(d.bills)&&!czN(d.returns&&d.returns.count)&&!czN(d.expenses_total)&&!(d.stock||[]).length&&!(d.moves||[]).length;
const czName=x=>[x.name,x.size].filter(Boolean).join(" ");
const czChanges=r=>CZ_STOCK.filter(([k])=>czN(r[k])).map(([k,t,dir])=>[t,dir*czN(r[k])]);
const czKind=k=>KIND[k]?KIND[k][0]:k==="return"?"مرتجع":k;
const czTag=t=>EXP_TAG[t]||OLD_EXP_KIND[t]||t||"";
const czDate=()=>ppDay(cz.day||cairoDay(0),{weekday:"long",day:"numeric",month:"long",year:"numeric"});

/* per: النهارده وامبارح وتاريخ معين · emp وbloc فاضي = الكل (للمدير) · الصفحة القديمة بتستخدم day وloc */
Object.assign(cz,{per:"today",from:"",to:"",emp:"",bloc:"",tab:"bills"});
let czNames=null,czMine=null;
const CZ_TABS=[["bills","الفواتير","bills"],["custs","العملاء","customers"],["prods","المنتجات","products"]];
function czRange(){
  if(cz.per==="today")return [cairoDay(0),cairoDay(0)];
  if(cz.per==="yday")return [cairoDay(1),cairoDay(1)];
  const t=cairoDay(0),a=cz.from||t,b=cz.to&&cz.to>=a?cz.to:a;
  return [a,b];
}
const czLong=d=>ppDay(d,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
const czShort=d=>ppDay(d,{day:"numeric",month:"long"});
const czWhen=()=>{const [a,b]=czRange();return a===b?czLong(a):`من ${czShort(a)} لـ ${czShort(b)}`};
const czOk=()=>{if(can("rep")||canEdit("sell"))return true;toast("مش مسموح",true);return false};

async function vClose(){
  if(!czOk())return;
  const mgr=isMgr(),ls=myLocs(),today=cairoDay(0),[a,b]=czRange();
  if(cz.bloc&&!ls.some(l=>l.id===cz.bloc))cz.bloc="";
  if(!mgr)cz.emp="";
  $("#main").innerHTML=`<div id="czroot"><div class="row pghead lk-head"><h2 class="sp">التقفيلة</h2></div>
  <div class="cz-days" role="group" aria-label="اليوم">${[["today","النهارده"],["yday","امبارح"],["custom","تاريخ معين"]].map(([v,t])=>`<button type="button" class="chip ${cz.per===v?"on":""}" aria-pressed="${cz.per===v}" data-per="${v}">${t}</button>`).join("")}</div>
  ${cz.per==="custom"?`<div class="cz-range"><label>من<input type="date" id="czfrom" value="${a}" max="${today}"></label><label>إلى<input type="date" id="czto" value="${b}" min="${a}" max="${today}"></label></div>`:""}
  ${mgr||ls.length>1?`<div class="cz-bar">${mgr?`<select id="czemp" aria-label="الموظف"><option value="">كل الموظفين</option></select>`:""}${ls.length>1?`<select id="czbloc" aria-label="الفرع"><option value="">كل الفروع</option>${ls.map(l=>`<option value="${esc(l.id)}" ${l.id===cz.bloc?"selected":""}>${esc(locShort(l.id))}</option>`).join("")}</select>`:""}</div>`:""}
  <div class="muted">${esc(czWhen())}</div>
  <div class="cz-acts"><button type="button" class="chip" id="czprintbtn" disabled>طباعة</button><button type="button" class="chip" id="czcopy" disabled>نسخ</button>${navigator.share?`<button type="button" class="chip" id="czshare" disabled>مشاركة</button>`:""}</div>
  <div id="czbody" class="muted">جاري التحميل...</div></div>`;
  const root=$("#czroot");
  root.querySelectorAll("[data-per]").forEach(x=>x.onclick=()=>{cz.per=x.dataset.per;vClose()});
  if($("#czfrom")){
    $("#czfrom").onchange=e=>{cz.from=e.target.value;cz.to=b<cz.from?cz.from:b;vClose()};
    $("#czto").onchange=e=>{cz.from=a;cz.to=e.target.value;vClose()};
  }
  if($("#czbloc"))$("#czbloc").onchange=e=>{cz.bloc=e.target.value;vClose()};
  if(mgr)czEmpList();
  return czMineLoad(root);
}
async function czEmpList(){
  const el=$("#czemp");
  el.onchange=e=>{cz.emp=e.target.value;vClose()};
  try{
    czNames??=await ppRpc("app_people_names")||[];
    if(el.isConnected)el.insertAdjacentHTML("beforeend",czNames.map(n=>`<option value="${esc(n.user_id)}" ${n.user_id===cz.emp?"selected":""}>${esc(n.name)}</option>`).join(""));
  }catch(e){/* القايمة بتفضل "كل الموظفين" */}
}
function czErr(body,msg){
  body.className="";body.innerHTML=`<div class="card"><div>${esc(msg)}</div><button type="button" class="btn" id="czre">جرّب تاني</button></div>`;
  $("#czre").onclick=vClose;
}
async function czMineLoad(root){
  const seq=++czSeq,alive=()=>seq===czSeq&&root.isConnected,body=$("#czbody"),[from,to]=czRange();
  if((Date.parse(to)-Date.parse(from))/864e5>91){body.className="card";body.textContent="أقصى مدة 92 يوم. قرّب التاريخين من بعض.";return}
  let d;
  try{d=await ppRpc("app_my_close",{p_from:from,p_to:to,p_user:cz.emp||null,p_location:cz.bloc||null})}
  catch(e){
    if(!alive())return;
    /* القاعدة لسه ما اتحدثتش: الصفحة القديمة */
    if(noFn(e))return czOld();
    return czErr(body,e.message);
  }
  if(!alive())return;
  czMine=d||{};
  body.className="";body.innerHTML=czSum(czMine)+czLists(czMine,from!==to);
  subTabs(CZ_TABS.map(([k,t,f])=>[k,`${t} (${num((czMine[f]||[]).length)})`]),cz.tab,czTab,$("#cztabs"));
  czTab(cz.tab);
  body.querySelectorAll("[data-bill]").forEach(x=>x.onclick=async()=>{x.disabled=true;await receiptFromSale(x.dataset.bill);x.disabled=false});
  body.querySelectorAll("[data-cust]").forEach(x=>x.onclick=()=>goCustomer(x.dataset.cust));
  czBranchSec($("#czold"),from,to);
  czWire(()=>czPrint(),czMineText);
}
function czWire(print,text){
  document.querySelectorAll("#czroot .cz-acts button").forEach(b=>b.disabled=false);
  $("#czprintbtn").onclick=print;
  $("#czcopy").onclick=()=>czCopy(text);
  if($("#czshare"))$("#czshare").onclick=()=>czShare(text);
}
function czTab(k){
  cz.tab=k;
  document.querySelectorAll("#czbody [data-panel]").forEach(p=>p.hidden=p.dataset.panel!==k);
}
function czSum(d){
  return `<div class="card cz-cash"><span>المبيعات</span><b class="cz-big">${money2(d.total)}</b>
    ${czRow("صافي النقدي المثبت",money2(d.cash))}${czRow("صافي التحويلات المثبتة",money2(d.other))}${czRow("المصروفات",money2(d.expenses))}${czRow("المفروض في الدرج",money2(d.cash_due),"cz-due")}
    <div class="muted">${num(czN(d.count))} فاتورة${czN(d.discount)?" · خصومات "+money2(d.discount):""}</div></div>`;
}
function czLists(d,range){
  const bills=d.bills||[],custs=d.customers||[],prods=d.products||[],gifts=d.gifts||[];
  const who=isMgr()&&!cz.emp,where=!cz.bloc&&myLocs().length>1,open=can("cust")||permLv("sell")>=2;
  const at=t=>range?qDate(t):ppTime(t);
  const none=t=>`<div class="card muted cz-none">${t}</div>`;
  return `<div id="cztabs"></div>
  <div class="cz-list" data-panel="bills">${bills.map(x=>`<button type="button" class="cz-item" data-bill="${esc(x.id)}"><span class="cz-main"><b>${esc(at(x.created_at))}${x.cust_name?" · "+esc(x.cust_name):""}</b>
    <span class="muted">${[num(czN(x.items_count))+" قطعة",czN(x.gifts_count)?num(czN(x.gifts_count))+" هدية":"",PAY[x.pay_method]||x.pay_method,where&&lat(x.location_name),who&&x.employee].filter(Boolean).map(esc).join(" · ")}</span></span><b class="cz-v">${money2(x.total)}</b></button>`).join("")||none("مفيش فواتير في المدة دي")}</div>
  <div class="cz-list" data-panel="custs" hidden>${custs.map(x=>{const inner=`<span class="cz-main"><b>${esc(x.name||"عميل")}</b><span class="muted">${x.phone?`<bdi dir="ltr">${esc(x.phone)}</bdi> · `:""}${num(czN(x.bills))} فاتورة</span></span><b class="cz-v">${money2(x.total)}</b>`;
    return open&&x.customer_id?`<button type="button" class="cz-item" data-cust="${esc(x.customer_id)}">${inner}</button>`:`<div class="cz-item">${inner}</div>`}).join("")||none("مفيش عملاء متسجلين على فواتير المدة دي")}</div>
  <div class="cz-list" data-panel="prods" hidden>${prods.map(x=>czItem(x,`<span class="cz-qty"><b>× ${num(czN(x.qty))}</b><span>${money2(x.total)}</span></span>`)).join("")||none("مفيش منتجات اتباعت في المدة دي")}
    ${gifts.length?`<h3 class="cz-h">الهدايا</h3>${gifts.map(x=>czItem(x,`<span class="cz-qty"><b>× ${num(czN(x.qty))}</b><span class="tag">هدية</span></span>`)).join("")}`:""}</div>
  <div id="czold"></div>`;
}
function czItem(x,right){
  const p=S.byId.get(x.product_id)||{code:"",image:x.image},pic=picOf(p)||x.image;
  return `<div class="cz-item"><span class="cz-pic">${pic?`<img src="${thumb(pic)}" alt="" loading="lazy" decoding="async">`:ic.box}</span><span class="cz-main"><b>${esc(x.name)}</b><span class="muted">${esc(x.size_label||p.size_label||"")}</span></span>${right}</div>`;
}
/* تقفيلة الفرع كله بحركات المخزون والكاش: مطوية وبتتحمّل لما تتفتح. يوم واحد بس */
function czBranchSec(host,from,to){
  if(from!==to)return;
  const rep=can("rep");
  if(!rep&&from<cairoDay(1))return;
  const loc=rep?cz.bloc||(myLocs().length>1?null:S.loc):cz.bloc||S.loc;
  host.innerHTML=`<details class="card cz-sec cz-branchsec"><summary><b>الفرع كله: المخزون والكاش</b><span>${esc(loc?locShort(loc):"كل الفروع")}</span></summary><div class="cz-oldbody muted">جاري التحميل...</div></details>`;
  const d=host.firstElementChild,el=d.querySelector(".cz-oldbody");
  let loaded=false;
  d.ontoggle=async()=>{
    if(!d.open||loaded)return;loaded=true;
    try{
      const list=[].concat(await ppRpc("app_day_close",{p_location:loc,p_date:from})||[]);
      el.className="cz-oldbody";el.innerHTML=!loc?czAll(list):list.length?czBranch(list[0]):`<div class="muted">مفيش بيانات</div>`;
    }catch(e){loaded=false;el.textContent=e.message+" (اقفل وافتح تاني)"}
  };
}
function czMineText(){
  const d=czMine||{},who=cz.emp&&(czNames||[]).find(n=>n.user_id===cz.emp);
  const part=(t,l)=>l.length?["",t,...l.map(x=>"• "+x)]:[];
  return [`بيت الهنا · التقفيلة`,czWhen(),[who&&who.name,cz.bloc&&locShort(cz.bloc)].filter(Boolean).join(" · "),
    `المبيعات: ${money2(d.total)} (${num(czN(d.count))} فاتورة)`,`صافي النقدي المثبت: ${money2(d.cash)}`,`صافي التحويلات المثبتة: ${money2(d.other)}`,`الخصومات: ${money2(d.discount)}`,`المصروفات: ${money2(d.expenses)}`,`المفروض في الدرج: ${money2(d.cash_due)}`,
    ...part("المنتجات المباعة:",(d.products||[]).map(x=>`${[x.name,x.size_label].filter(Boolean).join(" ")} × ${num(czN(x.qty))} = ${money2(x.total)}`)),
    ...part("الهدايا:",(d.gifts||[]).map(x=>`${x.name} × ${num(czN(x.qty))}`))].filter((x,i)=>x!==""||i>2).join("\n");
}

/* ---------- الصفحة القديمة (قبل تحديث القاعدة) ---------- */
function czOld(){
  const full=can("rep");
  if(!czOk())return;
  const ls=myLocs(),today=cairoDay(0),yday=cairoDay(1),all=full&&ls.length>1;
  /* من غير صلاحية التقارير: النهارده وامبارح بس */
  if(cz.day&&(cz.day>=today||(!full&&cz.day!==yday)))cz.day=null;
  if(cz.loc===null||(cz.loc===""?!all:!ls.some(l=>l.id===cz.loc)))cz.loc=S.loc;
  const opts=[...(all?[["","كل الفروع"]]:[]),...ls.map(l=>[l.id,locShort(l.id)])];
  $("#main").innerHTML=`<div id="czroot"><div class="row pghead lk-head"><h2 class="sp">تقفيلة اليوم</h2></div>
  <div class="cz-bar">${ls.length>1?`<select id="czloc" aria-label="الفرع">${opts.map(([v,t])=>`<option value="${esc(v)}" ${v===cz.loc?"selected":""}>${esc(t)}</option>`).join("")}</select>`:`<b class="cz-loc">${esc(locShort(cz.loc))}</b>`}
  ${full?`<input type="date" id="czday" aria-label="اليوم" value="${cz.day||today}" max="${today}">`:`<div class="cz-days" role="group" aria-label="اليوم">${[[null,"النهارده"],[yday,"امبارح"]].map(([v,t])=>`<button type="button" class="chip ${cz.day===v?"on":""}" aria-pressed="${cz.day===v}" data-d="${v||""}">${t}</button>`).join("")}</div>`}</div>
  <div class="muted">${esc(czDate())}</div>
  <div class="cz-acts"><button type="button" class="chip" id="czprintbtn" disabled>طباعة</button><button type="button" class="chip" id="czcopy" disabled>نسخ</button>${navigator.share?`<button type="button" class="chip" id="czshare" disabled>مشاركة</button>`:""}</div>
  <div id="czbody" class="muted">جاري التحميل...</div></div>`;
  if($("#czloc"))$("#czloc").onchange=e=>{cz.loc=e.target.value;czOld()};
  if($("#czday"))$("#czday").onchange=e=>{cz.day=e.target.value||null;czOld()};
  document.querySelectorAll("#czroot [data-d]").forEach(b=>b.onclick=()=>{cz.day=b.dataset.d||null;czOld()});
  return czLoad($("#czroot"));
}
async function czLoad(root){
  const seq=++czSeq,alive=()=>seq===czSeq&&root.isConnected,body=$("#czbody");
  try{
    const data=await ppRpc("app_day_close",{p_location:cz.loc||null,p_date:cz.day||cairoDay(0)});
    if(!alive())return;
    czData=[].concat(data||[]);
  }catch(e){
    if(!alive())return;
    return czErr(body,e.message);
  }
  body.className="";
  body.innerHTML=cz.loc===""?czAll(czData):czData.length?czBranch(czData[0]):lkEmpty("close","مفيش بيانات");
  czWire(()=>czPrint(`${cz.loc?locShort(cz.loc):"كل الفروع"} · ${czDate()}`),czText);
}

/* ---------- العرض ---------- */
const czSec=(title,side,body,open)=>`<details class="card cz-sec" ${open?"open":""}><summary><b>${title}</b><span>${side}</span></summary>${body}</details>`;
const czRow=(label,value,cls="")=>`<div class="cz-row ${cls}"><span>${label}</span><b>${value}</b></div>`;
function czProduct(x,price){
  return S.byId.get(x.product_id)||{id:x.product_id,code:x.code||"",name:x.name,size_label:x.size,price};
}
/* كل خصم باسمه ومصدره. قبل تحديث القاعدة القايمة فاضية */
const czDisc=d=>(d.discount_by||[]).map(r=>[discT(r),num(czN(r.bills))+" فاتورة",r.amount]);
function czBranch(d){
  if(czEmpty(d))return lkEmpty("close","مفيش أي حركة في اليوم ده");
  const pay=d.pay||{},ret=d.returns||{},sold=d.sold||[],cats=d.by_category||[],stock=d.stock||[],moves=d.moves||[],exps=d.expenses||[];
  const qty=cats.reduce((a,c)=>a+czN(c.qty),0);
  return `<div class="card cz-cash"><span>الكاش المفروض يكون في الدرج</span><b class="cz-big">${money2(d.expected_cash)}</b>
    ${czRow(d.pay_basis==="actual"?"صافي التحصيل النقدي المثبت":"مبيعات كاش",money2(pay.cash))}${d.pay_basis==="actual"?"":czRow("− مرتجعات كاش",money2(ret.cash))}${czRow("− مصروفات",money2(d.expenses_total))}
    <div class="muted">من غير أي فكة كانت في الدرج أول اليوم.</div></div>`
  +czSec(d.pay_basis==="actual"?"صافي التحصيل حسب الوسيلة":"المبيعات حسب طريقة الدفع",money2(d.pay_basis==="actual"?d.collected:czSales(d)),CZ_PAY.map(([k,t])=>czRow(t,money2(pay[k]))).join("")+czRow("عدد الفواتير",num(czN(d.bills)))+czRow("الخصومات",money2(d.discount))+czDisc(d).map(([t,n,v])=>czRow(`${esc(t)} <span class="muted">${esc(n)}</span>`,money2(v),"cz-sub")).join(""),true)
  +czSec("المباع من كل قسم",num(qty)+" قطعة",cats.map(c=>czRow(`${esc(c.category||"من غير قسم")} <span class="muted">× ${num(czN(c.qty))}</span>`,money2(c.total))).join("")||`<div class="muted">مفيش مبيعات</div>`,true)
  +czSec("المباع من كل صنف",num(sold.length)+" صنف",sold.map(x=>prodRow(czProduct(x,czN(x.qty)?czN(x.total)/czN(x.qty):null),{right:`<span class="cz-qty"><b>× ${num(czN(x.qty))}</b><span>${money2(x.total)}</span></span>`})).join("")||`<div class="muted">مفيش مبيعات</div>`)
  +czSec("تغييرات المخزون",num(stock.length)+" صنف",(stock.map(x=>prodRow(czProduct(x,null),{
      sub:`<span class="cz-chg">${czChanges(x).map(([t,n])=>`<span class="tag ${n<0?"out":"in"}">${t} <bdi dir="ltr">${czSigned(n)}</bdi></span>`).join("")}<span>الصافي <bdi dir="ltr">${czSigned(czN(x.net))}</bdi></span></span>`,
      right:`<span class="cz-qty"><span>الباقي</span><b>${num(czN(x.balance))}</b></span>`})).join("")||`<div class="muted">المخزون ما اتغيرش</div>`)
    +(moves.length?`<details class="cz-moves"><summary>كل الحركات بالوقت (${num(moves.length)})</summary>${moves.map(m=>`<div class="cz-row"><span>${esc(czKind(m.kind))}: ${esc(czName(m))}<span class="muted cz-meta">${[ppTime(m.at),m.by].filter(Boolean).map(esc).join(" · ")}</span></span><b><bdi dir="ltr">${czSigned(czN(m.delta))}</bdi></b></div>`).join("")}</details>`:""))
  +czSec("تغييرات الكاش",num(exps.length)+" مصروف",czRow("إجمالي المبيعات (كل طرق الدفع)",money2(czSales(d)))
    +exps.map(x=>czRow(`مصروف: ${esc([czTag(x.tag),x.details].filter(Boolean).join(" · "))}<span class="muted cz-meta">${[ppTime(x.at),x.by].filter(Boolean).map(esc).join(" · ")}</span>`,money2(x.amount))).join("")
    +czRow("إجمالي المصروفات",money2(d.expenses_total))
    +czRow(`المرتجعات (${num(czN(ret.count))})<span class="muted cz-meta">منها كاش ${money2(ret.cash)}</span>`,money2(ret.total))
    +(czN(d.withdrawals_total)?czRow(`مسحوبات بضاعة<span class="muted cz-meta">مش من فلوس الدرج</span>`,money2(d.withdrawals_total)):""),true);
}
function czAll(list){
  if(!list.length)return lkEmpty("close","مفيش بيانات");
  const cols=[d=>czN(d.expected_cash),d=>czN(d.bills),czSales,d=>czN(d.expenses_total)];
  const cells=v=>v.map(n=>`<td>${n.toLocaleString("ar-EG-u-nu-latn",{maximumFractionDigits:2})}</td>`).join("");
  return `<div class="table-wrap cz-sum"><table><thead><tr><th class="l">الفرع</th><th>الكاش المتوقع</th><th>فواتير</th><th>المبيعات</th><th>المصروفات</th></tr></thead>
    <tbody>${list.map(d=>`<tr><td class="l">${esc(locShort(d.location_id))}</td>${cells(cols.map(f=>f(d)))}</tr>`).join("")}</tbody>
    <tfoot><tr><th class="l">الإجمالي</th>${cells(cols.map(f=>list.reduce((a,d)=>a+f(d),0)))}</tr></tfoot></table></div>`
  +list.map(d=>`<details class="cz-branch"><summary><b>${esc(locShort(d.location_id))}</b><span>${czEmpty(d)?"مفيش حركة":money2(d.expected_cash)}</span></summary>${czBranch(d)}</details>`).join("");
}

/* ---------- الطباعة والنص ---------- */
/* الطباعة بتخفي الشاشة كلها، فبنطبع نسخة مفتوحة من التقرير برة #root */
function czPrint(sub=czWhen()){
  const drop=()=>$("#czprint")?.remove();
  drop();
  const el=document.createElement("div");el.id="czprint";
  el.innerHTML=`<h2>بيت الهنا · التقفيلة</h2><div>${esc(sub)}</div>${$("#czbody").innerHTML}`;
  /* التلات قوايم بيتطبعوا، والقسم المطوي لو ما اتحمّلش بيتشال */
  el.querySelector("#cztabs")?.remove();
  el.querySelector(".cz-oldbody.muted")?.closest("details").remove();
  el.querySelectorAll("[data-panel]").forEach(p=>{p.hidden=false;p.insertAdjacentHTML("afterbegin",`<h3>${{bills:"الفواتير",custs:"العملاء",prods:"المنتجات المباعة"}[p.dataset.panel]}</h3>`)});
  el.querySelectorAll("details").forEach(d=>d.open=true);
  el.querySelectorAll(".rv").forEach(x=>x.classList.remove("rv"));
  document.body.append(el);
  window.addEventListener("afterprint",drop,{once:true});
  /* بعض الموبايلات مش بتبعت afterprint */
  setTimeout(()=>document.addEventListener("click",drop,{once:true,capture:true}));
  window.print();
}
function czTextBranch(d){
  const head=`فرع: ${locShort(d.location_id)}`;
  if(czEmpty(d))return head+"\nمفيش أي حركة في اليوم ده";
  const pay=d.pay||{},ret=d.returns||{};
  const part=(title,lines)=>lines.length?["",title,...lines.map(l=>"• "+l)]:[];
  return [head,
    `الكاش المفروض يكون في الدرج: ${money2(d.expected_cash)}`,
    `مبيعات كاش ${money2(pay.cash)} − مرتجعات كاش ${money2(ret.cash)} − مصروفات ${money2(d.expenses_total)}`,
    ...part("المبيعات:",[...CZ_PAY.map(([k,t])=>`${t}: ${money2(pay[k])}`),`الإجمالي: ${money2(czSales(d))}`,`عدد الفواتير: ${num(czN(d.bills))}`,`الخصومات: ${money2(d.discount)}`,...czDisc(d).map(([t,n,v])=>`- ${t} (${n}): ${money2(v)}`)]),
    ...part("المباع من كل قسم:",(d.by_category||[]).map(c=>`${c.category||"من غير قسم"}: ${num(czN(c.qty))} (${money2(c.total)})`)),
    ...part("المباع من كل صنف:",(d.sold||[]).map(x=>`${czName(x)} × ${num(czN(x.qty))} = ${money2(x.total)}`)),
    ...part("تغييرات المخزون:",(d.stock||[]).map(x=>`${czName(x)}: ${czChanges(x).map(([t,n])=>`${t} \u200e${czSigned(n)}`).join("، ")} (الباقي ${num(czN(x.balance))})`)),
    ...part("المصروفات:",(d.expenses||[]).map(x=>`${[czTag(x.tag),x.details].filter(Boolean).join(" · ")}: ${money2(x.amount)}${x.by?" ("+x.by+")":""}`)),
    ...part("المرتجعات:",czN(ret.count)?[`${num(czN(ret.count))} بقيمة ${money2(ret.total)}، منها كاش ${money2(ret.cash)}`]:[])
  ].join("\n");
}
const czText=()=>["بيت الهنا · تقفيلة اليوم",czDate(),"",czData.map(czTextBranch).join("\n\n────────\n\n")].join("\n");
async function czCopy(text){
  try{await navigator.clipboard.writeText(text());toast("اتنسخ")}
  catch(e){toast("النسخ ما اشتغلش على المتصفح ده",true)}
}
async function czShare(text){
  try{await navigator.share({title:"التقفيلة",text:text()})}
  catch(e){if(e.name!=="AbortError")czCopy(text)}
}
