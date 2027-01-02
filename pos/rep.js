/* ---------- التقرير: يوم أو شهر. كل الأسماء بتبدأ بـ rp ---------- */
/* الصافي = اللي اتدفع بعد الخصم. "قبل الخصم" بيتكتب جنبه اسمه دايمًا. إيراد الأصناف محسوب قبل الخصم */
const MONTHS=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const RP_KIND=[["expense","مصروفات"],["personal","استخدام شخصي"],["withdrawal","مسحوبات نقدية"]];
const RP_WD={personal:"استخدام شخصي",salary:"من المرتب"};
const RP_TOP=10,RP_MIN_BILLS=5;
const repState={y:+cairoDay(0).slice(0,4),m:+cairoDay(0).slice(5,7),loc:""};
const repF={cat:""};
const dayState={d:cairoDay(0),pay:"",emp:""};
/* mode: month أو day · d: ردود الدوال بتاعة الشهر · day: فواتير اليوم */
/* grown: الأعمدة اتحركت مرة · dc: فواتير الأيام اللي اتداس عليها في الرسم */
const rp={mode:"month",seq:0,d:{},day:null,all:false,pick:null,load:null,grown:false,dc:new Map()};

const fday=d=>new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG-u-nu-latn",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
const rpN=v=>Number(v)||0;
const rpSum=(l,k)=>l.reduce((a,r)=>a+rpN(r[k]),0);
const rpBig=n=>`<b class="rp-big${Math.abs(n)>=1e6?" long":""}">${money2(n).replace(" ج.م.","")} <small>ج.م.</small></b>`;
const rpBar=(v,max)=>`<i class="rp-bar"><i style="width:${max>0?Math.max(v>0?1.5:0,v/max*100):0}%"></i></i>`;
/* شريط ومعاه نصيبه من المجموع */
const rpPct=(v,t)=>t>0&&v>0?(v/t<.01?`<bdi dir="ltr">&lt;1%</bdi>`:num(Math.round(v/t*100))+"%"):"";
const rpShare=(v,max,t)=>`<span class="rp-sh">${rpBar(v,max)}<small>${rpPct(v,t)}</small></span>`;
const rpH=(icon,t)=>`<h3><i aria-hidden="true">${ic[icon]}</i>${t}</h3>`;
const rpLead=inner=>`<div class="rp-lead"><img class="rp-logo" src="brand.webp" alt="" width="54" height="50">${inner}</div>`;
const rpClock=ts=>new Date(ts).toLocaleTimeString("ar-EG-u-nu-latn",{hour:"numeric",minute:"2-digit",timeZone:"Africa/Cairo"});
const rpBills=n=>num(n)+" فاتورة",rpPcs=n=>num(n)+" قطعة";
const rpStock=(t,n)=>n?t+num(n):"مفيش رصيد";
const rpDays=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
const rpSk=h=>`<div class="rp-sk" style="height:${h}px" aria-label="جاري التحميل"></div>`;
const rpDot=l=>l.filter(Boolean).join(" · ");
const rpDisc=(g,d)=>`قبل الخصم ${money2(g)}${d?` · الخصم ${money2(d)}`:""}`;
function rpErr(host,title,e,retry){
  host.innerHTML=`<div class="rp-err"><b>${title} ما اتحمّلش</b><span class="muted">${esc(e.message)}</span><button type="button" class="chip">جرّب تاني</button></div>`;
  host.querySelector("button").onclick=retry;
}
/* الأماكن المسموحة، والمكان المختار لو فيه */
const rpMine=(l,k="location_id")=>{const ids=new Set(myLocs().map(x=>x.id));return (l||[]).filter(r=>ids.has(r[k]))};
const rpScope=l=>rpMine(l).filter(r=>!repState.loc||r.location_id===repState.loc);

