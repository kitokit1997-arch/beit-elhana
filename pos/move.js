/* ---------- lines editor (issue / receive) ---------- */
function lineEditor(host,state,from){
  const draw=()=>{
    host.innerHTML=`<div class="search"><input type="search" id="lq" placeholder="اكتب الكود أو الاسم عشان تضيف صنف" autocomplete="off"></div><div id="sug"></div>
    <div id="lines">${[...state.lines].map(([id,q])=>{const p=S.byId.get(id);return `<div class="line">${picOf(p)?`<img src="${IMG_BASE}${esc(picOf(p))}.webp" alt="">`:""}<div class="nm">${esc(p.name)} <span class="muted">${esc(p.size_label||"")} · ${esc(p.code)}</span>${from?`<div class="muted">المتاح: ${qtxt(from(),id)}</div>`:""}</div><div class="step"><button data-m="${id}">−</button><input type="number" min="1" value="${q}" data-i="${id}"><button data-p="${id}">+</button></div><button class="chip" data-d="${id}">حذف</button></div>`}).join("")||`<div class="muted" style="padding:14px 0">لسه ما أضفتش أصناف</div>`}</div>`;
    const lq=$("#lq");lq.value=state.q||"";
    const sug=()=>{const q=lq.value;state.q=q;const src=state.pool?state.pool():S.prods;const nn=norm(q);const ex=(isDigits(nn)?src.find(p=>p.code===nn.padStart(3,"0")):null)||null;const l=q?(ex?[ex]:src.filter(p=>matchP(p,q)).slice(0,6)):[];
      $("#sug").innerHTML=l.map(p=>`<button class="line" style="width:100%;background:#fff;border:0;border-bottom:1px solid var(--line);text-align:right" data-a="${p.id}">${picOf(p)?`<img src="${IMG_BASE}${esc(picOf(p))}.webp" alt="">`:""}<div class="nm">${esc(p.name)} <span class="muted">${esc(p.size_label||"")}</span></div><span class="tag">${esc(p.code)}</span></button>`).join("");
      $("#sug").querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>{add(b.dataset.a)})};
    const add=id=>{state.lines.set(id,(state.lines.get(id)||0)+1);state.q="";draw()};
    lq.oninput=sug;lq.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();const src=state.pool?state.pool():S.prods;const nn=norm(lq.value);const ex=isDigits(nn)?src.find(p=>p.code===nn.padStart(3,"0")):null;const h=src.filter(p=>matchP(p,lq.value));const p=ex||(h.length===1?h[0]:null);if(p)add(p.id)}};
    if(state.q)sug();
    host.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{state.lines.set(b.dataset.p,state.lines.get(b.dataset.p)+1);draw()});
    host.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{const q=state.lines.get(b.dataset.m)-1;q<=0?state.lines.delete(b.dataset.m):state.lines.set(b.dataset.m,q);draw()});
    host.querySelectorAll("[data-d]").forEach(b=>b.onclick=()=>{state.lines.delete(b.dataset.d);draw()});
    host.querySelectorAll("input[data-i]").forEach(i=>i.onchange=()=>{const v=parseInt(i.value,10);v>0?state.lines.set(i.dataset.i,v):state.lines.delete(i.dataset.i);draw()});
  };draw();
}
const issueState={lines:new Map(),q:"",from:"main",to:"",note:""};
function vIssue(){
  const mgr=S.me.role==="manager";
  if(!mgr)issueState.from=S.me.location_id;
  const fromOpts=S.locs;
  $("#main").innerHTML=`<h2>إذن صرف</h2><div class="card"><div class="row" style="flex-wrap:wrap"><label class="sp">من${mgr?`<select id="from">${fromOpts.map(l=>`<option value="${l.id}" ${l.id===issueState.from?"selected":""}>${esc(l.name)}</option>`).join("")}</select>`:`<div><b>${esc(locName(issueState.from))}</b></div>`}</label>
  <label class="sp">إلى<select id="to"><option value="">اختار الفرع</option>${S.locs.filter(l=>l.id!==issueState.from).map(l=>`<option value="${l.id}" ${l.id===issueState.to?"selected":""}>${esc(l.name)}</option>`).join("")}</select></label></div>
  <div id="ed" style="margin-top:8px"></div><input type="text" id="nt" placeholder="ملاحظة (اختياري)" value="${esc(issueState.note)}" style="margin:10px 0"><button class="btn cta" id="go" style="width:100%">تأكيد الإذن</button></div>
  <h2 style="margin-top:22px">آخر الأذونات</h2><div id="hist" class="table-wrap"></div>`;
  if($("#from"))$("#from").onchange=e=>{issueState.from=e.target.value;if(issueState.to===issueState.from)issueState.to="";vIssue()};
  $("#to").onchange=e=>issueState.to=e.target.value;
  $("#nt").oninput=e=>issueState.note=e.target.value;
  lineEditor($("#ed"),issueState,()=>issueState.from);
  $("#go").onclick=async e=>{
    if(!issueState.to){toast("اختار الفرع اللي هتصرف له",true);return}
    if(!issueState.lines.size){toast("ضيف أصناف الأول",true);return}
    e.target.disabled=true;
    const items=[...issueState.lines].map(([product_id,qty])=>({product_id,qty}));
    issueState.req=issueState.req||uid();
    const {error}=await sb.rpc("app_issue",{p_from:issueState.from,p_to:issueState.to,p_items:items,p_note:issueState.note||null,p_request:issueState.req});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    issueState.req=null;issueState.lines=new Map();issueState.note="";await refreshStock();toast("اتسجل الإذن: الرصيد نقص من "+locName(issueState.from)+" وزاد عند "+locName(issueState.to));issueState.to="";vIssue()};
  loadTransfers();
}
async function loadTransfers(){
  const {data,error}=await sb.from("transfers").select("id,from_location,to_location,note,created_at,transfer_items(qty,product_id)").order("created_at",{ascending:false}).limit(15);
  if(error||!$("#hist"))return;
  $("#hist").innerHTML=`<table><thead><tr><th>الوقت</th><th>من</th><th>إلى</th><th class="l">الأصناف</th></tr></thead><tbody>${data.map(t=>`<tr><td>${esc(new Date(t.created_at).toLocaleString("ar-EG",{dateStyle:"short",timeStyle:"short",timeZone:"Africa/Cairo"}))}</td><td>${esc(locName(t.from_location))}</td><td>${esc(locName(t.to_location))}</td><td class="l">${t.transfer_items.map(i=>`${esc(S.byId.get(i.product_id)?.name||"")} ${esc(S.byId.get(i.product_id)?.size_label||"")} × ${num(i.qty)}`).join("، ")}</td></tr>`).join("")||`<tr><td colspan="4" class="muted">لسه مفيش أذونات</td></tr>`}</tbody></table>`;
}
const recvState={lines:new Map(),q:"",loc:"main",note:"",sup:"",allItems:false,pool:null};
function vRecv(){
  const mgr=S.me.role==="manager";if(!mgr)recvState.loc=S.me.location_id;
  const sups=S.sups||[];
  $("#main").innerHTML=`<h2>استلام بضاعة</h2><div class="card">
  <div class="row" style="flex-wrap:wrap">
    <label class="sp">المكان${mgr?`<select id="rl">${S.locs.map(l=>`<option value="${l.id}" ${l.id===recvState.loc?"selected":""}>${esc(l.name)}</option>`).join("")}</select>`:`<div><b>${esc(locName(recvState.loc))}</b></div>`}</label>
    <label class="sp">المورد<select id="rs"><option value="">بدون مورد</option>${sups.map(x=>`<option value="${x.id}" ${x.id===recvState.sup?"selected":""}>${esc(x.name)}</option>`).join("")}</select></label>
  </div>
  ${recvState.sup?`<div class="row" style="margin-top:8px"><span class="muted sp">${recvState.allItems?"كل الأصناف":"أصناف المورد بس"} · ${(S.supItems||[]).filter(x=>x.supplier_id===recvState.sup).length} صنف</span><button class="chip" id="allt">${recvState.allItems?"اعرض أصناف المورد":"اعرض كل الأصناف"}</button></div>`:""}
  <div id="ed" style="margin-top:8px"></div><input type="text" id="nt" placeholder="ملاحظة، مثلا رقم الفاتورة" value="${esc(recvState.note)}" style="margin:10px 0"><button class="btn cta" id="go" style="width:100%">تأكيد الاستلام</button></div>`;
  if($("#rl"))$("#rl").onchange=e=>{recvState.loc=e.target.value};
  if($("#rs"))$("#rs").onchange=e=>{recvState.sup=e.target.value;vRecv()};
  if($("#allt"))$("#allt").onclick=()=>{recvState.allItems=!recvState.allItems;vRecv()};
  $("#nt").oninput=e=>recvState.note=e.target.value;
  recvState.pool=()=>{
    if(!recvState.sup)return S.prods;
    const ids=new Set((S.supItems||[]).filter(x=>x.supplier_id===recvState.sup).map(x=>x.product_id));
    if(recvState.allItems)return S.prods;
    const l=S.prods.filter(p=>ids.has(p.id));
    return l.length?l:S.prods;
  };
  lineEditor($("#ed"),recvState,null);
  $("#go").onclick=async e=>{if(!recvState.lines.size){toast("ضيف أصناف الأول",true);return}e.target.disabled=true;
    const items=[...recvState.lines].map(([product_id,qty])=>({product_id,qty}));
    const supName=(S.sups||[]).find(x=>x.id===recvState.sup);
    const note=[recvState.note||"",supName?"المورد: "+supName.name:""].filter(Boolean).join(" · ")||null;
    const {error}=await sb.rpc("app_receive",{p_location:recvState.loc,p_items:items,p_note:note});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    recvState.lines=new Map();recvState.note="";await refreshStock();toast("اتضافت للمخزون");vRecv()};
}
const vreq={issue:{lines:new Map(),q:"",cat:"",other:"",note:"",req:null},
             receive:{lines:new Map(),q:"",cat:"",note:"",req:null,sup:"",supId:"",allItems:false,pool:null}};
