/* ---------- المخزون: استلام / صرف / مرتجع، وعكس الأذونات ---------- */
const mv={tab:"receive",
  receive:{lines:new Map(),q:"",cat:"",note:"",req:null,supId:"",sup:"",allItems:false},
  issue:{lines:new Map(),q:"",cat:"",note:"",req:null,other:""},
  hist:{receive:{per:"",st:"",loc:""},issue:{per:"",st:"",loc:""}}};
const VSTATUS={posted:["اتنفذ","in"],reversed:["معكوس",""],pending:["مستني",""],approved:["اتوافق","in"],rejected:["مرفوض",""]};
const retF={loc:"",per:"",pay:"",q:""};
const multiLoc=()=>isMgr()||myLocs().length>1;
const myLocOpts=()=>[["","كل الأماكن"],...myLocs().map(l=>[l.id,locShort(l.id)])];
const itemsText=l=>(l||[]).map(i=>{const p=S.byId.get(i.product_id);return (p?esc(p.name+" "+(p.size_label||"")):"؟")+" × "+num(i.qty)}).join("، ")||"—";
async function rowsBy(table,key,ids){
  const m=new Map();if(!ids.length)return m;
  (await rows(sb.from(table).select("*").in(key,ids))).forEach(i=>{const a=m.get(i[key])||[];a.push(i);m.set(i[key],a)});
  return m;
}

/* اختيار الأصناف: الصفوف تحت، والمختار فوق في box، وزرار في الآخر يرجّع للمختار */
function pickFlow({box,list,bar,st,pool,loc,showQty,price}){
  let pl=null;
  const count=()=>{let n=0;for(const q of st.lines.values())n+=q;return n};
  const sync=()=>{
    const n=count();
    bar.innerHTML=n?`<button type="button" class="btn">اخترت ${num(n)} قطعة · راجع واحفظ</button>`:"";
    if(n)bar.firstChild.onclick=()=>box.scrollIntoView({block:"center",behavior:calm()?"auto":"smooth"});
    if(pl)pl.redraw();
  };
  const changed=()=>{st.req=null;sync()};
  const lines=()=>linesBox(box,st.lines,{price,onChange:changed});
  const step=(p,d)=>{const q=(st.lines.get(p.id)||0)+d;q>0?st.lines.set(p.id,q):st.lines.delete(p.id);lines();changed()};
  pl=prodList(list,{st,pool,loc,showQty,
    scan:{lines:()=>[...st.lines].reverse().map(([id,qty])=>({p:S.byId.get(id),qty})),onPlus:p=>step(p,1),onMinus:p=>step(p,-1),
      foot:()=>st.lines.size?`<span>تمام، اخترت ${num(count())}</span>`:""},
    right:p=>{const q=st.lines.get(p.id);return `<button type="button" class="mvadd ${q?"on":""}" data-pick="${esc(p.id)}" aria-label="أضف ${esc(p.name)}">${q?"×"+num(q):"+"}</button>`},
    onPick:p=>{step(p,1);toast("اتضاف: "+p.name)}});
  lines();sync();
  /* الزرار العايم يختفي وهو زرار الحفظ باين، عشان ما يغطيهوش */
  new IntersectionObserver(([e])=>{bar.hidden=e.isIntersecting}).observe(box.parentElement.querySelector(".cta"));
}

function vMove(){
  /* التابات في الشريط اللي فوق، والتاب المفتوح في S.tab */
  const t=MV_TABS.find(x=>x[0]===S.tab.k&&can(x[2]));
  if(!t){$("#main").innerHTML=lkEmpty("shield","مفيش صلاحية للصفحة دي");return}
  if(t[0]==="issue")return vIssue();
  mv.tab=t[0];
  $("#main").innerHTML=`<div class="row pghead lk-head"><h2 class="sp">${t[1]}</h2><span id="mvloc"></span><div id="odsw"></div></div><div id="mvbody"></div>`;
  odSwitch($("#odsw"));
  if(mv.tab==="ret")return mvReturn($("#mvbody"));
  locPick($("#mvloc"),()=>{mv.receive.req=mv.issue.req=null;vMove()});
  mvVoucher($("#mvbody"),mv.tab);
  if(mv.tab==='receive'&&canEdit('costs')&&canEdit('move_recv')){const btn=document.createElement('button');btn.className='btn cta';btn.textContent='استلام شحنة بسعر الشراء وتكلفة النقل';btn.onclick=async()=>{btn.disabled=true;try{CST.data=await wfRpc('app_cost_catalog');costReceive()}catch(e){toast(e.message,true)}finally{btn.disabled=false}};$('#mvbody').prepend(btn)}
}

