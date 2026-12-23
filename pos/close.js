/* ---------- تقفيلة اليوم. كل الأسماء بتبدأ بـ cz ---------- */
/* day:null يعني النهارده · loc:null فرع الشاشة الحالي، و"" كل الفروع */
const cz={day:null,loc:null};
let czSeq=0,czData=[];
const CZ_PAY=[["cash","كاش"],["instapay","إنستاباي"],["vodafone","فودافون كاش"]];
/* القاعدة بترجّع الأعداد موجبة للداخل والخارج: -1 يعني خصم من المخزن · adjusted بإشارته وفيه طلبات الموقع */
const CZ_STOCK=[["received","استلام",1],["issued","صرف",-1],["sold","بيع",-1],["returned","مرتجع",1],["withdrawn","مسحوبات",-1],["adjusted","جرد وطلبات موقع",1]];
const czN=v=>Number(v)||0;
const czSigned=n=>(n>0?"+":n<0?"−":"")+num(Math.abs(n));
const czSales=d=>CZ_PAY.reduce((a,[k])=>a+czN(d.pay&&d.pay[k]),0);
const czEmpty=d=>!czN(d.bills)&&!czN(d.returns&&d.returns.count)&&!czN(d.expenses_total)&&!(d.stock||[]).length&&!(d.moves||[]).length;
const czName=x=>[x.name,x.size].filter(Boolean).join(" ");
const czChanges=r=>CZ_STOCK.filter(([k])=>czN(r[k])).map(([k,t,dir])=>[t,dir*czN(r[k])]);
const czKind=k=>KIND[k]?KIND[k][0]:k==="return"?"مرتجع":k;
const czTag=t=>EXP_TAG[t]||OLD_EXP_KIND[t]||t||"";
const czDate=()=>ppDay(cz.day||cairoDay(0),{weekday:"long",day:"numeric",month:"long",year:"numeric"});

