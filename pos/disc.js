/* ---------- خصومات المدير: عمل خصم لمدة، والقايمة، والإيقاف. كل الأسماء بتبدأ بـ ds ---------- */
const DS_BIG=30;  /* فوق النسبة دي بنطلب تأكيد تاني */
const DS_ST={active:["ساري","in"],scheduled:["لسه ما بدأش",""],ended:["خلص","off"],stopped:["اتوقف","out"]};
let dsSeq=0,dsList=[];
const dsWhen=t=>new Date(t).toLocaleString("ar-EG-u-nu-latn",{weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Africa/Cairo"});
/* نهاية اليوم بتتخزن 12 بالليل بتاعة اليوم اللي بعده، فبتتكتب باليوم نفسه */
const dsEnd=t=>cairoInput(t).endsWith("T00:00")?"آخر يوم "+new Date(Date.parse(t)-6e4).toLocaleDateString("ar-EG-u-nu-latn",{weekday:"short",day:"numeric",month:"short",timeZone:"Africa/Cairo"}):dsWhen(t);
const dsPlace=d=>d.locs.includes("*")?"كل الفروع":d.locs.map(locShort).join("، ");
const dsAll=()=>isMgr()||(S.me.locs||[]).includes("*")||S.locs.every(l=>(S.me.locs||[]).includes(l.id));

function vDisc(){
  $("#main").innerHTML=`<div id="dsroot"><div class="row pghead lk-head"><h2 class="sp">الخصومات<small id="dscnt"></small></h2>${canEdit("disc")?`<button type="button" class="btn cta" id="dsnew">خصم جديد</button>`:""}</div>
  <div class="lk-hint">الخصم بينزل لوحده على بيع الكاشير طول مدته. لو فيه أكتر من خصم، الأكبر بس هو اللي بيتحسب.</div><div id="dsl" aria-live="polite">${lkLoad()}</div></div>`;
  if($("#dsnew"))$("#dsnew").onclick=dsForm;
  dsLoad();
}
async function dsLoad(){
  const seq=++dsSeq,host=$("#dsl");
  const {data,error}=await Promise.resolve(sb.rpc("app_disc_list")).catch(e=>({error:e}));
  if(seq!==dsSeq||!host||!host.isConnected)return;
  if(error){lkFail(host,noFn(error)?"صفحة الخصومات لسه محتاجة تحديث القاعدة.":error.message,dsLoad);return}
  dsList=data||[];host.className="";
  const of=(...sts)=>dsList.filter(d=>sts.includes(d.state)),sec=(t,l,cls="")=>l.length?`<h3>${t}<small>${num(l.length)}</small></h3><div class="ds-list ${cls}">${l.map(dsCard).join("")}</div>`:"";
  const now=of("active");
  $("#dscnt").textContent=now.length?lkCount(now.length,"خصم واحد شغال","خصمين شغالين","خصومات شغالة","خصم شغال")+" دلوقتي":"";
  host.innerHTML=(now.length?sec("الساري دلوقتي",now):lkEmpty("exp","مفيش خصم شغال دلوقتي","البيع ماشي بالأسعار الأصلية.",canEdit("disc")?`<button type="button" class="btn" data-dsnew>خصم جديد</button>`:""))+sec("الجاي",of("scheduled"))+sec("اللي خلص",of("ended","stopped"),"old");
  if(host.querySelector("[data-dsnew]"))host.querySelector("[data-dsnew]").onclick=dsForm;
  host.querySelectorAll("[data-stop]").forEach(b=>b.onclick=()=>dsStop(dsList.find(d=>d.id===b.dataset.stop)));
}
function dsCard(d){
  const [st,cls]=DS_ST[d.state]||[d.state,""],names=d.users.map(u=>u.name||"موظف").join("، ");
  const fact=(icon,t,v)=>`<div>${icon}<dt class="lk-sr">${t}</dt><dd>${v}</dd></div>`,old=d.state==="ended"||d.state==="stopped";
  const facts=`<dl>${fact(ic.pin,"الفروع",esc(dsPlace(d)))}${fact(ic.users,"الموظفين",names?esc(names):"كل الموظفين")}
    ${fact(ic.log,"المدة",`<span>من ${dsWhen(d.starts_at)}</span> <span>لحد ${dsEnd(d.ends_at)}</span>`)}
    ${d.bills>0?fact(ic.rep,"اتحسب على",`<b>${num(d.bills)} فاتورة · ${money2(d.amount)}</b>`):""}</dl>
    <div class="ds-by">عمله ${esc(d.created_by||"—")} · ${dsWhen(d.created_at)}${d.stopped_at?`<br>وقفه ${esc(d.stopped_by||"—")} · ${dsWhen(d.stopped_at)}`:""}</div>`;
  if(old)return `<details class="ds-card old ${d.state}"><summary><b class="ds-pct">${pTxt(d.percent)}</b><span class="ds-nm"><b>${esc(d.note||dsPlace(d))}</b><small>${dsEnd(d.ends_at)}</small></span><span class="tag ${cls}">${st}</span></summary>${facts}${d.can_stop?`<button type="button" class="chip lk-no" data-stop="${esc(d.id)}">إيقاف الخصم</button>`:""}</details>`;
  return `<article class="card ds-card ${d.state}"><div class="ds-cpn"><b class="ds-pct">${pTxt(d.percent)}</b><span class="tag ${cls}">${st}</span></div><div class="ds-body">${d.note?`<b class="ds-note">${esc(d.note)}</b>`:""}${facts}
    ${d.can_stop?`<button type="button" class="chip lk-no" data-stop="${esc(d.id)}">إيقاف الخصم</button>`:""}</div></article>`;
}
function dsStop(d){
  ppSheetOpen("إيقاف الخصم",`<h2>توقف خصم ${pTxt(d.percent)}؟</h2><div>${esc(dsPlace(d))}${d.note?" · "+esc(d.note):""}</div><div class="muted">${d.state==="active"?"الفواتير الجاية هتتباع من غيره على طول. اللي اتباع بيه مش هيتغيّر.":"مش هيبدأ في ميعاده."} الخصم اللي اتوقف ما بيرجعش، بس تقدر تعمل واحد جديد.</div>
  <div class="row pp-actions"><button type="button" class="btn ghost" data-x>رجوع</button><button type="button" class="btn sp ds-stop" id="ppok">أيوه، وقفه</button></div>`);
  ppBusy($("#ppok"),async()=>{await ppRpc("app_disc_stop",{p_id:d.id});closeSheet();toast("الخصم اتوقف");loadDisc();if($("#dsroot"))dsLoad()});
}

/* ---------- خصم جديد ---------- */
async function dsForm(){
  try{await need("names")}catch(e){toast(e.message,true);return}
  if(!$("#dsroot")||$(".sheet"))return;
  const today=cairoDay(0),mine=myLocs(),all=dsAll();
  /* sure: النسبة الكبيرة اللي اتأكد عليها · req: رقم المحاولة، وبيتغيّر مع أي تعديل */
  const f={pct:"",locs:mine.length===1&&!all?[mine[0].id]:[],who:"all",users:new Set(),per:"0",from:today,to:today,note:"",sure:0,req:uid()};
  const chip=(k,v,t,on)=>`<button type="button" class="chip ${on?"on":""}" aria-pressed="${on}" data-${k}="${esc(v)}">${esc(t)}</button>`;
  ppSheetOpen("خصم جديد",`<h2>خصم جديد</h2><div class="pp-form ds-form">
  <div role="group" aria-label="نسبة الخصم"><b>النسبة</b><div class="ds-row" id="dsp"></div></div>
  <div role="group" aria-label="الفروع"><b>الفروع</b><div class="ds-row" id="dslc"></div></div>
  <div role="group" aria-label="الموظفين"><b>الموظفين</b><div class="ds-row" id="dsw"></div><div id="dsu"></div></div>
  <div role="group" aria-label="المدة"><b>المدة</b><div class="ds-row" id="dst"></div><div class="ds-dates" id="dsd"></div></div>
  <label>اسم الخصم أو ملاحظة (اختياري، وبتظهر في فاتورة العميل)<input type="text" id="dsn" maxlength="120" autocomplete="off" placeholder="خصم الجمعة"></label></div>
  <div class="ds-sum" id="dssum" aria-live="polite"></div>${ppButtons("شغّل الخصم")}`);
  $("#dsp").innerHTML=[3,5,10].map(v=>chip("p",v,pTxt(v),false)).join("")+`<label class="ds-free"><input type="number" id="dspi" min="0" max="100" step="any" inputmode="decimal" placeholder="رقم تاني" aria-label="نسبة تانية"><span>%</span></label>`;
  const pct=()=>Number(f.pct),okPct=()=>pct()>0&&pct()<=100&&Math.abs(pct()*100-Math.round(pct()*100))<1e-6;
  const sum=()=>{
    const s=$("#dssum"),p=pct(),people=f.who==="some"?S.names.filter(n=>f.users.has(n.user_id)).map(n=>n.name).join("، "):"كل الموظفين";
    const per=f.per==="0"?"من دلوقتي لآخر النهارده":f.per==="1"?"من دلوقتي لآخر بكرة":f.from&&f.to?`من ${ppDay(f.from)} لآخر ${ppDay(f.to)}`:"";
    const place=f.locs.length?f.locs.includes("*")?"كل الفروع":f.locs.map(locShort).join("، "):f.who==="some"?"كل فروعك":"";
    if(!okPct()||!place||!people||!per){s.innerHTML="";return}
    s.innerHTML=f.sure===p?`<div class="ds-warn" role="alert"><b>متأكد من ${pTxt(p)}؟</b> ده خصم كبير. فاتورة بـ ${money2(1000)} هتتباع بـ <b>${money2(1000-p*10)}</b></div>`:`<b>خصم ${pTxt(p)}</b> · ${esc(place)} · ${esc(people)} · ${esc(per)}`;
  };
  /* أي تعديل بيلغي التأكيد القديم، وبيبقى طلب جديد */
  const touch=()=>{f.sure=0;f.req=uid();$("#ppok").textContent="شغّل الخصم";$("#ppok").classList.remove("ds-stop");sum()};
  const wire=(id,k,fn)=>$(id).querySelectorAll(`[data-${k}]`).forEach(b=>b.onclick=()=>{fn(b.dataset[k]);paint();touch();const g=$(id).querySelector(`[data-${k}="${CSS.escape(b.dataset[k])}"]`);if(g)g.focus()});
  const onPct=()=>$("#dsp").querySelectorAll("[data-p]").forEach(b=>{const on=f.pct!==""&&+b.dataset.p===pct();b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)});
  const paint=()=>{
    onPct();
    $("#dslc").innerHTML=(all?chip("l","*","كل الفروع",f.locs.includes("*")):"")+mine.map(l=>chip("l",l.id,locShort(l.id),f.locs.includes(l.id))).join("");
    $("#dsw").innerHTML=chip("w","all","كل الموظفين",f.who==="all")+chip("w","some","موظفين معينين",f.who==="some");
    $("#dsu").innerHTML=f.who==="some"?`<div class="ds-people">${S.names.map(n=>`<label class="pp-check"><input type="checkbox" value="${esc(n.user_id)}" ${f.users.has(n.user_id)?"checked":""}><span>${esc(n.name)}${n.location_id?` <span class="muted">${esc(locShort(n.location_id))}</span>`:""}</span></label>`).join("")||`<div class="muted">مفيش موظفين</div>`}</div>`:"";
    $("#dst").innerHTML=chip("t","0","النهارده",f.per==="0")+chip("t","1","اليومين دول",f.per==="1")+chip("t","x","من / إلى",f.per==="x");
    $("#dsd").innerHTML=f.per==="x"?`<label>من<input type="date" id="dsf" min="${today}" value="${f.from}"></label><label>لآخر يوم<input type="date" id="dse" min="${f.from||today}" value="${f.to}"></label>`:"";
    wire("#dslc","l",v=>{f.locs=v==="*"?(f.locs.includes("*")?[]:["*"]):f.locs.includes(v)?f.locs.filter(x=>x!==v):[...f.locs.filter(x=>x!=="*"),v]});
    wire("#dsw","w",v=>{f.who=v});wire("#dst","t",v=>{f.per=v});
    $("#dsu").querySelectorAll("input").forEach(i=>i.onchange=()=>{i.checked?f.users.add(i.value):f.users.delete(i.value);touch()});
    if($("#dsf")){$("#dsf").onchange=e=>{f.from=e.target.value;if(f.to<f.from)f.to=$("#dse").value=f.from;$("#dse").min=f.from||today;touch()};$("#dse").onchange=e=>{f.to=e.target.value;touch()}}
  };
  $("#dsp").querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{f.pct=b.dataset.p;$("#dspi").value="";onPct();touch()});
  $("#dspi").oninput=e=>{f.pct=e.target.value;onPct();touch()};
  $("#dsn").oninput=e=>{f.note=e.target.value;touch()};
  paint();
  ppBusy($("#ppok"),async()=>{
    const bad=(m,id)=>{toast(m,true);if(id)$(id).focus()};
    if(!okPct())return bad(f.pct===""?"اختار نسبة الخصم":"النسبة لازم تكون أكبر من 0 ولحد 100","#dspi");
    if(!f.locs.length&&f.who==="all")return bad("اختار الفرع");
    if(f.who==="some"&&!f.users.size)return bad("اختار الموظفين");
    if(f.per==="x"){
      if(!f.from||!f.to)return bad("اختار التاريخ");
      if(f.from<today)return bad("البداية لازم تكون من النهارده وطالع","#dsf");
      if(f.to<f.from)return bad("نهاية الخصم لازم تكون بعد بدايته","#dse");
    }
    if(pct()>DS_BIG&&f.sure!==pct()){
      f.sure=pct();sum();$("#ppok").textContent=`أيوه، شغّل خصم ${pTxt(f.sure)}`;$("#ppok").classList.add("ds-stop");
      $("#dssum").scrollIntoView({block:"nearest"});return;
    }
    /* بداية النهارده = دلوقتي. نهاية فاضية = آخر يوم البداية */
    await ppRpc("app_disc_create",{p_percent:pct(),p_locs:f.locs.length?f.locs:null,p_users:f.who==="some"?[...f.users]:null,
      p_from:f.per==="x"&&f.from!==today?f.from:null,p_to:f.per==="0"?null:f.per==="1"?cairoDay(-1):f.to,p_note:f.note.trim()||null,p_request:f.req});
    closeSheet();toast("الخصم اتسجل");loadDisc();if($("#dsroot"))dsLoad();
  });
}