function mvVoucher(host,kind){
  const st=mv[kind],isIssue=kind==="issue",loc=S.loc,edit=canEdit(isIssue?"move_issue":"move_recv");
  if(st.other===loc)st.other="";
  const sups=S.sups||[];
  host.innerHTML=(edit?`<div class="card mvform">
    ${isIssue?`<label>الفرع المستلم<select id="mvto"><option value="">اختار الفرع</option>${isMgr()?`<option value="__od">+ أوبن داي (النهارده)</option>`:""}${S.locs.filter(l=>l.id!==loc&&!l.closed).map(l=>`<option value="${esc(l.id)}" ${st.other===l.id?"selected":""}>${esc(locShort(l.id))}</option>`).join("")}</select></label>`
    :`<label>المورد<select id="mvsup"><option value="">بدون مورد</option>${sups.map(x=>`<option value="${esc(x.id)}" ${st.supId===x.id?"selected":""}>${esc(x.name)}</option>`).join("")}</select></label>
      ${st.supId?"":`<label>أو اسم مورد مش متسجل<input type="text" id="mvsupn" value="${esc(st.sup)}"></label>`}
      ${st.supId?`<button type="button" class="chip" id="mvall">${st.allItems?"أصناف المورد بس":"كل الأصناف"}</button>`:""}`}
    <div id="mvlines"></div>
    <input type="text" id="mvnote" aria-label="ملاحظة" placeholder="${isIssue?"ملاحظة (اختياري)":"ملاحظة، مثلا رقم الفاتورة"}" value="${esc(st.note)}">
    <button type="button" class="btn cta" id="mvgo">${isIssue?"تأكيد الصرف":"تأكيد الاستلام"}</button></div>`:"")
    +`<details class="mvhist" ${edit?"":"open"}><summary>آخر أذونات ${isIssue?"الصرف":"الاستلام"}</summary><div id="mvhf"></div><div id="mvh"></div></details>`
    +(edit?`<div id="mvlist"></div><div id="mvbar" class="mvbar"></div>`:"");
  mvHistory(kind);
  if(!edit)return;
  const pool=()=>{
    const all=S.prods.filter(p=>!isBundle(p.id));
    if(isIssue)return all.filter(p=>getQty(loc,p.id)>0);
    if(!st.supId||st.allItems)return all;
    const ids=new Set((S.supItems||[]).filter(x=>x.supplier_id===st.supId).map(x=>x.product_id));
    return ids.size?all.filter(p=>ids.has(p.id)):all;
  };
  pickFlow({box:$("#mvlines"),list:$("#mvlist"),bar:$("#mvbar"),st,pool,loc,showQty:isIssue,price:false});
  $("#mvnote").oninput=e=>{st.note=e.target.value;st.req=null};
  if(isIssue)$("#mvto").onchange=async e=>{
    const v=e.target.value;st.req=null;
    if(v!=="__od"){st.other=v;return}
    e.target.disabled=true;st.other="";
    /* لو القاعدة اتحدثت: الأوبن داي ليه صفحة لوحده */
    const od=await sb.rpc("app_od_list");
    if(!od.error)return goPage("od");
    if(!noFn(od.error)){toast(od.error.message,true);return render()}
    const {data,error}=await sb.rpc("app_open_day_new");
    if(error){toast(error.message,true);return render()}
    const l=await sb.from("locations").select("*").order("sort");
    if(l.data)S.locs=l.data;
    st.other=data;render();
  };
  else{
    /* تغيير المورد بيعيد بناء القايمة وأقسامها */
    const resup=()=>{st.cat="";st.req=null;vMove()};
    $("#mvsup").onchange=e=>{st.supId=e.target.value;st.sup="";st.allItems=false;resup()};
    if($("#mvsupn"))$("#mvsupn").oninput=e=>{st.sup=e.target.value;st.req=null};
    if($("#mvall"))$("#mvall").onclick=()=>{st.allItems=!st.allItems;resup()};
  }
  const go=$("#mvgo");
  go.onclick=async()=>{
    if(isIssue&&!st.other){toast("اختار الفرع المستلم",true);return}
    if(!st.lines.size){toast("اختار أصناف الأول",true);return}
    go.disabled=true;
    st.req=st.req||uid();
    const sup=sups.find(x=>x.id===st.supId);
    const {error}=await sb.rpc("app_voucher_post_at",{p_kind:kind,p_location:loc,p_other:isIssue?st.other:null,
      p_items:[...st.lines].map(([product_id,qty])=>({product_id,qty})),p_note:st.note.trim()||null,p_request:st.req,
      p_supplier:isIssue?null:(sup?sup.name:st.sup.trim()||null)});
    if(error){toast(error.message,true);go.disabled=false;odFail();return}
    st.lines.clear();st.note="";st.req=null;
    if(isIssue)st.other="";else{st.sup="";st.supId="";st.allItems=false}
    await refreshStock();
    toast(isIssue?"اتسجل الصرف واتخصم من المخزون":"اتسجل الاستلام واتضاف للمخزون");
    if(S.view==="move")vMove();
  };
}

