/* ---------- الفاتورة: المتاح، الهدية، خصم المدير على الفاتورة، ومكان البيع (أوبن داي أو الفرع) ---------- */
/* S.v6: القاعدة فيها دفعة 5 (الهدية والخصم بالقيمة وأوبن داي). بنعرفها من app_od_mine قبل ما الكاشير يدوس على حاجة */
S.gifts=new Map();
const GIFT_MAX=5,hasV6=()=>S.v6===true&&!S.oldDb;
/* الباقي من الصنف بعد اللي في الفاتورة: مبيع أو جوه عرض أو هدية. null = الرصيد مش متسجل */
function usedQty(id){
  let n=(S.cart.get(id)||0)+(S.gifts.get(id)||0);
  for(const [b,q] of S.cart)if(isBundle(b))for(const c of S.bundles.get(b))if(c.product_id===id)n+=c.qty*q;
  return n;
}
function freeQty(id,loc=S.loc){
  if(!isBundle(id))return hasRow(loc,id)?getQty(loc,id)-usedQty(id):null;
  const l=S.bundles.get(id);if(l.some(c=>!hasRow(loc,c.product_id)))return null;
  return l.length?Math.min(...l.map(c=>Math.floor((getQty(loc,c.product_id)-usedQty(c.product_id))/c.qty))):0;
}

/* ---------- الهدية ---------- */
const giftCount=()=>[...S.gifts.values()].reduce((a,q)=>a+q,0);
const giftBtn=()=>hasV6()&&canEdit("sell")?`<button type="button" class="chip giftadd" data-gadd>${GIFT_ICON} ${S.gifts.size?"هدية تانية":"اختيار هدية"}</button>`:"";
const giftLines=()=>[...S.gifts].map(([id,q])=>{const p=S.byId.get(id);return `<div class="line gline">${picOf(p)?`<img src="${picUrl(p)}" alt="">`:""}<div class="nm">${esc(p.name)}<div class="muted">${esc(p.size_label||"")}${q>1?" × "+num(q):""} <span class="tag">هدية</span></div></div><button type="button" class="chip" data-gx="${esc(id)}" aria-label="شيل الهدية ${esc(p.name)}">شيل</button></div>`}).join("");
function giftSet(id,q){S.saleReq=null;q>0?S.gifts.set(id,q):S.gifts.delete(id);drawCart();redrawCart()}
/* ضغطات الهدية في أي مكان الفاتورة معروضة فيه. back: اللي بيتفتح بعد الاختيار */
function giftClick(e,back){
  const x=e.target.closest("[data-gx]");if(x){giftSet(x.dataset.gx,0);return true}
  if(e.target.closest("[data-gadd]")){openGift(back);return true}
}
function openGift(back){
  if(giftCount()>=GIFT_MAX){toast("أقصى حاجة "+num(GIFT_MAX)+" هدايا في الفاتورة",true);return}
  closeSheet();
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box giftbox" role="dialog" aria-modal="true" aria-label="اختيار هدية"><div class="row"><h2 class="sp">اختيار هدية</h2><button type="button" class="btn ghost" id="cc">رجوع</button></div><div id="gfl"></div></div></div>`);
  const sh=$("#sh"),close=()=>{closeSheet();back?back():drawCart()};
  $("#cc").onclick=close;sh.onclick=e=>{if(e.target===sh)close()};
  prodList($("#gfl"),{st:{},pool:()=>S.prods.filter(p=>!isBundle(p.id)&&p.category!==PROMO),loc:S.loc,showQty:true,avail:p=>freeQty(p.id),stickyTop:false,
    sort:l=>[...l].sort((a,b)=>(freeQty(b.id)>0)-(freeQty(a.id)>0)),
    onPick:p=>{const f=freeQty(p.id);
      if(!(f>0)){toast(f===null?"رصيد "+p.name+" لسه ما اتسجلش في المكان ده":"مفيش رصيد من "+p.name,true);return false}
      giftSet(p.id,(S.gifts.get(p.id)||0)+1);close();toast("هدية: "+p.name)}});
}

