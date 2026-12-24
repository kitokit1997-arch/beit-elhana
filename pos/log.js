/* ---------- السجل: حركة المخزون. كل الأسماء بتبدأ بـ log ---------- */
const KIND={withdrawal:["سحب منتجات","out"],sale:["بيع","out"],gift:["هدية","out"],issue_out:["صرف","out"],issue_in:["وارد من إذن","in"],receive:["استلام","in"],adjust:["جرد","" ],web_order:["طلب موقع","out"]};
const logF={loc:"",per:"",from:"",to:"",dir:"",cat:"",emp:"",lim:100,open:false};
const LOG_KINDS=Object.keys(KIND),LOG_MORE=["loc","cat","emp"];
/* لون كل نوع: k- في log.css. return مرتجع بييجي من الحركات بس مش من الفلتر */
const LOG_IC={sale:ic.sell,gift:GIFT_ICON,withdrawal:ic.wd,issue_out:ic.issue,issue_in:ic.recv,receive:ic.recv,adjust:ic.pen,web_order:ic.bag,return:ic.ret};
const logKind=k=>KIND[k]?KIND[k][0]:k==="return"?"مرتجع":k||"—";
const logSign=n=>`<bdi dir="ltr">${n>0?"+":n<0?"−":""}${num(Math.abs(n))}</bdi>`;
const logDayT=d=>{const t=new Date(d+"T00:00:00Z").toLocaleDateString("ar-EG-u-nu-latn",{weekday:"long",day:"numeric",month:"long",...(d.slice(0,4)===cairoDay(0).slice(0,4)?{}:{year:"numeric"}),timeZone:"UTC"});
  return d===cairoDay(0)?["النهارده",t]:d===cairoDay(1)?["امبارح",t]:[t,""]};