function vpick(host,st,loc){
  host.innerHTML=`<div id="pv_sel"></div><div class="search"><input type="search" id="pq" placeholder="دوّر بالكود أو الاسم، أو اختار من القايمة" autocomplete="off"></div><div class="chips" id="pv_cat"></div><div id="pv_f"></div><div class="muted" id="pv_cnt" style="margin:6px 0"></div><div id="pv_list" style="max-height:44vh;overflow:auto"></div>`;
  const renderSel=()=>{
    const l=[...st.lines];
    $("#pv_sel").innerHTML=l.length?`<div class="card" style="margin-bottom:10px"><div class="muted">اللي اخترته</div>${l.map(([id,q])=>{const p=S.byId.get(id)||{};return `<div class="line"><div class="nm">${esc(p.name||"")}<div class="muted">${esc(p.size_label||"")} · ${esc(p.code||"")}</div></div><div class="step"><button data-m="${id}">−</button><input type="number" min="1" value="${q}" data-i="${id}"><button data-p="${id}">+</button></div></div>`}).join("")}</div>`:"";
  };
  const renderList=()=>{
    const src=st.pool?st.pool():S.prods;
    const all=src.filter(p=>!isBundle(p.id)&&(!st.cat||p.category===st.cat)&&matchP(p,st.q||"")&&stkMatch(loc,p.id,st.av==="in"?"":st.av)&&(st.av!=="in"||getQty(loc,p.id)>0));
    const list=all.slice(0,80);
    $("#pv_cat").innerHTML=plainChips().map(([v,t])=>`<button class="chip ${st.cat===v?"on":""}" data-c="${esc(v)}">${esc(t)}</button>`).join("");
    $("#pv_cnt").textContent=all.length?num(all.length)+" صنف"+(all.length>80?" — الأول ٨٠، دوّر عشان تلاقي الباقي":""):"";
    $("#pv_list").innerHTML=list.map(p=>{const q=st.lines.get(p.id)||0;const have=hasRow(loc,p.id)?getQty(loc,p.id):null;return `<button class="wpick ${q?"on":""}" data-add="${p.id}"><span class="wcode">${esc(p.code)}</span><span class="wmain"><span class="wname">${esc(p.name)}</span><span class="wsize">${esc(p.size_label||"")} · المتاح ${have===null?"—":num(have)}</span></span><span class="wprice">${p.price==null?"—":money(p.price)}</span><span class="wadd">${q?"×"+num(q):"+"}</span></button>`}).join("")||`<div class="muted" style="padding:12px">مفيش صنف بالاسم ده</div>`;
  };
  $("#pq").value=st.q||"";
  fbar($("#pv_f"),st,[{k:"av",opts:[["","كل الأرصدة"],["in","المتوفر بس"],["low","قرب يخلص"],["zero","خلص"]]}],renderList);
  host.onclick=e=>{
    const a=e.target.closest("[data-add]"),pl=e.target.closest("[data-p]"),mi=e.target.closest("[data-m]"),ch=e.target.closest("[data-c]");
    if(a){const id=a.dataset.add;st.lines.set(id,(st.lines.get(id)||0)+1);st.req=null;renderSel();renderList();}
    else if(pl){st.lines.set(pl.dataset.p,st.lines.get(pl.dataset.p)+1);st.req=null;renderSel();renderList();}
    else if(mi){const id=mi.dataset.m,q=(st.lines.get(id)||0)-1;q<=0?st.lines.delete(id):st.lines.set(id,q);st.req=null;renderSel();renderList();}
    else if(ch){st.cat=ch.dataset.c;renderList();}
  };
  host.oninput=e=>{
    if(e.target.id==="pq"){st.q=e.target.value;renderList();return}
    if(e.target.dataset&&e.target.dataset.i){const v=parseInt(e.target.value,10);v>0?st.lines.set(e.target.dataset.i,v):st.lines.delete(e.target.dataset.i);renderSel();}
  };
  renderSel();renderList();
}
const VSTATUS={posted:["اتنفذ","in"],reversed:["معكوس",""],pending:["مستني",""],approved:["اتوافق","in"],rejected:["مرفوض",""]};
async function vVoucher(kind){
  const st=vreq[kind],isIssue=kind==="issue",mgr=S.me.role==="manager";
  if(mgr&&!st.loc)st.loc="main";
  const loc=mgr?st.loc:S.loc;
  $("#main").innerHTML=`<h2>${isIssue?"إذن صرف":"إذن استلام"}</h2><div class="card">
   <div class="muted" style="margin-bottom:8px">${isIssue?"خروج أصناف من "+esc(locShort(loc))+" لجهة تانية. المخزون بيتخصم فوراً، والمدير بيوصله إشعار ويقدر يعكسه.":"دخول أصناف لمخزون "+esc(locShort(loc))+" من مورد. المخزون بيتزود فوراً، والمدير بيوصله إشعار ويقدر يعكسه."}</div>
   <div class="row" style="flex-wrap:wrap;gap:8px">
   ${mgr?`<label class="sp">${isIssue?"من":"المكان"}<select id="loc">${S.locs.map(l=>`<option value="${l.id}" ${st.loc===l.id?"selected":""}>${esc(locShort(l.id))}</option>`).join("")}</select></label>`:""}
   ${isIssue?`<label class="sp">الجهة المستلمة<select id="to"><option value="">اختار</option>${S.locs.filter(l=>l.id!==loc).map(l=>`<option value="${l.id}" ${st.other===l.id?"selected":""}>${esc(locShort(l.id))}</option>`).join("")}</select></label>`:""}
   </div>
   ${isIssue?"":`<div class="row" style="flex-wrap:wrap;gap:8px;margin-top:8px"><label class="sp">المورد<select id="supId"><option value="">بدون مورد</option>${(S.sups||[]).map(x=>`<option value="${x.id}" ${st.supId===x.id?"selected":""}>${esc(x.name)}</option>`).join("")}</select></label>${st.supId?`<button class="chip" id="allt" style="align-self:flex-end">${st.allItems?"أصناف المورد بس":"كل الأصناف"}</button>`:""}</div>
   ${st.supId?"":`<label style="margin-top:8px">أو اكتب اسم مورد مش متسجل<input type="text" id="sup" placeholder="اسم المورد" value="${esc(st.sup||"")}"></label>`}`}
   <div id="ed" style="margin-top:10px"></div>
   <input type="text" id="nt" placeholder="ملاحظة (اختياري)" value="${esc(st.note)}" style="margin:10px 0">
   <button class="btn cta" id="go" style="width:100%">${isIssue?"تسجيل الإذن وخصم المخزون":"تسجيل الإذن وإضافة المخزون"}</button></div>
   <h2 style="margin-top:22px">آخر الأذونات</h2><div id="hist" class="table-wrap"><div class="muted">جاري التحميل...</div></div>`;
  if($("#loc"))$("#loc").onchange=e=>{st.loc=e.target.value;st.req=null;if(st.other===st.loc)st.other="";vVoucher(kind)};
  if($("#to"))$("#to").onchange=e=>{st.other=e.target.value;st.req=null};
  if($("#sup"))$("#sup").oninput=e=>{st.sup=e.target.value;st.req=null};
  if($("#supId"))$("#supId").onchange=e=>{st.supId=e.target.value;st.sup="";st.req=null;vVoucher(kind)};
  if($("#allt"))$("#allt").onclick=()=>{st.allItems=!st.allItems;vVoucher(kind)};
  st.pool=()=>{
    if(kind!=="receive"||!st.supId||st.allItems)return S.prods;
    const ids=new Set((S.supItems||[]).filter(x=>x.supplier_id===st.supId).map(x=>x.product_id));
    const l=S.prods.filter(p=>ids.has(p.id));
    return l.length?l:S.prods;
  };
  $("#nt").oninput=e=>{st.note=e.target.value;st.req=null};
  vpick($("#ed"),st,loc);
  const supName=()=>{const x=(S.sups||[]).find(y=>y.id===st.supId);return x?x.name:(st.sup||null)};
  $("#go").onclick=async e=>{
    if(isIssue&&!st.other){toast("اختار الجهة المستلمة",true);return}
    if(!st.lines.size){toast("اختار أصناف من القايمة الأول",true);return}
    e.target.disabled=true;
    const items=[...st.lines].map(([product_id,qty])=>({product_id,qty}));
    st.req=st.req||uid();
    const {error}=mgr
      ? await sb.rpc("app_voucher_post_at",{p_kind:kind,p_location:loc,p_other:isIssue?st.other:null,p_items:items,p_note:st.note||null,p_request:st.req,p_supplier:isIssue?null:supName()})
      : await sb.rpc("app_voucher_post",{p_kind:kind,p_items:items,p_note:st.note||null,p_other:isIssue?st.other:null,p_request:st.req,p_supplier:isIssue?null:supName()});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    st.lines.clear();st.note="";st.req=null;if(isIssue)st.other="";else{st.sup="";st.supId="";st.allItems=false}
    await refreshStock();
    toast(isIssue?"اتسجل الإذن واتخصم المخزون، والمدير اتبعتله إشعار":"اتسجل الإذن واتزود المخزون، والمدير اتبعتله إشعار");
    vVoucher(kind);
  };
  try{
    const vq=await rows(sb.from("voucher_requests").select("*").order("created_at",{ascending:false}).limit(20));
    const ids=vq.map(v=>v.id);
    const its=ids.length?await rows(sb.from("voucher_request_items").select("*").in("request_id",ids)):[];
    const byId=new Map();its.forEach(i=>{const a=byId.get(i.request_id)||[];a.push(i);byId.set(i.request_id,a)});
    $("#hist").innerHTML=`<table class="vt"><thead><tr><th>الوقت</th><th>النوع</th><th class="l">الأصناف</th><th>الحالة</th></tr></thead><tbody>${vq.map(v=>{const l=byId.get(v.id)||[];const nm=l.map(i=>{const p=S.byId.get(i.product_id);return (p?esc(p.name):"؟")+" ×"+num(i.qty)}).join(" · ");const s=VSTATUS[v.status]||[v.status,""];return `<tr><td>${esc(qDate(v.created_at))}</td><td>${v.kind==="issue"?"صرف":"استلام"}</td><td class="l">${nm||"—"}<div class="muted">${esc(v.note||"")}${v.supplier?" · مورد: "+esc(v.supplier):""}${v.from_location?" · من "+esc(locShort(v.from_location)):""}${v.to_location?" · إلى "+esc(locShort(v.to_location)):""}</div></td><td><span class="tag ${s[1]}">${esc(s[0])}</span></td></tr>`}).join("")||`<tr><td colspan="4" class="muted">لسه مفيش أذونات</td></tr>`}</tbody></table>`;
  }catch(e){$("#hist").innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}
const retF={loc:"",per:"",pay:""};
async function vReturn(){
  if(S.me.role!=="manager" && S.settings.get("returns_actor")!=="staff_review"){$("#main").innerHTML=`<h2>مرتجع</h2><div class="card muted">المرتجع للمدير بس دلوقتي.</div>`;return}
  $("#main").innerHTML=`<h2>مرتجع</h2><div class="muted" style="margin-bottom:8px">اختار الفاتورة وحدد الكميات الراجعة. المخزون بيرجع، والفلوس بتترد بنفس طريقة الدفع اللي اتدفعت بيها.</div><div id="rtf"></div><div id="list" class="table-wrap"><div class="muted">جاري التحميل...</div></div>`;
  try{
    fbar($("#rtf"),retF,[...(S.me.role==="manager"?[{k:"loc",opts:locOpts()}]:[]),{k:"per",opts:PERIOD},{k:"pay",opts:[["","كل طرق الدفع"],...Object.entries(PAY)]}],()=>vReturn());
    let sq=sb.from("sales").select("*").order("created_at",{ascending:false}).limit(retF.loc||retF.per||retF.pay?100:30);
    if(retF.loc)sq=sq.eq("location_id",retF.loc);if(retF.pay)sq=sq.eq("pay_method",retF.pay);
    const sales=await rows(byPeriod(sq,"created_at",retF.per));
    $("#list").innerHTML=`<table class="vt"><thead><tr><th>الفاتورة</th><th>الإجمالي</th><th></th></tr></thead><tbody>${sales.map(s=>`<tr><td class="l">${esc(qDate(s.created_at))}<div class="muted">${esc(locShort(s.location_id))} · ${esc(PAY[s.pay_method]||"—")}</div></td><td class="nw">${money(s.total)}</td><td><button class="chip" data-sale="${s.id}">مرتجع</button></td></tr>`).join("")||`<tr><td colspan="3" class="muted">مفيش فواتير مطابقة</td></tr>`}</tbody></table>`;
    document.querySelectorAll("[data-sale]").forEach(b=>b.onclick=()=>openReturn(b.dataset.sale));
  }catch(e){$("#list").innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}
async function openReturn(saleId){
  const s=(await rows(sb.from("sales").select("*").eq("id",saleId)))[0];
  if(!s){toast("الفاتورة مش موجودة",true);return}
  const items=await rows(sb.from("sale_items").select("*").eq("sale_id",saleId));
  const rr=await rows(sb.from("returns").select("*").eq("sale_id",saleId));
  const posted=rr.filter(r=>r.status==="posted").map(r=>r.id);
  const rits=posted.length?await rows(sb.from("return_items").select("*").in("return_id",posted)):[];
  const done=new Map();rits.forEach(i=>done.set(i.product_id,(done.get(i.product_id)||0)+i.qty));
  const lines=new Map();let req=uid();
  const total=()=>[...lines].reduce((a,[id,q])=>a+q*(((items.find(i=>i.product_id===id)||{}).price)||0),0);
  const draw=()=>{
    closeSheet();
    document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box"><h2>مرتجع على فاتورة ${money2(s.total)}</h2>
      <div class="muted">${esc(qDate(s.created_at))} · ${esc(locShort(s.location_id))} · ${esc(PAY[s.pay_method]||"—")}</div>
      ${items.map(i=>{const p=S.byId.get(i.product_id)||{};const rem=i.qty-(done.get(i.product_id)||0);const q=lines.get(i.product_id)||0;return `<div class="line"><div class="nm">${esc(p.name||"؟")}<div class="muted">${esc(p.size_label||"")} · ${money2(i.price)} · المتاح ${num(rem)}</div></div>${rem<=0?`<span class="tag in">اترد</span>`:`<div class="step"><button data-m="${i.product_id}">−</button><b>${num(q)}</b><button data-p="${i.product_id}">+</button></div>`}</div>`}).join("")}
      <input type="text" id="nt" placeholder="سبب المرتجع (اختياري)" style="margin:10px 0">
      <div class="row" style="margin-top:8px"><b class="sp" style="font-size:18px">المبلغ المسترد ${money2(total())}</b></div><div class="row" style="margin-top:10px"><button class="btn ghost" id="cc">رجوع</button><button class="btn cta" id="ok">تأكيد المرتجع</button></div>
      <div class="muted" style="margin-top:8px">الفلوس بتترد ${esc(PAY[s.pay_method]||"بنفس طريقة الدفع")}، والمخزون بيرجع للمكان.</div></div></div>`);
    const sh=$("#sh");sh.onclick=e=>{if(e.target===sh)closeSheet()};
    $("#cc").onclick=closeSheet;
    sh.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{const id=b.dataset.p;const it=items.find(i=>i.product_id===id);const rem=it.qty-(done.get(id)||0);const q=lines.get(id)||0;req=uid();if(q<rem)lines.set(id,q+1);else toast("ده كل المتاح",true);draw()});
    sh.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{const id=b.dataset.m;const q=(lines.get(id)||0)-1;req=uid();q<=0?lines.delete(id):lines.set(id,q);draw()});
    $("#ok").onclick=async e=>{
      if(!lines.size){toast("حدد كمية الأول",true);return}
      e.target.disabled=true;
      const pl=[...lines].map(([product_id,qty])=>({product_id,qty}));
      const {error}=await sb.rpc("app_return_add",{p_sale:saleId,p_items:pl,p_note:(($("#nt")||{}).value||null),p_request:req});
      if(error){toast(error.message,true);e.target.disabled=false;return}
      closeSheet();await refreshStock();toast("اتسجل المرتجع ورجعت الكمية للمخزون");vReturn();
    };
  };
  draw();
}
async function vReview(){
  $("#main").innerHTML=`<h2>المراجعة</h2><div id="un" class="card"><div class="muted">جاري التحميل...</div></div>
  <h2 style="margin-top:18px">أذونات اتنفذت (تقدر تعكسها)</h2><div id="pend" class="table-wrap"><div class="muted">جاري التحميل...</div></div>
  <h2 style="margin-top:18px">آخر المرتجعات</h2><div id="rets" class="table-wrap"></div>
  <h2 style="margin-top:18px">آخر السحوبات</h2><div id="wds" class="table-wrap"></div>`;
  try{
    const ns=await rows(sb.from("notifications").select("*").order("created_at",{ascending:false}).limit(40));
    const unread=ns.filter(n=>!n.read_at).length;
    $("#un").innerHTML=`<div class="row"><div class="sp"><b style="font-size:20px">${unread?num(unread)+" إشعار جديد":"مفيش جديد"}</b><div class="muted">كل حركة من الموظفين بتوصل هنا أول ما تتحفظ.</div></div><button class="btn ghost" id="rd" ${unread?"":"disabled"}>علّم الكل مقروء</button></div>
      <div class="table-wrap" style="margin-top:10px"><table class="vt"><thead><tr><th>الوقت</th><th class="l">الإشعار</th></tr></thead><tbody>${ns.map(n=>`<tr><td>${esc(qDate(n.created_at))}</td><td class="l"><b>${esc(n.title)}</b>${n.read_at?"":` <span class="tag">جديد</span>`}<div class="muted">${esc(n.body||"")}${n.location_id?" · "+esc(locShort(n.location_id)):""}</div></td></tr>`).join("")||`<tr><td colspan="2" class="muted">مفيش إشعارات</td></tr>`}</tbody></table></div>`;
    if($("#rd"))$("#rd").onclick=async()=>{const {error}=await sb.rpc("app_notif_read",{p_ids:null});if(error){toast(error.message,true);return}vReview()};
    const pv=await rows(sb.from("voucher_requests").select("*").eq("status","posted").order("created_at",{ascending:false}).limit(10));
    const pids=pv.map(v=>v.id);
    const pits=pids.length?await rows(sb.from("voucher_request_items").select("*").in("request_id",pids)):[];
    const pby=new Map();pits.forEach(i=>{const a=pby.get(i.request_id)||[];a.push(i);pby.set(i.request_id,a)});
    $("#pend").innerHTML=`<table class="vt"><thead><tr><th>الوقت</th><th class="l">الإذن</th><th></th></tr></thead><tbody>${pv.map(v=>{const l=pby.get(v.id)||[];const nm=l.map(i=>{const p=S.byId.get(i.product_id);return (p?esc(p.name):"؟")+" ×"+num(i.qty)}).join(" · ");return `<tr><td>${esc(qDate(v.created_at))}</td><td class="l"><b>${v.kind==="issue"?"إذن صرف":"إذن استلام"}</b> · ${esc(v.employee||"")}<div class="muted">${nm}${v.from_location?" · من "+esc(locShort(v.from_location)):""}${v.to_location?" · إلى "+esc(locShort(v.to_location)):""}${v.supplier?" · مورد: "+esc(v.supplier):""}${v.note?" · "+esc(v.note):""}</div></td><td><button class="chip" data-rev="${v.id}">عكس الحركة</button></td></tr>`}).join("")||`<tr><td colspan="3" class="muted">مفيش أذونات اتنفذت</td></tr>`}</tbody></table>`;
    document.querySelectorAll("[data-rev]").forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      const {error}=await sb.rpc("app_voucher_reverse",{p_request:b.dataset.rev});
      if(error){toast(error.message,true);b.disabled=false;return}
      await refreshStock();toast("اتعكست الحركة ورجع المخزون زي ما كان");vReview();
    });
    const rt=await rows(sb.from("returns").select("*").order("created_at",{ascending:false}).limit(10));
    $("#rets").innerHTML=`<table class="vt"><thead><tr><th>الوقت</th><th>المكان</th><th>المبلغ</th><th>الدفع</th><th>الحالة</th></tr></thead><tbody>${rt.map(r=>`<tr><td>${esc(qDate(r.created_at))}</td><td>${esc(locShort(r.location_id))}</td><td class="nw">${money(r.total)}</td><td>${esc(PAY[r.pay_method]||"—")}</td><td>${r.status==="posted"?`<span class="tag">مسجل</span> <button class="chip" data-rc="${r.id}">إلغاء</button>`:`<span class="tag in">ملغي</span>`}</td></tr>`).join("")||`<tr><td colspan="5" class="muted">مفيش مرتجعات</td></tr>`}</tbody></table>`;
    document.querySelectorAll("[data-rc]").forEach(b=>b.onclick=async()=>{b.disabled=true;const {error}=await sb.rpc("app_return_cancel",{p_return:b.dataset.rc});if(error){toast(error.message,true);b.disabled=false;return}await refreshStock();toast("اتلغى المرتجع ورجعت الكميات زي ما كانت");vReview()});
    const wd=await rows(sb.from("withdrawals").select("*").order("created_at",{ascending:false}).limit(10));
    $("#wds").innerHTML=`<table class="vt"><thead><tr><th>الوقت</th><th class="l">الموظف</th><th>النوع</th><th>القيمة</th></tr></thead><tbody>${wd.map(w=>`<tr><td>${esc(qDate(w.created_at))}</td><td class="l">${esc(w.person||"—")}<div class="muted">${esc(w.note||"")}</div></td><td><span class="tag">${w.kind==="salary"?"من المرتب":"شخصي"}</span></td><td class="nw">${money(w.total||0)}</td></tr>`).join("")||`<tr><td colspan="4" class="muted">مفيش سحوبات</td></tr>`}</tbody></table>`;
  }catch(e){$("#un").innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}

/* ================= v3 pages: suppliers, users, labels ================= */