/* ---------- خصم المدير على الفاتورة: قيمة أو نسبة، واحد بس ---------- */
/* DISCOUNT[المكان]={k:"amt"|"pct",v:رقم,t:اللي مكتوب في الخانة} */
function manDisc(){const d=isMgr()&&DISCOUNT[S.loc];return d&&d.v>0&&(d.k==="pct"||hasV6())?d:null}
const manTxt=d=>d.k==="pct"?pTxt(d.v):money2(d.v);
/* خصم بالقيمة أكبر من الفاتورة: ما بيتحسبش، والبيع بيقف لحد ما يتصلّح (السيرفر بيرفضه) */
const discOver=sub=>discAmt()>sub,overTxt=sub=>"الخصم أكبر من الفاتورة. اكتب "+money2(sub)+" أو أقل، أو امسحه.";
function setDisc(k,v,t=""){const d=DISCOUNT[S.loc];S.saleReq=null;
  DISCOUNT[S.loc]=v>0&&!(d&&!t&&!d.t&&d.k===k&&d.v===v)||t?{k,v,t}:null}
function discBox(n){
  if(!isMgr())return "";
  const d=manDisc(),typed=k=>d&&d.k===k?d.t:(DISCOUNT[S.loc]||{}).k===k?DISCOUNT[S.loc].t:"";
  const line=(k,title,unit,opts)=>`<div class="dsr"><span id="dst${k}">${title}</span><div class="dso" role="group" aria-labelledby="dst${k}">${opts.map(v=>`<button type="button" class="chip ${d&&d.k===k&&!d.t&&d.v===v?"on":""}" aria-pressed="${!!(d&&d.k===k&&!d.t&&d.v===v)}" data-dk="${k}" data-dv="${v}">${num(v)}${unit}</button>`).join("")}<label class="dsn ${typed(k)?"on":""}"><input type="text" inputmode="decimal" id="ds${k}" autocomplete="off" maxlength="8" placeholder="رقم" value="${esc(typed(k))}" aria-label="${title}: رقم تاني"><i>${unit}</i></label></div></div>`;
  let note="";
  if(discOver(n.sub))note=overTxt(n.sub);
  else if(d&&n.src!=="manual"&&n.src!=="manual_amount"&&n.rows[0])note=`خصمك (${esc(manTxt(d))}) ما اتحسبش، لأن ${esc(n.rows[0].t)} أكبر.`;
  return `<div class="dsbox"><b>الخصم</b>${hasV6()?line("amt","خصم بالقيمة"," ج",[50,70,100]):""}${line("pct","خصم بالنسبة","%",[5,10,15])}${note?`<div class="dsnote" id="dsnote">${note}</div>`:""}</div>`;
}
function wireDisc(bx,draw){
  bx.querySelectorAll("[data-dk]").forEach(b=>b.onclick=()=>{setDisc(b.dataset.dk,Number(b.dataset.dv));draw()});
  for(const k of ["amt","pct"]){const i=$("#ds"+k);if(i)i.oninput=()=>{
    const t=norm(i.value).replace(/[٫,]/g,".").replace(/[^\d.]/g,"").replace(/^(\d*\.?\d{0,2}).*$/,"$1"),v=Number(t)||0;
    if(k==="pct"&&v>100)setDisc(k,100,"100");else setDisc(k,v,t);draw()}}
}

/* ---------- أوبن داي ----------
   S.od: أوبن داي النهارده بتاع الموظف · S.onOd: المكان اللي بيبيع منه لو هو أوبن داي · S.odHome: اختار يبيع من الفرع · S.homeLoc: الفرع
   الأوبن داي لصفحة البيع بس. باقي الصفحات بتفضل على الفرع */