let logSeq=0;
function vLog(){
  const mgr=myLocs().length>1;
  S.logQ=S.logQ||"";S.logKind=S.logKind||"";logF.lim=100;
  const emps=[...new Set(S.names.map(x=>x.name).filter(Boolean))];
  const more=()=>[...(mgr?[{k:"loc",opts:locOpts()}]:[]),{k:"cat",opts:catOpts(false)},{k:"emp",opts:[["","كل الموظفين"],...emps.map(e=>[e,e])]}];
  $("#main").innerHTML=`<div id="logroot"><div class="row pghead lk-head"><h2 class="sp">الحركة</h2></div>
  <div class="log-bar"><div class="search"><input type="search" id="lq" aria-label="بحث في الحركة" placeholder="صنف، كود، أو اسم موظف" value="${esc(S.logQ)}"></div>
    <div class="log-basic"><div id="lper"></div><button type="button" class="log-more" id="lmf" aria-controls="lf"></button></div></div>
  <div id="ldates"></div><div id="lf"></div>
  <div class="chips" id="kch" role="group" aria-label="نوع الحركة"></div>
  <div id="lsum"></div><div id="lb"></div></div>`;
  const go=()=>{logF.lim=100;loadLog()};
  const kinds=()=>{$("#kch").innerHTML=[["","الكل"],...LOG_KINDS.map(k=>[k,KIND[k][0]])].map(([k,t])=>`<button type="button" class="chip ${S.logKind===k?"on":""}" aria-pressed="${S.logKind===k}" data-k="${k}">${LOG_IC[k]||""}${esc(t)}</button>`).join("");
    $("#kch").querySelectorAll(".chip").forEach(b=>b.onclick=()=>{S.logKind=b.dataset.k;const x=$("#kch").scrollLeft;kinds();$("#kch").scrollLeft=x;go()})};
  const per=()=>{
    $("#lper").innerHTML=`<select aria-label="الفترة" class="${logF.per?"act":""}">${[...PERIOD,["x","فترة محددة"]].map(([v,t])=>`<option value="${v}" ${logF.per===v?"selected":""}>${t}</option>`).join("")}</select>`;
    $("#lper select").onchange=e=>{logF.per=e.target.value;if(logF.per!=="x")logF.from=logF.to="";per();go()};
    if(logF.per==="x")fbar($("#ldates"),logF,[{k:"from",type:"date",t:"من"},{k:"to",type:"date",t:"إلى"}],go);else{$("#ldates").className="";$("#ldates").innerHTML=""}
  };
  const bar=()=>{
    const n=LOG_MORE.filter(k=>logF[k]&&(k!=="loc"||mgr)).length,b=$("#lmf");
    b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>فلاتر${n?`<b>${num(n)}</b>`:""}`;
    b.classList.toggle("act",n>0);b.setAttribute("aria-expanded",logF.open);b.setAttribute("aria-label",n?`فلاتر، ${num(n)} شغال`:"فلاتر");
    fbar($("#lf"),logF,more(),()=>{bar();go()});$("#lf").hidden=!logF.open;
  };
  $("#lmf").onclick=()=>{logF.open=!logF.open;bar()};
  $("#lq").oninput=e=>{S.logQ=e.target.value;clearTimeout(S.logT);S.logT=setTimeout(go,300)};
  $("#lb").innerHTML=`<div class="log-sk" role="status" aria-label="جاري التحميل"><i></i><i></i><i></i><i></i></div>`;
  kinds();per();bar();loadLog();
}
async function loadLog(){
  const seq=++logSeq,mine=myLocs();
  if($("#lb"))$("#lb").classList.add("log-dim");
  let q=sb.from("movements").select("*",{count:"exact"}).order("created_at",{ascending:false}).range(0,logF.lim-1);
  if(mine.some(l=>l.id===logF.loc))q=q.eq("location_id",logF.loc);else if(!isMgr())q=q.in("location_id",mine.map(l=>l.id));
  if(S.logKind)q=q.eq("kind",S.logKind);
  if(logF.dir)q=logF.dir==="in"?q.gt("qty",0):q.lt("qty",0);
  if(logF.emp)q=q.eq("employee",logF.emp);
  if(logF.per==="x"){if(logF.from)q=q.gte("created_at",dayStart(logF.from));if(logF.to)q=q.lt("created_at",dayStart(logF.to,1))}
  else q=byPeriod(q,"created_at",logF.per);
  if(logF.cat)q=q.in("product_id",S.prods.filter(p=>p.category===logF.cat).map(p=>p.id));
  const nq=norm(S.logQ);
  if(nq){
    const ids=S.prods.filter(p=>matchP(p,S.logQ)||norm(p.name+" "+(p.size_label||"")+" "+p.code).includes(nq)).map(p=>p.id);
    const safe=S.logQ.replace(/[^\p{L}\p{N} ]/gu," ").trim();
    const em=S.names.map(x=>x.name).filter(n=>n&&norm(n).includes(nq)).map(n=>`"${n.replace(/["\\]/g,"")}"`);
    const or=[...(ids.length?[`product_id.in.(${ids.join(",")})`]:[]),...(safe?[`employee.ilike."*${safe}*"`]:[]),...(em.length?[`employee.in.(${em.join(",")})`]:[])];
    q=or.length?q.or(or.join(",")):q.in("product_id",[]);
  }
  let r;try{r=await q}catch(e){r={error:e}}
  const {data,error,count}=r,host=$("#lb");
  if(seq!==logSeq||!host)return;
  host.classList.remove("log-dim");
  if(error){$("#lsum").innerHTML="";host.innerHTML=`<div class="card log-err"><b>الحركة ما اتحمّلتش</b><span class="muted">${esc(error.message)}</span><button type="button" class="btn" id="lre">جرّب تاني</button></div>`;$("#lre").onclick=loadLog;return}
  const l=data||[],tot=count??l.length,more=tot>l.length;
  drawLogSum(l,tot);
  if(!l.length){host.innerHTML=lkEmpty("log","مفيش حركة مطابقة","غيّر الفترة أو امسح الفلاتر.");return}
  const days=new Map();
  for(const m of l){const d=cairoInput(m.created_at).slice(0,10);days.has(d)?days.get(d).push(m):days.set(d,[m])}
  const all=[...days],pill=(n,c)=>n?`<span class="${c}">${logSign(n)}</span>`:"";
  /* آخر يوم معروض ممكن يكون ناقص، فمجموعه بيستنى الباقي */
  host.innerHTML=`<div class="log-t" role="table" aria-label="حركة المخزون"><div class="log-h" role="row">${["الصنف","النوع","المكان","الموظف","الساعة","الكمية"].map(t=>`<span role="columnheader">${t}</span>`).join("")}</div>
  ${all.map(([d,r],i)=>{const [a,b]=logDayT(d),cut=more&&i===all.length-1;
    return `<section class="log-day" role="rowgroup" aria-label="${esc(a)}"><header role="row"><span role="cell"><b>${esc(a)}</b>${b?` <small>${esc(b)}</small>`:""}</span><span class="log-net" role="cell">${cut?`<small>لسه في باقي</small>`:pill(r.reduce((x,m)=>x+(m.qty>0?m.qty:0),0),"in")+pill(r.reduce((x,m)=>x+(m.qty<0?m.qty:0),0),"out")}</span></header>${r.map(logRow).join("")}</section>`}).join("")}</div>
  ${more?`<button type="button" class="wmore" id="lmore">عرض المزيد</button>`:""}`;
  if($("#lmore"))$("#lmore").onclick=e=>{e.target.disabled=true;logF.lim+=200;loadLog()};
}
function logRow(m){
  const p=S.byId.get(m.product_id),k=KIND[m.kind]||m.kind==="return"?m.kind:"x";
  return `<div class="log-r" role="row"><span class="log-p" role="cell"><i class="log-pic" aria-hidden="true">${p&&picOf(p)?`<img src="${picUrl(p)}" alt="" loading="lazy" decoding="async">`:ic.box}</i><span><b>${esc(p?.name||"صنف موقوف")}</b>${p?.size_label?` <small>${esc(p.size_label)}</small>`:""}</span></span>
  <span class="log-k k-${esc(k)}" role="cell"><i>${LOG_IC[k]||ic.log}${esc(logKind(m.kind))}</i></span><span class="log-w"><span class="log-l" role="cell">${esc(locShort(m.location_id))}</span><span class="log-e${m.employee?"":" none"}" role="cell">${esc(m.employee||"—")}</span></span>
  <span class="log-c" role="cell">${esc(new Date(m.created_at).toLocaleTimeString("ar-EG-u-nu-latn",{hour:"numeric",minute:"2-digit",timeZone:"Africa/Cairo"}))}</span><b class="log-q ${m.qty>0?"in":m.qty<0?"out":""}" role="cell">${logSign(m.qty)}</b></div>`;
}
/* الداخل والخارج: ملخص وفلتر مع بعض. الضغطة التانية بترجّع الاتنين */
function drawLogSum(l,tot){
  const f=logF.dir,part=tot>l.length,v={in:l.reduce((a,m)=>a+(m.qty>0?m.qty:0),0),out:l.reduce((a,m)=>a+(m.qty<0?-m.qty:0),0)};
  const tile=(k,t,d)=>`<button type="button" class="log-s ${k}" data-dir="${k}" aria-pressed="${f===k}"><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></i><span>${t}</span><b>${f&&f!==k?"—":logSign(k==="in"?v.in:-v.out)}</b></button>`;
  const host=$("#lsum");
  host.innerHTML=`<div class="log-sum">${tile("in","داخل","M12 4v14M6 12l6 6 6-6")}${tile("out","خارج","M12 20V6M6 12l6-6 6 6")}</div><div class="muted" id="lcnt">${part?`معروض ${num(l.length)} من ${num(tot)} حركة · المجموع للمعروض`:l.length?num(tot)+" حركة":""}</div>`;
  host.querySelectorAll("[data-dir]").forEach(b=>b.onclick=()=>{logF.dir=f===b.dataset.dir?"":b.dataset.dir;logF.lim=100;loadLog()});
}