/* ---------- الهيكل: الفترة والفرع ---------- */
function vRep(){
  const mine=myLocs(),multi=mine.length>1;
  if(!mine.some(l=>l.id===repState.loc))repState.loc=multi||!mine.length?"":mine[0].id;
  $("#main").innerHTML=`<div id="rproot"><div class="row pghead lk-head"><h2 class="sp">التقرير</h2></div><div class="rp-top"><div id="rptabs"></div><div id="rpper" class="rp-per"></div></div>
  ${multi?`<div class="chips" id="rplocs" role="group" aria-label="الفرع">${[["","كل الفروع"],...mine.map(l=>[l.id,locShort(l.id)])].map(([v,t])=>`<button type="button" class="chip" data-l="${esc(v)}">${esc(t)}</button>`).join("")}</div>`:""}
  <div id="rpbody"></div></div>`;
  document.querySelectorAll("#rplocs [data-l]").forEach(b=>b.onclick=()=>rpLoc(b.dataset.l));
  rpLocOn();rpStart();reportTools();
}
function rpLocOn(){document.querySelectorAll("#rplocs [data-l]").forEach(b=>{const on=b.dataset.l===repState.loc;b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)})}
/* دوال الشهر بترجّع كل الفروع مرة واحدة، فتغيير الفرع مش محتاج تحميل */
function rpLoc(id){
  repState.loc=id;rpLocOn();
  const b=[...document.querySelectorAll("#rplocs [data-l]")].find(x=>x.dataset.l===id);
  if(b)b.scrollIntoView({inline:"center",block:"nearest",behavior:calm()?"auto":"smooth"});
  if(rp.mode==="day")loadDay();else{rp.pick=null;rpPaint()}
}
function rpDay(d){rp.mode="day";dayState.d=d;rpStart()}
function rpStart(){
  const day=rp.mode==="day",today=cairoDay(0),focus=document.activeElement&&document.activeElement.id;
  subTabs([["day",day&&dayState.d!==today?"ارجع للنهارده":"النهارده"],["month","الشهر"]],rp.mode,k=>{if(k==="day")rpDay(cairoDay(0));else{rp.mode="month";rpStart()}},$("#rptabs"));
  const ym=repState.y*12+repState.m-1,now=+today.slice(0,4)*12+ +today.slice(5,7)-1;
  const months=[...Array(36)].map((_,i)=>now-i);if(!months.includes(ym))months.push(ym);
  const arrow=(id,t,path,off)=>`<button type="button" id="${id}" aria-label="${t}" ${off?"disabled":""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`;
  $("#rpper").innerHTML=arrow("rpprev",day?"اليوم اللي قبله":"الشهر اللي قبله","M9 5l7 7-7 7")
    +(day?`<input type="date" id="dd" aria-label="اليوم" value="${dayState.d}">`:`<select id="rm" aria-label="الشهر">${months.map(v=>`<option value="${v}" ${v===ym?"selected":""}>${MONTHS[v%12]} ${num(Math.floor(v/12)).replace(/,/g,"")}</option>`).join("")}</select>`)
    +arrow("rpnext",day?"اليوم اللي بعده":"الشهر اللي بعده","M15 5l-7 7 7 7",day?dayState.d>=today:ym>=now);
  const setM=v=>{repState.y=Math.floor(v/12);repState.m=v%12+1;rpStart()};
  const step=n=>{if(!day)return setM(ym+n);const d=new Date(dayState.d+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);rpDay(d.toISOString().slice(0,10))};
  $("#rpprev").onclick=()=>step(-1);$("#rpnext").onclick=()=>step(1);
  if(day)$("#dd").onchange=e=>rpDay(e.target.value||today);else $("#rm").onchange=e=>setM(+e.target.value);
  if(focus&&/^rp(prev|next)$|^dd$|^rm$/.test(focus)&&$("#"+focus))$("#"+focus).focus();
  day?loadDay():loadMonth();reportTools();
}