async function loadOd(){
  const me=S.me,r=await within(sb.rpc("app_od_mine"),5000);
  if(S.me!==me&&me||!r||r.error&&!r.error.code)return;
  S.v6=!noFn(r.error);
  const o=!r.error&&r.data&&r.data.found&&r.data.location_id?r.data:null,old=S.od;
  if((o&&o.id)===(old&&old.id)&&(o&&o.location_id)===(old&&old.location_id)){S.od=o;return}
  if(!S.me){S.od=o;return}
  if(o)await refreshStock().catch(()=>{});
  if(S.me!==me)return;
  /* اتغيّر والكاشير فاتح: الفاتورة اللي فيها أصناف بتفضل على مكانها لحد ما الموظف يبدّل */
  if(saleBusy)return;
  if(old&&!S.odHome){const home=S.onOd?S.homeLoc:S.loc,f=cartFit(home);applyFit(f,old.location_id,home);S.od=o;S.odHome=!!(o&&S.cart.size);
    if(S.view==="sell")render();redrawCart();toast("الأوبن داي خلص. البيع دلوقتي من رصيد الفرع"+(f.lost.length?". اتشال من الفاتورة: "+f.lost.map(lostTxt).join("، "):""),!!f.lost.length);return}
  S.od=o;if(o&&S.cart.size)S.odHome=true;
  if(S.view==="sell"&&!navCur.sub&&!navLayer())render();
  if(o)toast("عندك أوبن داي النهارده: "+o.name);
}
/* قبل رسم أي صفحة: المكان الصح للصفحة دي */
function odLoc(){
  const o=S.od,sell=S.view==="sell";
  if(o&&!S.locs.some(l=>l.id===o.location_id))S.locs=[...S.locs,{id:o.location_id,name:o.name}];
  if(sell&&o&&!S.onOd&&S.loc===o.location_id){S.onOd=S.loc;S.odHome=false;S.homeLoc=o.home||S.me.location_id||(myLocs().find(l=>l.id!==S.loc)||{}).id}
  if(sell&&o&&!S.odHome){if(S.loc!==o.location_id)S.homeLoc=S.loc;S.loc=S.onOd=o.location_id}
  else if(S.onOd){if(S.loc===S.onOd&&S.homeLoc)S.loc=S.homeLoc;S.onOd=null}
}
function odReset(){if(S.onOd&&S.homeLoc)S.loc=S.homeLoc;Object.assign(S,{od:null,onOd:null,odHome:false,homeLoc:null,v6:undefined});S.gifts.clear();for(const k in DISCOUNT)delete DISCOUNT[k]}
/* الفاتورة على مكان تاني: اللي يكفي بس، والناقص بيرجع في lost */
function cartFit(loc){
  const {cart,gifts}=S,lost=[];S.cart=new Map();S.gifts=new Map();
  const put=(from,to,gift)=>{for(const [id,q] of from){const n=Math.min(q,Math.max(0,freeQty(id,loc)||0));if(n)to.set(id,n);if(n<q)lost.push({p:S.byId.get(id),q,n,gift})}};
  put(cart,S.cart);put(gifts,S.gifts,true);
  const r={cart:S.cart,gifts:S.cart.size?S.gifts:new Map(),lost};S.cart=cart;S.gifts=gifts;return r;
}
const lostTxt=x=>(x.gift?"هدية ":"")+x.p.name+(x.n?` (${num(x.q-x.n)} من ${num(x.q)})`:"");
function applyFit(f,from,to){
  S.saleReq=null;S.cart=f.cart;S.gifts=f.gifts;DISCOUNT[to]=DISCOUNT[from];delete DISCOUNT[from];
}
function odGo(on){
  if(!S.od||!!S.onOd===on)return;
  const to=on?S.od.location_id:S.homeLoc,had=S.cart.size,name=on?"الأوبن داي":"رصيد الفرع";
  const f=cartFit(to),go=()=>{closeSheet();applyFit(f,S.loc,to);S.odHome=!on;render();toast("البيع من "+name+(had&&S.cart.size?". الفاتورة اتنقلت":""))};
  if(!f.lost.length)return go();
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box" role="alertdialog" aria-labelledby="odh"><h2 id="odh">في أصناف مش هتكفي في ${name}</h2>
    ${f.lost.map(x=>`<div class="line">${picOf(x.p)?`<img src="${picUrl(x.p)}" alt="">`:""}<div class="nm">${esc(x.p.name)}<div class="muted">${x.gift?"هدية · ":""}في الفاتورة ${num(x.q)} · المتاح هناك ${num(x.n)}</div></div></div>`).join("")}
    <div class="odacts"><button type="button" class="btn cta" id="cc">خلّي الفاتورة زي ما هي</button><button type="button" class="btn ghost" id="odok">${f.cart.size?"بدّل وانقل المتاح بس":"بدّل وفضّي الفاتورة"}</button></div></div></div>`);
  const sh=$("#sh");sh.onclick=e=>{if(e.target===sh)closeSheet()};$("#cc").onclick=closeSheet;$("#odok").onclick=go;
}
function odSwitch(host){
  if(!S.od){host.innerHTML="";return}
  const on=!!S.onOd,home=S.onOd?S.homeLoc:S.loc;
  host.innerHTML=`<div class="odsw" role="group" aria-label="بتبيع من">${[[true,"أوبن داي",S.od.name],[false,"رصيد الفرع",locShort(home)||S.od.home_name||""]].map(([k,t,n])=>`<button type="button" data-od="${k?1:0}" aria-pressed="${on===k}"><b>${t}</b><small>${esc(n)}</small></button>`).join("")}</div>`;
  host.querySelectorAll("[data-od]").forEach(b=>b.onclick=()=>odGo(b.dataset.od==="1"));
}
const odTick=()=>{if(S.me&&S.view==="sell"&&!document.hidden&&canEdit("sell"))loadOd()};
setInterval(odTick,3e5);document.addEventListener("visibilitychange",odTick);