function vClose(){
  const full=can("rep");
  if(!full&&!canEdit("sell")){toast("مش مسموح",true);return}
  const ls=myLocs(),today=cairoDay(0),yday=cairoDay(1),all=full&&ls.length>1;
  /* من غير صلاحية التقارير: النهارده وامبارح بس */
  if(cz.day&&(cz.day>=today||(!full&&cz.day!==yday)))cz.day=null;
  if(cz.loc===null||(cz.loc===""?!all:!ls.some(l=>l.id===cz.loc)))cz.loc=S.loc;
  const opts=[...(all?[["","كل الفروع"]]:[]),...ls.map(l=>[l.id,locShort(l.id)])];
  $("#main").innerHTML=`<div id="czroot"><h2>تقفيلة اليوم</h2>
  <div class="cz-bar">${ls.length>1?`<select id="czloc" aria-label="الفرع">${opts.map(([v,t])=>`<option value="${esc(v)}" ${v===cz.loc?"selected":""}>${esc(t)}</option>`).join("")}</select>`:`<b class="cz-loc">${esc(locShort(cz.loc))}</b>`}
  ${full?`<input type="date" id="czday" aria-label="اليوم" value="${cz.day||today}" max="${today}">`:`<div class="cz-days" role="group" aria-label="اليوم">${[[null,"النهارده"],[yday,"امبارح"]].map(([v,t])=>`<button type="button" class="chip ${cz.day===v?"on":""}" aria-pressed="${cz.day===v}" data-d="${v||""}">${t}</button>`).join("")}</div>`}</div>
  <div class="muted">${esc(czDate())}</div>
  <div class="cz-acts"><button type="button" class="chip" id="czprintbtn" disabled>طباعة</button><button type="button" class="chip" id="czcopy" disabled>نسخ</button>${navigator.share?`<button type="button" class="chip" id="czshare" disabled>مشاركة</button>`:""}</div>
  <div id="czbody" class="muted">جاري التحميل...</div></div>`;
  if($("#czloc"))$("#czloc").onchange=e=>{cz.loc=e.target.value;vClose()};
  if($("#czday"))$("#czday").onchange=e=>{cz.day=e.target.value||null;vClose()};
  document.querySelectorAll("#czroot [data-d]").forEach(b=>b.onclick=()=>{cz.day=b.dataset.d||null;vClose()});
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
    body.className="";body.innerHTML=`<div class="card"><div>${esc(e.message)}</div><button type="button" class="btn" id="czre">جرّب تاني</button></div>`;
    $("#czre").onclick=vClose;return;
  }
  body.className="";
  body.innerHTML=cz.loc===""?czAll(czData):czData.length?czBranch(czData[0]):`<div class="card muted">مفيش بيانات</div>`;
  root.querySelectorAll(".cz-acts button").forEach(b=>b.disabled=false);
  $("#czprintbtn").onclick=czPrint;
  $("#czcopy").onclick=czCopy;
  if($("#czshare"))$("#czshare").onclick=czShare;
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
  if(czEmpty(d))return `<div class="card cz-empty">مفيش أي حركة في اليوم ده</div>`;
  const pay=d.pay||{},ret=d.returns||{},sold=d.sold||[],cats=d.by_category||[],stock=d.stock||[],moves=d.moves||[],exps=d.expenses||[];
  const qty=cats.reduce((a,c)=>a+czN(c.qty),0);
  return `<div class="card cz-cash"><span>الكاش المفروض يكون في الدرج</span><b class="cz-big">${money2(d.expected_cash)}</b>
    ${czRow("مبيعات كاش",money2(pay.cash))}${czRow("− مرتجعات كاش",money2(ret.cash))}${czRow("− مصروفات",money2(d.expenses_total))}
    <div class="muted">من غير أي فكة كانت في الدرج أول اليوم.</div></div>`
  +czSec("المبيعات حسب طريقة الدفع",money2(czSales(d)),CZ_PAY.map(([k,t])=>czRow(t,money2(pay[k]))).join("")+czRow("عدد الفواتير",num(czN(d.bills)))+czRow("الخصومات",money2(d.discount))+czDisc(d).map(([t,n,v])=>czRow(`${esc(t)} <span class="muted">${esc(n)}</span>`,money2(v),"cz-sub")).join(""),true)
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
  if(!list.length)return `<div class="card muted">مفيش بيانات</div>`;
  const cols=[d=>czN(d.expected_cash),d=>czN(d.bills),czSales,d=>czN(d.expenses_total)];
  const cells=v=>v.map(n=>`<td>${n.toLocaleString("ar-EG",{maximumFractionDigits:2})}</td>`).join("");
  return `<div class="table-wrap cz-sum"><table><thead><tr><th class="l">الفرع</th><th>الكاش المتوقع</th><th>فواتير</th><th>المبيعات</th><th>المصروفات</th></tr></thead>
    <tbody>${list.map(d=>`<tr><td class="l">${esc(locShort(d.location_id))}</td>${cells(cols.map(f=>f(d)))}</tr>`).join("")}</tbody>
    <tfoot><tr><th class="l">الإجمالي</th>${cells(cols.map(f=>list.reduce((a,d)=>a+f(d),0)))}</tr></tfoot></table></div>`
  +list.map(d=>`<details class="cz-branch"><summary><b>${esc(locShort(d.location_id))}</b><span>${czEmpty(d)?"مفيش حركة":money2(d.expected_cash)}</span></summary>${czBranch(d)}</details>`).join("");
}

/* ---------- الطباعة والنص ---------- */
/* الطباعة بتخفي الشاشة كلها، فبنطبع نسخة مفتوحة من التقرير برة #root */
function czPrint(){
  const drop=()=>$("#czprint")?.remove();
  drop();
  const el=document.createElement("div");el.id="czprint";
  el.innerHTML=`<h2>بيت الهنا · تقفيلة اليوم</h2><div>${esc(cz.loc?locShort(cz.loc):"كل الفروع")} · ${esc(czDate())}</div>${$("#czbody").innerHTML}`;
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
async function czCopy(){
  try{await navigator.clipboard.writeText(czText());toast("اتنسخ")}
  catch(e){toast("النسخ ما اشتغلش على المتصفح ده",true)}
}
async function czShare(){
  try{await navigator.share({title:"تقفيلة اليوم",text:czText()})}
  catch(e){if(e.name!=="AbortError")czCopy()}
}