async function mvHistory(kind){
  const f=mv.hist[kind],el=$("#mvh"),multi=multiLoc();
  fbar($("#mvhf"),f,[{k:"per",opts:PERIOD},{k:"st",opts:[["","كل الحالات"],["posted","اتنفذ"],["reversed","معكوس"]]},...(multi&&!S.od?[{k:"loc",opts:myLocOpts()}]:[])],()=>mvHistory(kind));
  el.innerHTML=`<div class="muted">جاري التحميل...</div>`;
  try{
    let q=sb.from("voucher_requests").select("*").eq("kind",kind).order("created_at",{ascending:false}).order("id");
    if(f.st)q=q.eq("status",f.st);
    const at=S.od?S.loc:multi&&f.loc;  /* موظف الأوبن داي: سجل المكان المختار بس */
    if(at)q=q.or(`from_location.eq.${at},to_location.eq.${at}`);
    const l=await fetchAll(()=>byPeriod(q,"created_at",f.per));
    const its=await rowsBy("voucher_request_items","request_id",l.map(v=>v.id));
    el.innerHTML=l.map(v=>{const s=VSTATUS[v.status]||[v.status,""];return `<div class="mvrec"><div class="row"><b class="sp">${esc(qDate(v.created_at))}</b><span class="tag ${s[1]}">${esc(s[0])}</span></div>
      <div>${itemsText(its.get(v.id))}</div>
      <div class="muted">${[v.from_location&&"من "+locShort(v.from_location),v.to_location&&"إلى "+locShort(v.to_location),v.supplier&&"مورد: "+v.supplier,v.employee,v.note].filter(Boolean).map(esc).join(" · ")}</div></div>`}).join("")||`<div class="muted">مفيش أذونات مطابقة</div>`;
  }catch(e){el.innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}

async function mvReturn(host){
  const edit=canEdit("move_ret"),multi=multiLoc();
  host.innerHTML=`<div class="muted mvhint">${edit?"اختار الفاتورة وحدد الكميات الراجعة. المخزون بيرجع، والفلوس بتترد بنفس طريقة الدفع.":"تقدر تشوف الفواتير بس. تسجيل المرتجع محتاج صلاحية تعديل."}</div><div id="rtf"></div>
    <div class="row mvfind"><input type="search" id="rtq" aria-label="دوّر على صنف في الفواتير" placeholder="دوّر على صنف: اسم أو كود" value="${esc(retF.q)}" autocomplete="off"><button type="button" class="btn ghost" id="rtscan" aria-label="امسح كيو آر">${ic.scan}</button></div>
    <div id="rtl"><div class="muted">جاري التحميل...</div></div>`;
  const list=$("#rtl"),inp=$("#rtq");
  fbar($("#rtf"),retF,[...(multi&&!S.od?[{k:"loc",opts:myLocOpts()}]:[]),{k:"per",opts:PERIOD},{k:"pay",opts:[["","كل طرق الدفع"],...Object.entries(PAY)]}],()=>vMove());
  let sales=[],its=new Map();
  const draw=()=>{
    const q=retF.q.trim(),ex=exactCode(q);
    const has=s=>(its.get(s.id)||[]).some(i=>{const p=S.byId.get(i.product_id);return p&&(ex?p===ex:matchP(p,q))});
    list.innerHTML=sales.filter(s=>!q||has(s)).map(s=>`<div class="mvrec"><div class="row"><b class="sp">${esc(qDate(s.created_at))}</b><b>${money2(s.total)}</b></div>
      <div>${itemsText(its.get(s.id))}</div>
      <div class="row"><span class="muted sp">${esc(locShort(s.location_id))} · ${esc(PAY[s.pay_method]||"—")}</span>${edit?`<button type="button" class="chip" data-sale="${esc(s.id)}">مرتجع</button>`:""}</div></div>`).join("")
      ||`<div class="muted">${q?"مفيش الصنف ده في الفواتير المعروضة":"مفيش فواتير مطابقة"}</div>`;
    list.querySelectorAll("[data-sale]").forEach(b=>b.onclick=()=>openReturn(b.dataset.sale));
  };
  const find=v=>{retF.q=v;inp.value=v;draw()};
  inp.oninput=()=>find(inp.value);
  $("#rtscan").onclick=()=>openScan({title:"دوّر على فاتورة",onHit:p=>{find(p.code);setTimeout(closeScan,0);return true}});
  try{
    let sq=sb.from("sales").select("*").is("voided_at",null).order("created_at",{ascending:false}).limit(retF.loc||retF.per||retF.pay?100:30);
    const loc=multi&&!S.od?retF.loc:S.loc;
    if(loc)sq=sq.eq("location_id",loc);
    if(retF.pay)sq=sq.eq("pay_method",retF.pay);
    sales=await rows(byPeriod(sq,"created_at",retF.per));
    its=await rowsBy("sale_items","sale_id",sales.map(s=>s.id));
    if(list.isConnected)draw();
  }catch(e){list.innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}
async function openReturn(saleId){
  let s,items,base,done=new Map();
  try{
    s=(await rows(sb.from("sales").select("*").eq("id",saleId)))[0];
    if(!s){toast("الفاتورة مش موجودة",true);return}
    items=await rows(sb.from("sale_items").select("*").eq("sale_id",saleId));
    const rr=await rows(sb.from("returns").select("*").eq("sale_id",saleId));
    const posted=rr.filter(r=>r.status==="posted").map(r=>r.id);
    const rits=posted.length?await rows(sb.from("return_items").select("*").in("return_id",posted)):[];
    rits.forEach(i=>done.set(i.product_id,(done.get(i.product_id)||0)+i.qty));
    const b=await sb.rpc("app_return_quote",{p_sale:saleId});
    if(b.error)throw b.error;
    base=b.data;
  }catch(e){toast(e.message,true);return}
  const lines=new Map();let req=uid(),note="";
  const item=id=>items.find(i=>i.product_id===id);
  const rem=id=>item(id).qty-(done.get(id)||0);
  /* بالقرش وبنفس حساب القاعدة: نصيب كل الراجع من المدفوع ناقص اللي اترد قبل كده */
  const pt=v=>Math.round(Number(v||0)*100),G=pt(base.gross),paid=pt(base.paid);
  const total=()=>{
    if(!G||!lines.size)return 0;
    const back=Math.min(G,pt(base.done_gross)+[...lines].reduce((a,[id,q])=>a+q*pt(item(id).price),0));
    return Math.max(0,Math.floor((2*paid*back+G)/(2*G))-pt(base.done_paid))/100;
  };
  const row=i=>{
    const p={...(S.byId.get(i.product_id)||{id:i.product_id,name:"؟",code:""}),price:i.price};
    const left=rem(i.product_id),q=lines.get(i.product_id)||0;
    return prodRow(p,{sub:`اتباع ${num(i.qty)} · متاح للمرتجع ${num(left)}`,
      right:left<=0?`<span class="tag in">اترد</span>`:`<div class="step"><button type="button" data-rm="${esc(i.product_id)}" aria-label="نقص">−</button><b>${num(q)}</b><button type="button" data-rp="${esc(i.product_id)}" aria-label="زود">+</button></div>`});
  };
  const draw=()=>{
    const top=($("#sh .box")||{}).scrollTop||0,again=!!$("#sh");
    closeSheet();
    document.body.insertAdjacentHTML("beforeend",`<div class="sheet ${again?"still":""}" id="sh"><div class="box"><h2>مرتجع على فاتورة ${money2(s.total)}</h2>
      <div class="muted">${esc(qDate(s.created_at))} · ${esc(locShort(s.location_id))} · ${esc(PAY[s.pay_method]||"—")}</div>
      ${items.map(row).join("")}
      ${(base.gifts||[]).length?`<div class="muted">🎁 في الفاتورة هدية: ${base.gifts.map(g=>esc(g.name)+" × "+num(g.qty)).join("، ")}. مش بترجع مع المرتجع</div>`:""}
      <input type="text" id="rtn" aria-label="سبب المرتجع" placeholder="سبب المرتجع (اختياري)" value="${esc(note)}" style="margin:10px 0">
      <div class="row"><b class="sp" style="font-size:18px">المبلغ المسترد ${money2(total())}</b></div>${paid<G?`<div class="muted">بعد خصم الفاتورة</div>`:""}<div class="row" style="margin-top:10px"><button type="button" class="btn ghost" id="cc">رجوع</button><button type="button" class="btn cta" id="ok">تأكيد المرتجع</button></div>
      <div class="muted" style="margin-top:8px">الفلوس بتترد ${esc(PAY[s.pay_method]||"بنفس طريقة الدفع")}، والمخزون بيرجع للمكان.</div></div></div>`);
    const sh=$("#sh");sh.querySelector(".box").scrollTop=top;
    sh.querySelectorAll("[data-label]").forEach(b=>b.disabled=true); /* الملصق بيقفل الشيت، فمش متاح هنا */
    sh.onclick=e=>{if(e.target===sh)closeSheet()};
    $("#cc").onclick=closeSheet;
    $("#rtn").oninput=e=>{note=e.target.value;req=uid()};
    sh.querySelectorAll("[data-rp]").forEach(b=>b.onclick=()=>{const id=b.dataset.rp,q=lines.get(id)||0;if(q>=rem(id)){toast("ده كل المتاح",true);return}req=uid();lines.set(id,q+1);draw()});
    sh.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{const id=b.dataset.rm,q=(lines.get(id)||0)-1;req=uid();q<=0?lines.delete(id):lines.set(id,q);draw()});
    const ok=$("#ok");
    ok.onclick=async()=>{
      if(!lines.size){toast("حدد كمية الأول",true);return}
      ok.disabled=true;
      const {data:rid,error}=await sb.rpc("app_return_add",{p_sale:saleId,p_items:[...lines].map(([product_id,qty])=>({product_id,qty})),p_note:note.trim()||null,p_request:req});
      if(error){toast(error.message,true);ok.disabled=false;odFail();return}
      const [{data:rt}]=await Promise.all([sb.from("returns").select("total").eq("id",rid).maybeSingle(),refreshStock()]);
      closeSheet();toast(`اتسجل المرتجع${rt?" · رجّع للعميل "+money2(rt.total):""}`);
      if(S.view==="move")vMove();
    };
  };
  draw();
}

async function vReview(){
  const edit=canEdit("review");
  $("#main").innerHTML=`<h2>المراجعة</h2><h2>أذونات اتنفذت</h2><div id="pend"><div class="muted">جاري التحميل...</div></div>
  <h2 style="margin-top:18px">آخر المرتجعات</h2><div id="rets"></div>
  <h2 style="margin-top:18px">آخر السحوبات</h2><div id="wds"></div>`;
  const pend=$("#pend"),rets=$("#rets"),wds=$("#wds");
  const act=(host,attr,fn,args,done)=>host.querySelectorAll(`[${attr}]`).forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    const {error}=await sb.rpc(fn,args(b.getAttribute(attr)));
    if(error){toast(error.message,true);b.disabled=false;return}
    await refreshStock();toast(done);if(S.view==="review")vReview();
  });
  try{
    const pv=await rows(sb.from("voucher_requests").select("*").eq("status","posted").order("created_at",{ascending:false}).limit(10));
    const pits=await rowsBy("voucher_request_items","request_id",pv.map(v=>v.id));
    pend.innerHTML=pv.map(v=>`<div class="mvrec"><div class="row"><b class="sp">${v.kind==="issue"?"إذن صرف":"إذن استلام"} · ${esc(v.employee||"")}</b><span class="muted">${esc(qDate(v.created_at))}</span></div>
      <div>${itemsText(pits.get(v.id))}</div>
      <div class="muted">${[v.from_location&&"من "+locShort(v.from_location),v.to_location&&"إلى "+locShort(v.to_location),v.supplier&&"مورد: "+v.supplier,v.note].filter(Boolean).map(esc).join(" · ")}</div>
      ${edit?`<div><button type="button" class="chip" data-rev="${esc(v.id)}">عكس الحركة</button></div>`:""}</div>`).join("")||`<div class="muted">مفيش أذونات اتنفذت</div>`;
    act(pend,"data-rev","app_voucher_reverse",id=>({p_request:id}),"اتعكست الحركة ورجع المخزون زي ما كان");
    const rt=await rows(sb.from("returns").select("*").order("created_at",{ascending:false}).limit(10));
    rets.innerHTML=rt.map(r=>`<div class="mvrec"><div class="row"><b class="sp">${esc(qDate(r.created_at))}</b><b>${money2(r.total)}</b></div>
      <div class="row"><span class="muted sp">${esc(locShort(r.location_id))} · ${esc(PAY[r.pay_method]||"—")}</span>${r.status==="posted"?`<span class="tag">مسجل</span>${edit?`<button type="button" class="chip" data-rc="${esc(r.id)}">إلغاء</button>`:""}`:`<span class="tag in">ملغي</span>`}</div></div>`).join("")||`<div class="muted">مفيش مرتجعات</div>`;
    act(rets,"data-rc","app_return_cancel",id=>({p_return:id}),"اتلغى المرتجع ورجعت الكميات زي ما كانت");
    const wd=await rows(sb.from("withdrawals").select("*").order("created_at",{ascending:false}).limit(10));
    const r=await sb.rpc("app_people_names");
    const byName=new Map((r.data||[]).map(n=>[n.user_id,n.name]));
    wds.innerHTML=wd.map(w=>`<div class="mvrec"><div class="row"><b class="sp">${esc(byName.get(w.person_id)||w.person||"—")}</b><b>${money2(w.total)}</b></div>
      <div class="row"><span class="muted sp">${esc([qDate(w.created_at),w.note].filter(Boolean).join(" · "))}</span>${w.kind?`<span class="tag">${w.kind==="salary"?"من المرتب":"شخصي"}</span>`:""}</div></div>`).join("")||`<div class="muted">مفيش سحوبات</div>`;
  }catch(e){pend.innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}
