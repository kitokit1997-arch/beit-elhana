/* ---------- المصروفات: مصروف نقدي ومسحوبات منتجات ---------- */
const EXP_TAG={personal:"شخصي",uber:"أوبر",shipping:"شحن"};
const OLD_EXP_KIND={personal:"استخدام شخصي",withdrawal:"مسحوبات"};
const mn={tab:"exp",
  exp:{amount:"",tag:"",note:"",center:"branch",method:"cash",account:"",req:null},
  wd:{lines:new Map(),q:"",cat:"",person:"",kind:"personal",note:"",req:null},
  f:{tag:"",per:"",loc:""}};
function vExp(){
  const tabs=[["exp","مصروف"],["wd","مسحوبات"]].filter(t=>can(t[0]));
  if(!tabs.some(t=>t[0]===mn.tab))mn.tab=tabs.length?tabs[0][0]:"";
  $("#main").innerHTML=`<div class="row pghead lk-head"><h2 class="sp">المصروفات</h2></div><div id="odsw"></div><div id="extabs"></div><div id="exloc"></div><div id="exbody"></div>`;
  if(!tabs.length){$("#exbody").innerHTML=lkEmpty("shield","مفيش صلاحية للصفحة دي");return}
  subTabs(tabs,mn.tab,k=>{mn.tab=k;vExp()},$("#extabs"));
  odSwitch($("#odsw"));
  locPick($("#exloc"),()=>{mn.exp.req=mn.wd.req=null;vExp()});
  mn.tab==="wd"?exWithdraw($("#exbody")):exCash($("#exbody"));
}

function exCash(host){
  const st=mn.exp,loc=S.loc,edit=canEdit("exp");
  host.innerHTML=(edit?`<div class="card mvform">
    <label class="examt">المبلغ<input type="number" id="exa" min="0" step="any" inputmode="decimal" placeholder="0" value="${esc(st.amount)}"></label>
    <div class="pp-form"><label>جهة التحميل<select id="excenter">${[['branch','بيع الفرع'],['online','الأونلاين'],['warehouse','خدمة المخزن']].map(([k,v])=>`<option value="${k}" ${st.center===k?'selected':''}>${v}</option>`).join('')}</select></label><label>طريقة الدفع الفعلية<select id="exmethod">${[['cash','نقدي'],['instapay','إنستاباي'],['vodafone','فودافون كاش']].map(([k,v])=>`<option value="${k}" ${st.method===k?'selected':''}>${v}</option>`).join('')}</select></label><label>حساب الدفع<select id="exaccount"><option value="">حساب الموظف المسجل في هذا الفرع</option></select></label></div>
    <div class="extags" role="group" aria-label="نوع المصروف">${Object.entries(EXP_TAG).map(([k,t])=>`<button type="button" class="chip ${st.tag===k?"on":""}" aria-pressed="${st.tag===k}" data-t="${k}">${t}</button>`).join("")}</div>
    <textarea id="exn" rows="2" aria-label="تعليق" placeholder="تعليق">${esc(st.note)}</textarea>
    <button type="button" class="btn cta" id="exgo">تسجيل المصروف</button></div>`:"")
    +`<h2 class="exh">آخر المصروفات</h2><div id="exf"></div><div id="exl"></div>`;
  exHistory();
  if(!edit)return;
  $("#exa").oninput=e=>{st.amount=e.target.value;st.req=null};
  $("#exn").oninput=e=>{st.note=e.target.value;st.req=null};
  host.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>{
    st.tag=st.tag===b.dataset.t?"":b.dataset.t;st.req=null;
    host.querySelectorAll("[data-t]").forEach(x=>{const on=x.dataset.t===st.tag;x.classList.toggle("on",on);x.setAttribute("aria-pressed",on)});
  });
  let accounts=[];const drawAccounts=()=>{const el=host.querySelector('#exaccount');if(!el)return;const matching=accounts.filter(a=>a.method===(st.method||'cash'));el.innerHTML='<option value="">حساب الموظف المسجل في هذا الفرع</option>'+matching.map(a=>`<option value="${esc(a.id)}" ${st.account===a.id?'selected':''}>${esc(a.name)}</option>`).join('');if(st.account&&!matching.some(a=>a.id===st.account)){st.account='';st.req=null}};
  for(const [id,key]of[['excenter','center'],['exmethod','method'],['exaccount','account']])host.querySelector('#'+id).onchange=e=>{st[key]=e.target.value;st.req=null;if(key==='method')drawAccounts()};
  sb.rpc('app_expense_accounts').then(({data,error})=>{if(host.isConnected&&!error){accounts=data||[];drawAccounts()}});
  const go=$("#exgo");
  go.onclick=async()=>{
    const amount=Number(st.amount),note=st.note.trim();
    if(!(amount>0)){toast("اكتب المبلغ",true);return}
    if(!st.tag&&!note){toast("اختار شخصي أو أوبر أو شحن، أو اكتب تعليق",true);return}
    go.disabled=true;
    st.req=st.req||uid();
    const {error}=await sb.rpc("app_expense_add_v2",{p_location:loc,p_amount:amount,p_tag:st.tag||null,p_note:note||null,p_request:st.req,p_center:st.center||"branch",p_method:st.method||"cash",p_account:st.account||null});
    if(error){toast(error.message,true);go.disabled=false;odFail();return}
    st.amount=st.tag=st.note="";st.req=null;
    toast("اتسجل المصروف");
    if(S.view==="exp")vExp();
  };
}