/* ---------- الشهر: كل دالة بترسم أجزاءها أول ما توصل، ولو وقعت الباقي بيفضل شغال ---------- */
const RP_USES={dr:["hero","locs"],st:["hero","cmp","days","staff","locs"],mr:["hero","locs","prods"],ex:["hero","exp"],sp:["cmp"],wd:["exp"],db:["disc"]};
function loadMonth(){
  const seq=++rp.seq,{y,m}=repState,cur={p_year:y,p_month:m},prev=m===1?{p_year:y-1,p_month:12}:{p_year:y,p_month:m-1};
  rp.d={};rp.pick=null;rp.all=false;rp.grown=false;rp.dc.clear();
  $("#rpbody").innerHTML=`<div class="rp-grid"><section class="rp-hero"><div>${rpLead(`<div id="rphero"></div><div id="rpcmp"></div>`)}<div id="rpkpi"></div></div><div class="card" id="rpdays"></div></section>
    ${myLocs().length>1?`<section class="card">${rpH("pin","الفروع")}<div id="rplocsb"></div></section>`:""}
    <section class="card rp-side">${rpH("box","الأكتر مبيعًا")}<div id="rpf"></div><div id="rpprods"></div></section>
    <section class="card">${rpH("staff","الموظفين")}<div id="rpstaff"></div></section>
    <section class="card">${rpH("exp","المصروفات والمسحوبات")}<div id="rpexp"></div></section>
    <section class="card rp-wide" hidden>${rpH("prod","الخصومات")}<div id="rpdisc"></div></section></div>`;
  fbar($("#rpf"),repF,[{k:"cat",opts:catOpts()}],()=>{rp.all=false;RP_DRAW.prods()});
  const args={dr:["app_discount_report",cur],ex:["app_expense_report",cur],mr:["app_month_report",cur],st:["app_staff_report2",cur],sp:["app_staff_report2",prev],wd:["app_withdrawal_report",cur],db:["app_disc_report",cur]};
  rp.load=async k=>{
    delete rp.d[k];rpPaint(RP_USES[k]);
    let r;try{r=await sb.rpc(...args[k])}catch(e){r={error:e}}
    if(seq!==rp.seq||!$("#rphero"))return;
    rp.d[k]=r;rpPaint(RP_USES[k]);
  };
  Object.keys(args).forEach(rp.load);
}
function rpPaint(list=Object.keys(RP_DRAW)){if($("#rphero"))list.forEach(k=>RP_DRAW[k]())}
/* إجمالي الفواتير: من تقرير الخصم، ولو وقع فمن تقرير الموظفين (نفس الفواتير بالظبط). null لسه بيحمّل */
function rpSales(){
  const {dr,st}=rp.d;
  if(dr&&!dr.error)return {rows:dr.data||[]};
  if(dr&&st)return st.error?{error:dr.error}:{rows:st.data||[]};
  return null;
}
/* الخصومات حسب المصدر: صفوف فيها source و disc_id و bills و amount */
function rpDiscs(host,rows){
  const by=new Map();
  for(const r of rows){const k=r.source+"|"+(r.disc_id||""),o=by.get(k)||{t:discT({...r,code:""}),b:0,v:0};o.b+=rpN(r.bills);o.v+=rpN(r.amount);by.set(k,o)}
  const l=[...by.values()].sort((a,b)=>b.v-a.v);
  host.parentElement.hidden=!l.length;
  host.innerHTML=l.map(o=>`<div class="rp-row"><span class="rp-nm"><b>${esc(o.t)}</b><span class="muted">${rpBills(o.b)}</span></span><b class="rp-v">${money2(o.v)}</b>${rpBar(o.v,l[0].v)}</div>`).join("");
}
const RP_DRAW={
  /* قبل تحديث القاعدة الدالة مش موجودة، فالقسم بيفضل مخفي */
  disc(){
    const host=$("#rpdisc"),{db}=rp.d;if(!host)return;
    if(!db||noFn(db.error)){host.parentElement.hidden=true;return}
    if(db.error){host.parentElement.hidden=false;return rpErr(host,"تقرير الخصومات",db.error,()=>rp.load("db"))}
    rpDiscs(host,rpScope(db.data));
  },
  hero(){
    const host=$("#rphero"),s=rpSales(),{ex,mr}=rp.d;
    const k=$("#rpkpi");
    if(!s){host.innerHTML=rpSk(110);k.innerHTML=rpSk(150);return}
    if(s.error){k.innerHTML="";return rpErr(host,"إجمالي المبيعات",s.error,()=>{rp.load("dr");rp.load("st")})}
    const l=rpScope(s.rows),net=rpSum(l,"net"),gross=rpSum(l,"gross"),disc=rpSum(l,"discount"),bills=rpSum(l,"bills");
    const it=mr&&!mr.error?rpScope(mr.data):null;
    host.innerHTML=`<span class="rp-lb">صافي المبيعات <span class="muted">بعد الخصم</span></span>${rpBig(net)}
      <div class="muted">قبل الخصم <b data-v="gross">${money2(gross)}</b></div>`;
    k.innerHTML=rpKpis([["الفواتير",num(bills),it?`باع ${rpPcs(rpSum(it,"sold_qty"))}<br>الرصيد الحالي ${rpPcs(rpSum(it,"balance"))}`:"&nbsp;<br>&nbsp;"],["متوسط الفاتورة",bills?money2(net/bills):"—"],["الخصم",money2(disc)],["المصروفات",!ex?"...":ex.error?"—":money2(rpSum(rpScope(ex.data),"total"))]]);
  },
  /* المقارنة بأيام كاملة ومتساوية بس: الشهر الحالي لحد امبارح قصاد نفس الأيام من اللي فات */
  cmp(){
    const host=$("#rpcmp"),{st,sp}=rp.d;host.innerHTML="";
    if(!st||!sp||st.error||sp.error)return;
    const {y,m}=repState,pm=m===1?12:m-1,plen=rpDays(m===1?y-1:y,pm),t=cairoDay(0).split("-").map(Number);
    const now=y===t[0]&&m===t[1];if(y*12+m>t[0]*12+t[1])return;
    const k=now?Math.min(t[2]-1,plen):31;if(!k)return;
    const cut=l=>rpScope(l).filter(r=>+r.day.slice(8,10)<=k),a=cut(st.data),b=cut(sp.data),an=rpSum(a,"net"),bn=rpSum(b,"net");
    const span=k===1?"أول يوم":"أول "+num(k)+" يوم",name=MONTHS[pm-1];
    if(!b.length){host.innerHTML=`<div class="rp-cmp muted">مفيش مبيعات في ${name}${now?" ("+span+")":""} للمقارنة</div>`;return}
    host.innerHTML=rpVs(an,bn,MONTHS[m-1],name,now?span+" من كل شهر":"الشهر كله",bn>0&&rpSum(b,"bills")>=RP_MIN_BILLS,name);
  },
  days(){
    const host=$("#rpdays"),{st}=rp.d;
    if(!st){host.innerHTML=rpSk(220);return}
    /* الخطأ نفسه بيتكتب في قسم الموظفين */
    const l=st.error?[]:rpScope(st.data);if(!l.length){host.innerHTML="";return}
    const {y,m}=repState,n=rpDays(y,m),by=new Map();
    for(const r of l){const d=+r.day.slice(8,10),o=by.get(d)||{net:0,bills:0};o.net+=rpN(r.net);o.bills+=rpN(r.bills);by.set(d,o)}
    const max=Math.max(...[...by.values()].map(o=>o.net)),top=[...by].find(([,o])=>o.net===max)[0];
    const iso=d=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`,day=d=>by.get(d)||{net:0,bills:0};
    const txt=d=>`${fday(iso(d))}: ${money2(day(d).net)}، ${rpBills(day(d).bills)}`;
    const today=cairoDay(0),td=today.slice(0,7)===iso(1).slice(0,7)?+today.slice(8):0,last=td||(iso(1)>today?0:n),step=rpStep(max);
    const grid=[];for(let v=step;step>0&&v<=max;v+=step)grid.push(v);
    host.innerHTML=`<div class="rp-dh">${rpH("rep","الصافي يوم بيوم")}</div><div class="rp-plot${rp.grown?"":" grow"}"><div class="rp-lines" aria-hidden="true">${grid.map(v=>`<span style="bottom:${v/max*100}%"><i>${rpK(v)}</i></span>`).join("")}</div>
      <ol class="rp-days" id="rpch" tabindex="0" role="slider" aria-label="صافي كل يوم" aria-valuemin="1" aria-valuemax="${n}">${[...Array(n)].map((_,i)=>{const d=i+1,v=day(d).net;
        return `<li class="${[d===top&&max>0&&"pk",d===td&&"now",v<=0&&(d>last?"fut":"zero")].filter(Boolean).join(" ")}" style="--i:${i}"><i style="height:${v>0&&max>0?Math.max(2,v/max*100):0}%"></i></li>`}).join("")}</ol>
      ${max>0?`<b class="rp-peak${top<5?" s":top>n-5?" e":""}" style="right:${(top-.5)/n*100}%" aria-hidden="true">${money(max)}</b>`:""}</div>
      <div class="rp-axis" aria-hidden="true">${[...Array(n)].map((_,i)=>`<span>${i%7===0||i+1===td?`<i>${num(i+1)}</i>`:""}</span>`).join("")}</div>
      <div class="rp-read" aria-live="polite"><span id="rpread"></span><button type="button" class="chip" id="rpgo">كل فواتير اليوم</button></div><div id="rpdb"></div>`;
    rp.grown=true;
    const ch=$("#rpch"),ax=host.querySelector(".rp-axis");
    const show=p=>{const on=rp.pick||0,d=p||on||top,o=day(d);
      [...ch.children].forEach((x,i)=>x.classList.toggle("on",i+1===d));
      [...ax.children].forEach((x,i)=>{const e=i+1,sel=e===d;x.className=sel?"on":Math.abs(e-d)<3?"near":e===td?"now":td&&Math.abs(e-td)<3?"near":"";if(sel&&!x.firstChild){x.innerHTML=`<i>${num(e)}</i>`;x.dataset.tmp=1}else if(!sel&&x.dataset.tmp){x.innerHTML="";delete x.dataset.tmp}});
      $("#rpread").innerHTML=`<small>${d===top&&max>0?"أعلى يوم · ":""}${d===td?"النهارده · ":""}${esc(fday(iso(d)))}</small><b>${money2(o.net)}</b><small>${o.bills?rpBills(o.bills):"مفيش فواتير"}</small>`;
      ch.setAttribute("aria-valuenow",d);ch.setAttribute("aria-valuetext",txt(d));$("#rpgo").hidden=!o.bills;$("#rpgo").onclick=()=>rpDay(iso(d))};
    /* الضغطة بتختار اليوم وتجيب فواتيره. السكرول باللمس مش بيختار */
    const at=e=>{const r=ch.getBoundingClientRect();return Math.min(n,Math.max(1,Math.ceil((r.right-e.clientX)/r.width*n)))};
    const pick=(d,ms)=>{rp.pick=d;show();rpDayBills(iso(d),day(d).bills,ms)};
    ch.onclick=e=>pick(at(e),0);
    ch.onpointermove=e=>{if(e.pointerType==="mouse")show(at(e))};ch.onpointerleave=()=>show();
    ch.onkeydown=e=>{const s={ArrowLeft:1,ArrowUp:1,ArrowRight:-1,ArrowDown:-1}[e.key];if(!s)return;e.preventDefault();pick(Math.min(n,Math.max(1,(rp.pick||top)+s)),350)};
    show();if(rp.pick)rpDayBills(iso(rp.pick),day(rp.pick).bills,0);
  },
  locs(){
    const host=$("#rplocsb");if(!host)return;
    const s=rpSales(),{mr}=rp.d;
    if(!s){host.innerHTML=rpSk(220);return}
    if(s.error)return rpErr(host,"تقرير الفروع",s.error,()=>{rp.load("dr");rp.load("st")});
    const l=myLocs().map(({id})=>{const f=x=>x.location_id===id,b=s.rows.filter(f),i=mr&&!mr.error?(mr.data||[]).filter(f):null;
      return {id,net:rpSum(b,"net"),gross:rpSum(b,"gross"),disc:rpSum(b,"discount"),bills:rpSum(b,"bills"),i}}).sort((a,b)=>b.net-a.net);
    rpLocRows(host,l.map(o=>({...o,sub:rpDot([o.bills?rpBills(o.bills):"مفيش مبيعات",o.i&&rpSum(o.i,"sold_qty")&&"باع "+rpPcs(rpSum(o.i,"sold_qty")),o.i&&rpStock("رصيده ",rpSum(o.i,"balance"))]),sub2:o.disc>0?rpDisc(o.gross,o.disc):""})));
  },
  prods(){
    const host=$("#rpprods"),{mr}=rp.d;
    if(!mr){host.innerHTML=rpSk(420);return}
    if(mr.error)return rpErr(host,"تقرير الأصناف",mr.error,()=>rp.load("mr"));
    const by=new Map();
    for(const r of rpScope(mr.data)){const o=by.get(r.product_id)||{id:r.product_id,q:0,v:0,b:0};o.q+=rpN(r.sold_qty);o.v+=rpN(r.revenue);o.b+=rpN(r.balance);by.set(r.product_id,o)}
    /* صنف اتوقف بعد ما اتباع: بيفضل ظاهر عشان المجموع يطابق */
    const l=[...by.values()].filter(o=>{const p=S.byId.get(o.id);return p?!repF.cat||p.category===repF.cat:!repF.cat&&(o.q||o.v)}).sort((a,b)=>b.v-a.v||b.q-a.q);
    const sold=l.filter(o=>o.q>0||o.v>0),max=sold.length?sold[0].v:0,show=rp.all?l:sold.slice(0,RP_TOP);
    host.innerHTML=`<div class="muted rp-note">${sold.length?`${num(sold.length)} صنف · ${rpPcs(rpSum(l,"q"))} · <span data-v="items">${money2(rpSum(l,"v"))}</span> قبل الخصم`:"مفيش مبيعات في الشهر ده"}</div>`
      +show.map(o=>{const p=S.byId.get(o.id)||{name:"صنف موقوف"};
        return `<div class="rp-row rp-prod" data-id="${esc(o.id)}"><span class="rp-pic">${picOf(p)?`<img src="${picUrl(p)}" alt="" loading="lazy" decoding="async">`:ic.box}</span><span class="rp-nm"><b>${esc(p.name)}</b><span class="muted">${esc(rpDot([p.size_label,"باع "+num(o.q),rpStock("الرصيد ",o.b)]))}</span></span><b class="rp-v">${money2(o.v)}</b>${rpBar(o.v,max)}</div>`}).join("")
      +(rp.all||l.length>show.length?`<button type="button" class="wmore" id="rpall" aria-expanded="${rp.all}">${rp.all?"الأكتر مبيعًا بس":`الكل (${num(l.length)} صنف)`}</button>`:"");
    if($("#rpall"))$("#rpall").onclick=()=>{rp.all=!rp.all;RP_DRAW.prods();if(!rp.all)host.parentElement.scrollIntoView({block:"start"})};
  },
  staff(){
    const host=$("#rpstaff"),{st}=rp.d;
    if(!st){host.innerHTML=rpSk(200);return}
    if(st.error)return rpErr(host,"تقرير الموظفين",st.error,()=>rp.load("st"));
    const by=new Map();
    for(const r of rpScope(st.data)){const k=r.location_id+"|"+r.employee;by.has(k)?by.get(k).push(r):by.set(k,[r])}
    const l=[...by.values()].map(d=>({d,net:rpSum(d,"net")})).sort((a,b)=>b.net-a.net),max=l.length?l[0].net:0,tot=rpSum(l,"net");
    host.innerHTML=l.map(({d,net})=>`<details class="rp-emp"><summary class="rp-row"><i class="rp-av" aria-hidden="true">${esc(firstLetter(d[0].employee))}</i><span class="rp-nm"><b>${esc(d[0].employee)}</b><span class="muted">${esc(rpDot([!repState.loc&&locShort(d[0].location_id),rpBills(rpSum(d,"bills")),rpPcs(rpSum(d,"qty"))]))}</span></span><b class="rp-v">${money2(net)}</b>${rpShare(net,max,tot)}</summary>
      <div class="muted rp-note">${rpDisc(rpSum(d,"gross"),rpSum(d,"discount"))}</div>
      ${d.sort((a,b)=>a.day<b.day?1:-1).map(r=>`<div class="rp-row"><span class="rp-nm"><b>${fday(r.day)}</b><span class="muted">${rpDot([rpBills(rpN(r.bills)),rpPcs(rpN(r.qty)),rpN(r.discount)>0&&rpDisc(r.gross,r.discount)])}</span></span><b class="rp-v">${money2(r.net)}</b></div>`).join("")}</details>`).join("")||`<div class="muted">مفيش مبيعات مسجلة في الشهر ده</div>`;
  },
  exp(){
    const host=$("#rpexp"),{ex,wd}=rp.d;
    if(!ex){host.innerHTML=rpSk(150);return}
    if(ex.error)rpErr(host,"تقرير المصروفات",ex.error,()=>rp.load("ex"));
    else{
      const l=rpScope(ex.data),total=rpSum(l,"total"),kinds=RP_KIND.map(([k,t])=>[t,l.filter(r=>r.kind===k)]).filter(x=>x[1].length);
      const row=(t,v,sub="")=>`<div class="rp-row"><span class="rp-nm"><b>${esc(t)}</b>${sub?`<span class="muted">${sub}</span>`:""}</span><b class="rp-v">${money2(v)}</b></div>`;
      const locs=repState.loc?[]:myLocs().map(({id})=>({id,r:l.filter(r=>r.location_id===id)})).filter(x=>x.r.length).sort((a,b)=>rpSum(b.r,"total")-rpSum(a.r,"total"));
      host.innerHTML=l.length?`<div class="rp-tot"><span>الإجمالي</span><b>${money2(total)}</b></div>${kinds.map(([t,r])=>row(t,rpSum(r,"total"),num(rpSum(r,"n"))+" مرة")).join("")}`
        +(locs.length>1?`<h4>حسب الفرع</h4>${locs.map(x=>row(locShort(x.id),rpSum(x.r,"total"),RP_KIND.map(([k,t])=>[t,rpSum(x.r.filter(r=>r.kind===k),"total")]).filter(y=>y[1]).map(([t,v])=>t+" "+money2(v)).join(" · "))).join("")}`:"")
        :`<div class="muted">مفيش مصروفات في الشهر ده</div>`;
    }
    /* سحب البضاعة بالقطعة، مش داخل في فلوس المصروفات */
    if(!wd)return;
    if(wd.error){const b=document.createElement("div");host.append(b);return rpErr(b,"تقرير البضاعة المسحوبة",wd.error,()=>rp.load("wd"))}
    const w=rpScope(wd.data).sort((a,b)=>rpN(b.qty)-rpN(a.qty));if(!w.length)return;
    host.insertAdjacentHTML("beforeend",`<h4>بضاعة مسحوبة <span class="muted">${rpPcs(rpSum(w,"qty"))}</span></h4>${w.map(r=>`<div class="rp-row"><span class="rp-nm"><b>${esc(r.person)}</b><span class="muted">${esc(rpDot([RP_WD[r.kind]||r.kind,!repState.loc&&locShort(r.location_id),num(r.n)+" مرة"]))}</span></span><b class="rp-v">${rpPcs(r.qty)}</b></div>`).join("")}`);
  }
};
const rpKpis=l=>`<dl class="rp-kpi">${l.map(([t,v,sub])=>`<div><dt>${t}</dt><dd>${v}</dd>${sub?`<dd class="rp-ks">${sub}</dd>`:""}</div>`).join("")}</dl>`;
/* فترة قصاد اللي قبلها: النسبة، وشريطين على نفس المقياس. fair = الفترتين متساويين والأساس مش صغير */
function rpVs(a,b,an,bn,note,fair,from){
  const pct=fair?Math.round((a-b)/b*100):null,max=Math.max(a,b),row=(t,v,c)=>`<div class="rp-vr ${c}"><span>${t}</span>${rpBar(v,max)}<b>${money2(v)}</b></div>`;
  return `<div class="rp-cmp">${pct===null?"":`<b class="rp-dl ${pct>0?"up":pct<0?"down":""}">${pct>0?"▲ أعلى ":pct<0?"▼ أقل ":"زي "}${pct?num(Math.abs(pct))+"% من ":""}${from}</b>`}${row(an,a,"cur")}${row(bn,b,"")}<small>${note}</small></div>`;
}
/* خطوط الرسم على أرقام مدورة */
function rpStep(max){if(!(max>0))return 0;const r=max/2,p=10**Math.floor(Math.log10(r));return [5,2.5,2,1].map(k=>k*p).find(v=>v<=r)}
const rpK=v=>v>=1000?num(Math.round(v/100)/10)+" ألف":num(v);
/* فواتير اليوم اللي اتداس عليه، تحت الرسم */
let rpDbT=0;
function rpDayBills(d,bills,ms){
  const host=$("#rpdb"),key=repState.loc+"|"+d,seq=rp.seq,alive=()=>host.isConnected&&seq===rp.seq&&host.dataset.k===key;clearTimeout(rpDbT);
  host.dataset.k=key;if(!bills){host.innerHTML="";return}
  const draw=l=>{const x=l.length>5?l.slice(0,4):l,rest=l.length-x.length;
    host.innerHTML=x.map(r=>`<button type="button" class="rp-mini" data-rc="${esc(r.sale_id)}"><b>${esc(rpClock(r.at))}</b><span>${esc(r.items||"—")}</span><b class="rp-v">${money2(r.total)}</b></button>`).join("")+(rest?`<div class="muted rp-rest">و${rpBills(rest)} كمان</div>`:"");
    host.querySelectorAll("[data-rc]").forEach(b=>b.onclick=()=>receiptFromSale(b.dataset.rc))};
  if(rp.dc.has(key))return draw(rp.dc.get(key));
  host.innerHTML=rpSk(120);
  rpDbT=setTimeout(async()=>{
    let r;try{r=await sb.rpc("app_day_sales2",{p_location:repState.loc||null,p_date:d})}catch(e){r={error:e}}
    if(!r.error)rp.dc.set(key,rpMine(r.data,"loc"));
    if(!alive())return;
    if(r.error)return rpErr(host,"فواتير اليوم",r.error,()=>rpDayBills(d,bills,0));
    draw(rp.dc.get(key));
  },ms);
}
/* أعمدة الفروع: الضغط على الفرع بيختاره، وتاني مرة بيرجّع كل الفروع */
function rpLocRows(host,l){
  const max=Math.max(0,...l.map(o=>o.net)),tot=rpSum(l,"net");
  host.innerHTML=l.map(o=>`<button type="button" class="rp-row rp-loc" data-l="${esc(o.id)}" aria-pressed="${o.id===repState.loc}"><span class="rp-nm"><b>${esc(locShort(o.id))}</b><span class="muted">${o.sub}</span>${o.sub2?`<span class="muted">${o.sub2}</span>`:""}</span><b class="rp-v">${money2(o.net)}</b>${rpShare(o.net,max,tot)}</button>`).join("");
  host.querySelectorAll("[data-l]").forEach(b=>b.onclick=()=>rpLoc(b.dataset.l===repState.loc?"":b.dataset.l));
}

/* ---------- اليوم ---------- */
/* تعديل الفاتورة وحذفها بينادوا loadDay بعد الحفظ */
async function loadDay(){
  const host=$("#rpbody");if(!host||rp.mode!=="day")return;
  rp.dc.clear();
  const seq=++rp.seq,alive=()=>seq===rp.seq&&host.isConnected,loc=repState.loc||null;
  if($("#rpday"))host.classList.add("rp-dim");else host.innerHTML=`<div class="card">${rpSk(190)}</div>`;
  let r,pr={data:[]};
  try{
    r=await sb.rpc("app_day_sales2",{p_location:loc,p_date:dayState.d});
    if(!alive())return;
    if(!r.error&&(r.data||[]).length)pr=await sb.from("sales").select("*").in("id",r.data.map(x=>x.sale_id));
    await loadDiscNotes(pr.data||[]);
  }catch(e){if(r&&!r.error)pr={error:e};else r={error:e}}
  if(!alive())return;
  host.classList.remove("rp-dim");
  if(r.error){host.innerHTML=`<div class="card" id="rper"></div>`;return rpErr($("#rper"),"مبيعات اليوم",r.error,loadDay)}
  const pm=new Map((pr.data||[]).map(x=>[x.id,x]));
  rp.day={payErr:pr.error,rows:rpMine(r.data,"loc").map(x=>{const s=pm.get(x.sale_id)||{};return {...x,pay:PAY[s.pay_method]?s.pay_method:"none",cuts:saleDisc(s)}})};
  drawDay();
}
function drawDay(){
  const {rows:l,payErr}=rp.day,net=rpSum(l,"total"),disc=rpSum(l,"discount");
  const gross=l.reduce((a,r)=>a+(r.subtotal==null?rpN(r.total)+rpN(r.discount):rpN(r.subtotal)),0),multi=!repState.loc&&myLocs().length>1;
  $("#rpbody").innerHTML=`<div id="rpday" class="rp-grid"><section class="rp-hero"><div>${rpLead(`<div id="rphero"><span class="rp-lb">صافي المبيعات <span class="muted">بعد الخصم</span></span>${rpBig(net)}
      <div class="muted">${fday(dayState.d)} · قبل الخصم <b>${money2(gross)}</b></div></div><div id="rpcmp"></div>`)}
      <div id="rpkpi">${rpKpis([["الفواتير",num(l.length),"باع "+rpPcs(rpSum(l,"qty"))],["متوسط الفاتورة",l.length?money2(net/l.length):"—"],["الخصم",money2(disc)]]) }</div></div><div class="card" id="rppay"></div></section>
    ${multi&&l.length?`<section class="card rp-wide">${rpH("pin","الفروع")}<div id="rpdl"></div></section>`:""}
    <section class="card rp-wide" hidden>${rpH("prod","الخصومات")}<div id="rpdisc"></div></section>
    <section class="rp-wide">${rpH("close","الفواتير")}<div id="df"></div><div id="db"></div></section></div>`;
  rpDayCmp(net,l.length);
  if($("#rpdl"))rpLocRows($("#rpdl"),myLocs().map(({id})=>{const b=l.filter(r=>r.loc===id);return {id,net:rpSum(b,"total"),sub:rpDot([rpBills(b.length),rpPcs(rpSum(b,"qty"))])}}).filter(o=>o.net||l.some(r=>r.loc===o.id)).sort((a,b)=>b.net-a.net));
  rpDiscs($("#rpdisc"),l.flatMap(r=>r.cuts.map(c=>({...c,bills:1}))));
  const em=[...new Set(l.map(r=>r.employee).filter(Boolean))];
  if(!em.includes(dayState.emp))dayState.emp="";
  if(l.length)fbar($("#df"),dayState,[...(payErr?[]:[{k:"pay",opts:[["","كل طرق الدفع"],...Object.entries(PAY),["none","مش مسجلة"]]}]),{k:"emp",opts:[["","كل الموظفين"],...em.map(e=>[e,e])]}],drawBills);
  drawBills();
}
/* قصاد اليوم اللي قبله. يوم النهارده لسه ما خلصش، فمن غير نسبة */
async function rpDayCmp(net,bills){
  const host=$("#rpcmp"),d=dayState.d,u=new Date(d+"T00:00:00Z");u.setUTCDate(u.getUTCDate()-1);const p=u.toISOString().slice(0,10),key=repState.loc+"|"+p,now=d===cairoDay(0);
  if(d>cairoDay(0))return;
  if(!rp.dc.has(key)){
    let r;try{r=await sb.rpc("app_day_sales2",{p_location:repState.loc||null,p_date:p})}catch(e){return}
    if(r.error)return;rp.dc.set(key,rpMine(r.data,"loc"));
  }
  if(!host.isConnected)return;
  const l=rp.dc.get(key),b=rpSum(l,"total"),t=now?"امبارح":"اليوم اللي قبله";
  host.innerHTML=l.length?rpVs(net,b,now?"النهارده":"اليوم ده",t,now?"النهارده لحد دلوقتي، وامبارح اليوم كله":fday(p),!now&&b>0&&l.length>=RP_MIN_BILLS,t):`<div class="rp-cmp muted">مفيش مبيعات ${now?"امبارح":"في اليوم اللي قبله"} للمقارنة</div>`;
}
/* الفلاتر بتغيّر طرق الدفع والقايمة. الرقم الكبير فوق لليوم كله */
function drawBills(){
  const {rows:all,payErr}=rp.day,ed=(canAct("sale_edit")||canAct("sale_void")),multi=!repState.loc&&myLocs().length>1;
  const l=all.filter(r=>(payErr||!dayState.pay||r.pay===dayState.pay)&&(!dayState.emp||r.employee===dayState.emp)),tot=rpSum(l,"total");
  const pay=[...Object.entries(PAY),["none","مش مسجلة"]].map(([k,t])=>{const x=l.filter(r=>r.pay===k);return {k,t,n:x.length,v:rpSum(x,"total")}}).filter(x=>x.n);
  const host=$("#rppay");
  if(payErr)rpErr(host,"طرق الدفع",payErr,loadDay);
  else host.innerHTML=pay.length?`<div class="rp-dh">${rpH("exp","طرق الدفع")}${dayState.pay||dayState.emp?` <span class="muted">حسب الفلتر</span>`:""}</div><div class="rp-split" aria-hidden="true">${pay.filter(x=>x.v>0).map(x=>`<i class="p-${x.k}" style="flex-grow:${x.v}"></i>`).join("")}</div>
    <ul class="rp-pay">${pay.map(x=>`<li><i class="p-${x.k}"></i><span>${x.t} <span class="muted">${rpBills(x.n)}</span></span><b>${money2(x.v)}</b></li>`).join("")}</ul>`:"";
  $("#db").innerHTML=(all.length?`<div class="muted rp-note">${rpDot([rpBills(l.length),rpPcs(rpSum(l,"qty")),money2(tot)])}</div>`:"")
    +(l.map(r=>`<article class="rp-bill"><div class="rp-bt"><b>${esc(rpClock(r.at))}</b>${payErr?"":`<span class="tag">${r.pay==="none"?"دفع مش مسجل":PAY[r.pay]}</span>`}<b class="rp-v">${money2(r.total)}</b></div>
      <div class="rp-it">${esc(r.items||"—")}</div>
      <div class="muted">${esc(rpDot([r.employee||"من غير اسم",multi&&locShort(r.loc),rpPcs(rpN(r.qty)),...(r.cuts.length?r.cuts.map(c=>discT(c)+" "+money2(c.amount)):[rpN(r.discount)>0&&"خصم "+money2(r.discount)])]))}</div>
      <div class="rp-acts"><button type="button" class="chip" data-rc="${esc(r.sale_id)}">الفاتورة</button>${ed?`<button type="button" class="chip" data-edit="${esc(r.sale_id)}">تعديل</button>`:""}</div></article>`).join("")
    ||lkEmpty("rep",all.length?"مفيش فواتير مطابقة للفلتر":"مفيش فواتير في اليوم ده"));
  const busy=(b,fn)=>b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){toast(e.message,true)}b.disabled=false};
  document.querySelectorAll("#db [data-rc]").forEach(b=>busy(b,()=>receiptFromSale(b.dataset.rc)));
  document.querySelectorAll("#db [data-edit]").forEach(b=>busy(b,async()=>{await need("names");await openSaleEdit(b.dataset.edit)}));
}