async function exHistory(){
  const f=mn.f,el=$("#exl"),multi=multiLoc();
  fbar($("#exf"),f,[{k:"tag",opts:[["","كل الأنواع"],...Object.entries(EXP_TAG)]},{k:"per",opts:PERIOD},...(multi&&!S.od?[{k:"loc",opts:myLocOpts()}]:[])],()=>exHistory());
  el.innerHTML=`<div class="muted">جاري التحميل...</div>`;
  try{
    let q=sb.from("expenses").select("*").order("expense_date",{ascending:false}).order("created_at",{ascending:false}).limit(f.tag||f.per||f.loc?100:30);
    const loc=multi&&!S.od?f.loc:S.loc;
    if(loc)q=q.eq("location_id",loc);
    if(f.tag)q=q.eq("tag",f.tag);
    if(f.per){const n=Number(f.per);q=n===1?q.eq("expense_date",cairoDay(1)):q.gte("expense_date",cairoDay(n?n-1:0))}
    el.innerHTML=(await rows(q)).map(x=>{
      const tag=EXP_TAG[x.tag]||OLD_EXP_KIND[x.kind];
      return `<div class="mvrec"><div class="row"><b class="sp">${money2(x.amount)}</b>${tag?`<span class="tag">${esc(tag)}</span>`:""}</div>
      ${x.details?`<div>${esc(x.details)}</div>`:""}<div class="muted">${esc(({branch:"بيع الفرع",online:"الأونلاين",warehouse:"خدمة المخزن"})[x.cost_center]||"بيع الفرع")} · ${esc(PAY[x.paid_method||"cash"]||x.paid_method)}</div>
      <div class="muted">${[new Date(x.expense_date+"T00:00:00Z").toLocaleDateString("ar-EG-u-nu-latn",{day:"numeric",month:"short",timeZone:"UTC"}),x.recorded_by,multi&&locShort(x.location_id)].filter(Boolean).map(esc).join(" · ")}</div></div>`}).join("")||`<div class="muted">مفيش مصروفات مطابقة</div>`;
  }catch(e){el.innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}

const WD_KIND={personal:"شخصي",salary:"يتخصم من المرتب"};
/* اختيار "يتخصم من المرتب" نازل مع كشف المرتب في نفس تحديث القاعدة، فبنسأل عن الكشف (قراءة بس) */
let wdKinds=null;
async function wdHasKinds(){
  if(wdKinds!==null)return wdKinds;
  const d=cairoDay(0),{error}=await sb.rpc("app_pay_month",{p_user:S.me.user_id,p_year:+d.slice(0,4),p_month:+d.slice(5,7)});
  if(!error)wdKinds=true;else if(error.code==="PGRST202")wdKinds=false;
  return !!wdKinds;
}
async function exWithdraw(host){
  const st=mn.wd,loc=S.loc,edit=canEdit("wd"),canPick=isMgr()||permLv("people")>=1;
  if(!canPick)st.person="";
  host.innerHTML=(edit?`<div class="card mvform">
    <div id="wdlines"></div>
    <label>مين اللي سحب${canPick?`<select id="wdp"><option value="">${esc(S.me.name)}</option></select>`:`<div class="exme">${esc(S.me.name)}</div>`}</label>
    <div id="wdk"></div>
    <textarea id="wdn" rows="2" aria-label="السبب" placeholder="السبب (لازم)">${esc(st.note)}</textarea>
    <button type="button" class="btn cta" id="wdgo">تسجيل السحب</button></div>`:"")
    +`<details class="mvhist" ${edit?"":"open"}><summary>آخر المسحوبات</summary><div id="wdh"><div class="muted">جاري التحميل...</div></div></details>`
    +(edit?`<div id="wdlist"></div><div id="wdbar" class="mvbar"></div>`:"");
  const hist=$("#wdh"),sel=$("#wdp");
  if(edit){
    pickFlow({box:$("#wdlines"),list:$("#wdlist"),bar:$("#wdbar"),st,pool:()=>S.prods.filter(p=>!isBundle(p.id)),loc,showQty:true,price:true});
    $("#wdn").oninput=e=>{st.note=e.target.value;st.req=null};
    if(sel)sel.onchange=()=>{st.person=sel.value;st.req=null};
    const kinds=on=>{
      const k=$("#wdk");if(!host.isConnected||!k)return;
      if(!on){st.kind="personal";k.innerHTML="";return}
      k.innerHTML=`<div class="wdkt" id="wdkt">السحب ده</div><div class="extags" role="radiogroup" aria-labelledby="wdkt">${Object.entries(WD_KIND).map(([v,t])=>`<button type="button" role="radio" class="chip ${st.kind===v?"on":""}" aria-checked="${st.kind===v}" data-wk="${v}">${t}</button>`).join("")}</div><div class="muted" id="wdkn"></div>`;
      const note=()=>{$("#wdkn").textContent=st.kind==="salary"?"قيمة الأصناف هتتخصم من صافي مرتب الشهر.":"مش بيتخصم من المرتب."};note();
      k.querySelectorAll("[data-wk]").forEach(b=>b.onclick=()=>{
        if(st.kind!==b.dataset.wk){st.kind=b.dataset.wk;st.req=null}
        k.querySelectorAll("[data-wk]").forEach(x=>{const on=x.dataset.wk===st.kind;x.classList.toggle("on",on);x.setAttribute("aria-checked",on)});note();
      });
    };
    if(wdKinds!==null)kinds(wdKinds);else wdHasKinds().then(kinds,()=>kinds(false));
    const go=$("#wdgo");
    go.onclick=async()=>{
      const note=st.note.trim();
      if(!st.lines.size){toast("اختار أصناف الأول",true);return}
      if(!note){toast("اكتب سبب السحب",true);return}
      go.disabled=true;
      st.req=st.req||uid();
      const args={p_location:loc,p_person:st.person||null,p_items:[...st.lines].map(([product_id,qty])=>({product_id,qty})),p_note:note,p_request:st.req};
      let {error}=wdKinds?await sb.rpc("app_withdraw_add_v2",{...args,p_kind:st.kind}):await sb.rpc("app_withdraw_add",args);
      if(error&&error.code==="PGRST202"&&wdKinds){
        /* الدالة الجديدة مش موجودة: الشخصي بيكمّل بالقديمة بنفس الرقم، ومن المرتب ما بيتسجلش شخصي من ورا المستخدم */
        wdKinds=false;
        if(st.kind==="salary"){kinds(false);toast("الخصم من المرتب لسه مش متاح. السحب ما اتسجلش.",true);go.disabled=false;return}
        ({error}=await sb.rpc("app_withdraw_add",args));
      }
      if(error){toast(error.message,true);go.disabled=false;odFail();return}
      st.lines.clear();st.note=st.person="";st.kind="personal";st.req=null;
      await refreshStock();
      toast("اتسجل السحب واتخصم من المخزون");
      if(S.view==="exp")vExp();
    };
  }
  try{
    let names=[];
    /* أسماء الزملاء للاختيار ولعرض صاحب السحب */
    const r=await sb.rpc("app_people_names");
    if(r.error)toast(r.error.message,true);else names=r.data||[];
    if(sel){
      sel.insertAdjacentHTML("beforeend",names.filter(n=>n.user_id!==S.me.user_id).map(n=>`<option value="${esc(n.user_id)}">${esc(n.name)}</option>`).join(""));
      sel.value=st.person;
    }
    let wq=sb.from("withdrawals").select("*").order("created_at",{ascending:false}).limit(20);
    if(S.od)wq=wq.eq("location_id",loc);
    const wd=await rows(wq);
    const its=await rowsBy("withdrawal_items","withdrawal_id",wd.map(w=>w.id));
    const byName=new Map(names.map(n=>[n.user_id,n.name]));
    hist.innerHTML=wd.map(w=>{
      const l=its.get(w.id)||[];
      const total=w.total!=null?w.total:l.reduce((a,i)=>a+(i.price||0)*i.qty,0);
      return `<div class="mvrec"><div class="row"><b class="sp">${esc(byName.get(w.person_id)||w.person||"—")}</b>${w.kind==="salary"?`<span class="tag wdsal">من المرتب</span>`:""}<b>${money2(total)}</b></div>
      <div>${itemsText(l)}</div>
      <div class="muted">${esc([qDate(w.created_at),w.note].filter(Boolean).join(" · "))}</div></div>`}).join("")||`<div class="muted">لسه مفيش سحوبات</div>`;
  }catch(e){hist.innerHTML=`<div class="muted">${esc(e.message)}</div>`}
}
