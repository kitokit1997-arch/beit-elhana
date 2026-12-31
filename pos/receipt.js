/* ---------- فاتورة العميل: عرض، طباعة، صورة للمشاركة، ورسالة واتساب. هوية البائع والعميل محفوظة في كل صيغ الفاتورة ---------- */
const PAY={cash:"نقدي",instapay:"إنستاباي",vodafone:"فودافون كاش"};
const siteUrl=()=>S.settings.get("site_qr_url")||"https://beit-elhana-live.vercel.app/";
/* العنوان المكتوب جنب الكيو آر: من غير https، وبيتكسر بعد النقطة والشرطة لو طويل */
const siteParts=()=>siteUrl().replace(/^https?:\/\//i,"").replace(/\/$/,"").match(/[^.\/?&-]*[.\/?&-]?/g).filter(Boolean);
/* كيو آر: كل صف في الرمز خطوط أفقية، فالرسمة صغيرة وسريعة */
function qrRuns(text,fn){
  const q=qrcode(0,"M");q.addData(String(text));q.make();const n=q.getModuleCount();
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(!q.isDark(y,x))continue;let w=1;while(x+w<n&&q.isDark(y,x+w))w++;fn(x,y,w);x+=w}
  return n;
}
function qrSvg(text){
  let d="";
  try{const n=qrRuns(text,(x,y,w)=>{d+=`M${x+2} ${y+2}h${w}v1h-${w}z`})+4;
    return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${d}"/></svg>`}
  catch(e){return `<span class="muted">تعذر توليد الكود</span>`}
}
function qrDraw(ctx,text,x,y,size){
  const runs=[],n=qrRuns(text,(...r)=>runs.push(r)),cell=Math.floor(size/(n+4))||size/(n+4),off=(size-cell*n)/2;
  ctx.save();ctx.fillStyle="#fff";ctx.fillRect(x,y,size,size);ctx.fillStyle="#000";
  runs.forEach(([cx,cy,w])=>ctx.fillRect(x+off+cx*cell,y+off+cy*cell,w*cell,cell));ctx.restore();
}

/* x: فاتورة {id,no,web,loc,at,items:[{name,size,qty,price,image}],sub,disc,parts:[[سبب الخصم,مبلغ]],ship,cashback,adj,gift,total,pay,paid,cust,ret:{v},status} */
const r2=n=>Math.round(+(Number(n)*100).toFixed(6))/100;
const branchName=id=>String(locName(id)).split(" - ")[0];
const saleNo=x=>x.no?String(x.no):x.id?String(x.id).slice(-6).toUpperCase():"";
const placeT=x=>x.web?"طلب من الموقع":(SALE_CHANNELS[x.channel||"branch"]||"بيع من الفرع")+" · "+branchName(x.loc);
const RC_TZ={timeZone:"Africa/Cairo"};
const saleDay=x=>new Date(x.at).toLocaleDateString("ar-EG-u-nu-latn",{day:"numeric",month:"long",year:"numeric",...RC_TZ});
const saleTime=x=>new Date(x.at).toLocaleTimeString("ar-EG-u-nu-latn",{hour:"numeric",minute:"2-digit",...RC_TZ});
const saleWhen=x=>new Date(x.at).toLocaleString("ar-EG-u-nu-latn",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Cairo"});
/* الخصم بأسبابه. أي باقي من غير سبب متسجل بيتكتب "خصم" */
function discLines(x){
  const l=(x.parts||[]).filter(([,v])=>v>0),rest=r2(x.disc-l.reduce((a,[,v])=>a+v,0));
  return rest>0?[["خصم",rest],...l]:l;
}
function receiptRows(x){
  const cut=discLines(x).map(([t,v])=>[t,"− "+money2(v)]);
  if(x.ship>0)cut.push(["التوصيل",money2(x.ship)]);
  if(x.cashback>0)cut.push(["من رصيد الكاش باك","− "+money2(x.cashback)]);
  if(x.adj)cut.push(["التوصيل وتعديلات الطلب",(x.adj<0?"− ":"")+money2(Math.abs(x.adj))]);
  return cut.length?[["المجموع",money2(x.sub)],...cut]:[];
}
/* هدايا الفاتورة بالاسم من غير سعر: هدية طلب الموقع (gift) وهدايا الكاشير (gifts) */
const giftItems=l=>(l||[]).map(g=>{const p=S.byId.get(g.product_id);return {name:p?[p.name,p.size_label].filter(Boolean).join(" "):g.name||"هدية",qty:Number(g.qty)||1}});
const giftNames=x=>[...(x.gift?[x.gift]:[]),...(x.gifts||[]).map(g=>g.name+(g.qty>1?" × "+num(g.qty):""))];
const paidRows=x=>!x.collection&&x.pay==="cash"&&x.paid>=x.total?[["المدفوع",money2(x.paid)],["الباقي",money2(r2(x.paid-x.total))]]:[];
/* المرتجع: v قيمته لو معروفة */
const retT=x=>!x.ret?"":x.ret.all||x.ret.v>=x.total&&x.total>0?"الفاتورة دي اترجعت كلها":x.ret.v>0?"اترجع منها "+money2(x.ret.v):"عليها مرتجع";
const retRows=x=>x.ret&&x.ret.v>0?[["المرتجع","− "+money2(x.ret.v)]]:[];
/* صورة الصنف: من الفاتورة نفسها، أو من الكتالوج بالاسم والحجم */
function rcPic(i){
  const p=S.byId.get(i.pid)||S.prods.find(p=>p.name===i.name&&(p.size_label||"")===(i.size||"")),src=p&&picOf(p)?picUrl(p):i.image?thumb(i.image):"";
  return `<span class="rc-pic" aria-hidden="true">${src?`<img src="${src}" alt="">`:ic.box}</span>`;
}
const receiptIdentity=x=>[
  ...(x.executor?[["منفذ الصرف",x.executor]]:[]),...(x.dispatched_at?[["وقت الخروج مع الشحن",saleWhen({at:x.dispatched_at})]]:[]),
  ...(x.seller?[["البائع",x.seller]]:[]),...(x.seller_code?[["كود البائع",x.seller_code]]:[]),
  ...(x.cust?.name?[["العميل",x.cust.name]]:[]),...(x.cust?.phone?[["تليفون العميل",x.cust.phone]]:[]),...(x.cust?.code?[["كود العميل",x.cust.code]]:[])
];
function receiptPaymentRows(x){if(!x.collection)return x.pay||!x.web?[["الدفع",PAY[x.pay]||"—"]]:[];const c=x.collection;const labels={unconfirmed:"التحصيل غير مؤكد",partial:"محصل جزئيًا",paid:"محصل بالكامل",carrier:"مبلغ لدى شركة الشحن",refund_due:"مبلغ مطلوب رده",refunded:"تم رد التحصيل"};return [["طريقة السداد المتوقعة",PAY[x.pay]||"—"],["حالة التحصيل",labels[c.status]||"التحصيل غير مؤكد"],["صافي المحصل المثبت",money2(c.net_received)],["المتبقي",money2(c.remaining)],...(Number(c.refund_due)>0?[["مبلغ مطلوب رده",money2(c.refund_due)]]:[]),...(Number(c.carrier_held)>0?[["لدى شركة الشحن",money2(c.carrier_held)]]:[])];}
function receiptHtml(x){
  const rr=l=>l.map(([t,v])=>`<div class="rr"><span>${esc(t)}</span><span>${esc(v)}</span></div>`).join("");
  const meta=[["التاريخ",saleDay(x)],["الساعة",saleTime(x)],...(saleNo(x)?[[x.web?"رقم الطلب":"رقم الفاتورة",`<bdi dir="ltr">${esc(saleNo(x))}</bdi>`]]:[])];
  const st=x.ret?`<div class="rc-st ret">${ic.undo}<b>${esc(retT(x))}</b></div>`:x.status?`<div class="rc-st ${x.status==="cancelled"?"ret":""}">${ic.bag}<b>حالة الطلب: ${esc(ORDST[x.status]||x.status)}</b></div>`:"";
  return `<div class="receipt"><div class="rc-hd"><img class="rlogo" src="brand.webp" alt="" width="76" height="70"><div><div class="rh">بيت الهنا</div><div class="rc-br">${esc(placeT(x))}</div></div></div>
  <div class="rc-meta">${meta.map(([t,v])=>`<div><span>${t}</span><b>${v}</b></div>`).join("")}</div>
  ${receiptIdentity(x).length?`<div class="rc-cu">${receiptIdentity(x).map(([t,v])=>`<div><span>${esc(t)}:</span> <b>${esc(v)}</b></div>`).join("")}</div>`:""}${x.status==="voided"?`<div class="rc-void">فاتورة ملغاة · ${esc(x.void_reason||"")}</div>`:st}
  <ul class="rc-its">${x.items.map(i=>`<li>${rcPic(i)}<span class="rc-nm"><b>${esc(i.name)}</b><small>${i.size?`${esc(i.size)} · `:""}${num(i.qty)} × ${money2(i.price)}</small></span><b class="rc-v">${money2(i.qty*i.price)}</b></li>`).join("")}${giftNames(x).map(g=>`<li class="rgift"><span class="rc-pic" aria-hidden="true">${GIFT_ICON}</span><span class="rc-nm"><b>${esc(g)}</b></span><b class="rc-v">هدية</b></li>`).join("")}</ul>
  <div class="rc-sum">${rr(receiptRows(x))}</div><div class="rr rt"><span>الإجمالي</span><span>${money2(x.total)}</span></div><div class="rc-sum">${rr([...receiptPaymentRows(x),...paidRows(x),...retRows(x)])}</div>
  <div class="rthx">شكرًا لزيارتك</div>
  <div class="rqr"><div><b>بيت الهنا</b><span dir="ltr">${siteParts().map(esc).join("<wbr>")}</span></div>${qrSvg(siteUrl())}</div></div>`;
}

/* ---------- الفاتورة صورة ---------- */
async function receiptPng(x){
  const W=720,M=44,F='Cairo,Tajawal,Tahoma,Arial,sans-serif',cv=document.createElement("canvas"),c=cv.getContext("2d");
  const [logo]=await Promise.all([new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src="brand.webp"}),
    ...[400,700,800].map(w=>document.fonts.load(w+" 28px Cairo","بيت 12").catch(()=>{}))]);
  const wrap=(t,max)=>{const out=[];let cur="";for(const w of String(t).split(/\s+/)){const n=cur?cur+" "+w:w;if(cur&&c.measureText(n).width>max){out.push(cur);cur=w}else cur=n}return [...out,cur]};
  /* مرتين بنفس الخطوات: الأولى بتحسب الطول والتانية بترسم */
  let band=0;const INK="#07292A",GREEN="#0F3D3E";
  const paint=live=>{
    let y=26;c.direction="rtl";c.fillStyle=INK;
    const font=(s,w)=>{c.font=`${w} ${s}px ${F}`};
    const mid=(t,s,w=400)=>{font(s,w);c.textAlign="center";for(const l of wrap(t,W-2*M)){y+=s*1.55;if(live)c.fillText(l,W/2,y-s*.4)}};
    const pair=(a,b,s,w=400)=>{font(s,w);const l=wrap(a,W-2*M-c.measureText(b).width-24);
      l.forEach((t,i)=>{y+=s*1.6;if(!live)return;c.textAlign="right";c.fillText(t,W-M,y-s*.45);if(!i){c.textAlign="left";c.fillText(b,M,y-s*.45)}})};
    const rule=()=>{y+=16;if(live){c.strokeStyle="#9DB5B3";c.lineWidth=2;c.setLineDash([8,7]);c.beginPath();c.moveTo(M,y);c.lineTo(W-M,y);c.stroke();c.setLineDash([])}y+=12};
    if(live){c.fillStyle=GREEN;c.fillRect(0,0,W,band);c.fillStyle="#E0A85C";c.fillRect(0,band,W,6)}
    if(logo){const h=112,w=logo.width*h/logo.height;if(live){c.fillStyle="#fff";c.beginPath();c.arc(W/2,y+82,82,0,7);c.fill();c.drawImage(logo,(W-w)/2,y+26,w,h)}y+=170}
    c.fillStyle="#fff";mid("بيت الهنا",40,800);mid(placeT(x),27,700);band=y+=20;c.fillStyle=INK;y+=22;mid(saleWhen(x),25);
    if(saleNo(x))mid((x.web?"طلب رقم":"فاتورة رقم")+" \u2066"+saleNo(x)+"\u2069",25);
    receiptIdentity(x).forEach(([t,v])=>mid(t+": "+v,25));if(x.status==="voided")mid("فاتورة ملغاة · "+(x.void_reason||""),26,800);
    rule();
    x.items.forEach(i=>{pair([i.name,i.size].filter(Boolean).join(" "),money2(i.qty*i.price),27,700);if(live)c.fillStyle="#546E6B";pair(num(i.qty)+" × "+money2(i.price),"",23);c.fillStyle="#07292A";y+=6});
    giftNames(x).forEach(g=>{pair(g,"هدية",27,700);y+=6});
    rule();receiptRows(x).forEach(([a,b])=>pair(a,b,26));
    y+=10;if(live){c.fillStyle=GREEN;c.beginPath();if(c.roundRect)c.roundRect(M-20,y,W-2*M+40,78,22);else c.rect(M-20,y,W-2*M+40,78);c.fill();c.fillStyle="#fff"}
    y+=8;pair("الإجمالي",money2(x.total),36,800);y+=20;c.fillStyle=INK;
    receiptPaymentRows(x).forEach(([a,b])=>pair(a,b,26));[...paidRows(x),...retRows(x)].forEach(([a,b])=>pair(a,b,26));
    mid("شكرًا لزيارتك",25);
    /* كيو آر الموقع صغير في الزاوية تحت، وجنبه الاسم والعنوان */
    y+=24;const q=198,tx=M+q+22,max=W-M-tx;if(live)qrDraw(c,siteUrl(),M,y,q);
    font(26,700);const lines=[""];
    for(const p of siteParts()){const i=lines.length-1;
      if(lines[i]&&c.measureText(lines[i]+p).width>max)lines.push(p);else lines[i]+=p}
    if(live){c.textAlign="left";let ty=y+(q-48-lines.length*36)/2+34;font(34,800);c.fillText("بيت الهنا",tx,ty);
      font(26,700);c.direction="ltr";lines.forEach((l,i)=>c.fillText(l,tx,ty+44+i*36,max));c.direction="rtl"}
    y+=Math.max(q,48+lines.length*36);
    return y+M/2;
  };
  const H=Math.ceil(paint(false));cv.width=W;cv.height=H;c.fillStyle="#fff";c.fillRect(0,0,W,H);paint(true);
  const blob=await new Promise(ok=>cv.toBlob(ok,"image/png"));
  if(!blob)throw new Error("الصورة ما اتعملتش");
  return new File([blob],"beit-elhana-"+(saleNo(x)||"receipt")+".png",{type:"image/png"});
}
/* الصورة بتتجهز قبل ما الموظف يدوس، لأن بعض الموبايلات بترفض المشاركة لو اتأخرت بعد الضغطة */
function wireShare(btn,x){
  let file=null;const make=()=>file??=receiptPng(x).catch(e=>{file=null;throw e});
  setTimeout(()=>{if(btn.isConnected)make().catch(()=>{})},350);
  btn.onclick=async()=>{
    btn.disabled=true;
    try{
      const f=await make();
      if(navigator.canShare&&navigator.canShare({files:[f]})){
        try{await navigator.share({files:[f]});return}catch(e){if(e.name==="AbortError")return}
      }
      const u=URL.createObjectURL(f),a=document.createElement("a");a.href=u;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);
      toast("الفاتورة اتحفظت صورة. ابعتها من الصور أو الملفات.");
    }catch(e){toast("الصورة ما اتعملتش. جرّب تاني.",true)}
    finally{btn.disabled=false}
  };
}

/* ---------- واتساب ---------- */
const phoneOf=v=>norm(v).replace(/\D/g,"").replace(/^20(?=1)/,"0");
const isPhone=v=>/^01[0125]\d{8}$/.test(v);
const joinLink=c=>c&&c.token?SITE_BASE+"/?join="+c.token:siteUrl();
/* رسالة العميل فصحى زي الموقع. من غير رقم، واتساب بيسأل تتبعت لمين */
function waLink(x){
  const c=x.cust||{},ph=phoneOf(c.phone),m=n=>new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(n)+" ج.م.";
  const L=["*بيت الهنا* 🌿",c.name?"مرحبًا "+c.name+"، شكرًا لتسوقك معنا.":"شكرًا لتسوقك معنا.","",
    ...(saleNo(x)?[(x.web?"طلب رقم ":"فاتورة رقم ")+saleNo(x)]:[]),placeT(x),saleWhen(x),...receiptIdentity(x).map(([t,v])=>t+": "+v),...(x.status==="voided"?["فاتورة ملغاة · "+(x.void_reason||"")]:[]),"",
    ...x.items.map(i=>"• "+[i.name,i.size].filter(Boolean).join(" ")+" × "+i.qty+" = "+m(i.qty*i.price)),
    ...giftNames(x).map(g=>"🎁 هدية: "+g),
    ...discLines(x).map(([t,v])=>t+": "+m(v)),...(x.ship>0?["التوصيل: "+m(x.ship)]:[]),...(x.cashback>0?["من رصيد الكاش باك: "+m(x.cashback)]:[]),...(x.adj?["التوصيل وتعديلات الطلب: "+m(x.adj)]:[]),
    "*الإجمالي: "+m(x.total)+"*",...receiptPaymentRows(x).map(([t,v])=>t+": "+v),...(x.ret&&x.ret.v>0?["المرتجع: "+m(x.ret.v)]:[]),""];
  if(c.earned_points>0)L.push("أضفنا إلى رصيدك "+new Intl.NumberFormat("en-US").format(Math.round(c.earned_points))+" نقطة"+(c.earned_cashback>0?" و"+m(c.earned_cashback)+" كاش باك":"")+" 🎁");
  L.push(c.token?"أكمل تسجيل حسابك من هنا لتحتفظ بنقاطك وتستفيد من هداياك:":c.name?"تابع نقاطك وهداياك من حسابك:":"موقعنا:",joinLink(c));
  return "https://wa.me/"+(isPhone(ph)?"2"+ph:"")+"?text="+encodeURIComponent(L.join("\n"));
}

/* ---------- النوافذ ---------- */
const RC_IC={share:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.500 8 12 3.500 16.500 8M5 12.500V20h14v-7.500"/></svg>',print:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V3.500h10V9M7 17H4.500A1.500 1.500 0 0 1 3 15.500v-5A1.500 1.500 0 0 1 4.500 9h15a1.500 1.500 0 0 1 1.500 1.500v5a1.500 1.500 0 0 1-1.500 1.500H17"/><path d="M7 14h10v6.500H7z"/></svg>'};
/* نافذة الفاتورة. body جوه نفس النافذة، فالتحميل والعرض سجل رجوع واحد */
function rcSheet(body,sh){
  if(!sh){document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"></div>`);sh=document.body.lastElementChild;sh.onclick=e=>{if(e.target===sh)closeSheet()}}
  sh.innerHTML=`<div class="box rcbox" role="dialog" aria-modal="true" aria-label="الفاتورة"><div class="rc-top noprint"><button type="button" class="chip" id="cc">→ رجوع</button><b>الفاتورة</b></div>${body}</div>`;
  sh.querySelector("#cc").onclick=closeSheet;return sh;
}
/* emp للمدير بس، ومكتوب برة ورقة العميل */
function receiptSheet(x,emp,sh){
  if(!x.seller&&emp)x.seller=emp;
  sh=rcSheet(`${receiptHtml(x)}

  <div class="rcacts noprint"><a class="btn wa" href="${esc(waLink(x))}" target="_blank" rel="noopener">${ic.wa}<span>واتساب</span></a><button class="btn cta" id="shr">${RC_IC.share}<span>مشاركة</span></button><button class="btn ghost" id="pr">${RC_IC.print}<span>طباعة</span></button></div>`,sh);
  sh.querySelector("#pr").onclick=()=>window.print();wireShare(sh.querySelector("#shr"),x);
}
/* فاتورة لسه بتتحمّل: load بيرجّع [x,اسم البائع] */
async function billSheet(load,sh){
  sh=rcSheet(`<div class="rc-load" role="status" aria-label="جاري تحميل الفاتورة"><i></i><i></i><i></i><i></i></div>`,sh);
  try{const [x,emp]=await load();if(sh.isConnected)receiptSheet(x,emp,sh)}
  catch(e){if(!sh.isConnected)return;
    rcSheet(`<div class="rc-err"><b>الفاتورة ما اتفتحتش</b><span class="muted">${esc(lat(e.message))}</span><button type="button" class="btn" id="rcre">جرّب تاني</button></div>`,sh);sh.querySelector("#rcre").onclick=()=>billSheet(load,sh)}
}
const RC_NONE="الفاتورة دي مش موجودة، أو مش مسموح لك تشوفها.";
/* فاتورة أو طلب بالرقم، من صفحة العميل. ctx: {cust,returned}. لو app_bill_get لسه مش في القاعدة بنقرا الفاتورة بالطريقة القديمة */
function openBill(kind,id,ctx={}){return billSheet(async()=>{
  const {data:b,error}=await sb.rpc("app_bill_get",{p_kind:kind,p_id:id});
  if(!error){if(!b||!b.items)throw new Error(RC_NONE);return billRead(b,ctx)}
  if(!noFn(error))throw error;
  const r=await (kind==="order"?orderRead(id):saleRead(id));
  if(ctx.cust)r[0].cust={...r[0].cust,...ctx.cust};
  if(ctx.returned)r[0].ret??={v:0};
  return r;
})}
function billRead(b,ctx){
  const n=v=>Number(v)||0,web=b.kind==="order",items=b.items.map(i=>({pid:i.product_id,name:i.name||"صنف",size:i.size_label||"",qty:n(i.qty),price:n(i.price),image:i.image}));
  const sub=b.subtotal==null?r2(items.reduce((a,i)=>a+i.qty*i.price,0)):n(b.subtotal),disc=n(b.discount),total=n(b.total),ship=n(b.shipping),cashback=n(b.cashback_used);
  return [{id:b.id,no:b.no,web,loc:b.location_id||b.place,at:b.at,pay:b.pay_method,collection:b.collection,executor:b.fulfillment?.executor,dispatched_at:b.fulfillment?.dispatched_at,items,sub,disc,parts:disc>0&&b.disc_source?[[discT({source:b.disc_source,percent:b.disc_percent}),disc]]:[],
    ship,cashback,adj:r2(total-(sub-disc+ship-cashback)),total,gifts:(b.gifts||[]).map(g=>({name:g.name,qty:n(g.qty)||1})),status:b.status==="voided"?"voided":web?b.status:b.collection?b.order_status||"":"",seller:b.employee||"",seller_code:b.seller_code||"",channel:b.channel,void_reason:b.void_reason,
    ret:n(b.returned)>0||n(b.returns)>0||b.status==="returned"||ctx.returned?{v:n(b.returned),all:b.status==="returned"}:null,cust:b.cust_name||b.cust_phone||ctx.cust?{name:b.cust_name,phone:b.cust_phone,code:b.cust_code,...ctx.cust}:null},b.employee||""];
}
async function orderRead(id){
  const o=(await rows(sb.from("orders").select("*,order_items(*)").eq("id",id)))[0],n=v=>Number(v)||0;
  if(!o)throw new Error(can("ord")?RC_NONE:"طلبات الموقع بتتفتح لما القاعدة تتحدّث، أو من حساب معاه صفحة الطلبات.");
  await need("settings").catch(()=>{});
  const items=(o.order_items||[]).map(i=>({pid:i.product_id,name:i.name,size:i.size_label||"",qty:n(i.qty),price:n(i.unit_price)}));
  return [{id:o.id,no:o.order_no,web:true,at:o.placed_at,items,sub:n(o.subtotal)||r2(items.reduce((a,i)=>a+i.qty*i.price,0)),disc:n(o.discount),ship:n(o.shipping),cashback:n(o.cashback_used),total:n(o.total),gift:o.gift_name||"",status:o.status,cust:{name:o.name,phone:o.phone}},""];
}
/* بعد البيع. shown = الإجمالي اللي الكاشير شافه في السلة */
function doneSheet(x,shown){
  if(shown!==undefined&&Math.abs(shown-x.total)>=.01){
    document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box donebox" role="alertdialog" aria-labelledby="dfh"><h2 id="dfh">استنى، الإجمالي اتغيّر</h2>
      <div>الفاتورة كانت مكتوب فيها ${money2(shown)}، والفاتورة اتسجلت بـ</div><div class="bigtotal bad">${money2(x.total)}</div>
      <div><b>حصّل من العميل ${money2(x.total)}</b>${x.pay==="cash"&&x.paid>0?` ${x.paid>=x.total?"الباقي له "+money2(r2(x.paid-x.total)):"لسه ناقص "+money2(r2(x.total-x.paid))}.`:""}</div>
      <button class="btn cta" id="dfok">تمام، افتح الفاتورة</button></div></div>`);
    $("#dfok").onclick=()=>{closeSheet();doneSheet(x)};$("#dfok").focus();return;
  }
  const c=x.cust;
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box donebox"><svg class="tick" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29"/><path d="m19 33 9 9 18-20"/></svg>
    <h2>تم البيع</h2><div class="bigtotal">${money2(x.total)}</div>
    ${c?`<div class="ptsline"><b>${esc(c.name)}</b> كسب <b>${num(Math.round(c.earned_points||0))}</b> نقطة${c.earned_cashback>0?` و<b>${money2(c.earned_cashback)}</b> كاش باك`:""}<div class="muted">رصيده دلوقتي ${num(Math.round(c.points||0))} نقطة · ${c.registered?"مسجل على الموقع":"لسه ما سجلش على الموقع، اللينك في الرسالة"}</div></div>`:`<div class="muted">من غير بيانات عميل، فمفيش نقاط.</div>`}
    <a class="btn wa" id="wago" href="${esc(waLink(x))}" target="_blank" rel="noopener">${ic.wa} ابعت الفاتورة واتساب</a>
    <button class="btn cta" id="nx">${ic.scan} بيعة جديدة</button><div class="rcacts"><button class="btn ghost" id="shr">مشاركة صورة</button><button class="btn ghost" id="pr">عرض وطباعة</button></div><button class="btn ghost" id="cc">إغلاق</button></div></div>`);
  $("#cc").onclick=closeSheet;$("#nx").onclick=()=>{closeSheet();openScan()};$("#pr").onclick=()=>{closeSheet();receiptSheet(x)};wireShare($("#shr"),x);
}
/* فاتورة قديمة من جدول المبيعات: الصف كله أو رقمه بس */
function receiptFromSale(row){return openBill("sale",typeof row==="string"?row:row.id)}
async function saleRead(row){
    if(typeof row==="string")row=(await rows(sb.from("sales").select("*").eq("id",row)))[0];
    if(!row)throw new Error(RC_NONE);
    /* اسم العميل وهدية الطلب حسب صلاحية الموظف. لو مش مسموح الفاتورة بتطلع من غيرهم */
    const [its,card,ord,gf,rt]=await Promise.all([rows(sb.from("sale_items").select("*").eq("sale_id",row.id)),
      row.customer_id?sb.rpc("app_customer_card",{p_id:row.customer_id}).then(r=>r.data&&r.data.found?r.data:null):null,
      can("ord")?sb.from("orders").select("name,phone,subtotal,shipping,discount,cashback_used,gift_name").eq("sale_id",row.id).limit(1).then(r=>(r.data||[])[0]):null,
      S.v6?sb.from("sale_gifts").select("product_id,name,qty").eq("sale_id",row.id).then(r=>r.data||[],()=>[]):[],
      sb.from("returns").select("total,status").eq("sale_id",row.id).then(r=>(r.data||[]).filter(x=>x.status==="posted"),()=>[]),
      need("settings").catch(()=>{}),loadDiscNotes([row])]);
    const miss=its.map(i=>i.product_id).filter(id=>!S.byId.has(id));
    const old=new Map(miss.length?(await rows(sb.from("products").select("id,name,size_label").in("id",miss))).map(p=>[p.id,p]):[]);
    const items=its.map(i=>{const p=S.byId.get(i.product_id)||old.get(i.product_id)||{};return {pid:i.product_id,name:p.name||"صنف",size:p.size_label||"",qty:i.qty,price:Number(i.price)||0}});
    const sum=r2(items.reduce((a,i)=>a+i.qty*i.price,0)),n=v=>Number(v)||0;
    return [{id:row.id,seller:row.employee,seller_code:row.seller_code,channel:row.channel,status:row.voided_at?"voided":"",void_reason:row.void_reason,loc:row.location_id,at:row.created_at,pay:row.pay_method,items,total:n(row.total),
      sub:ord?n(ord.subtotal)||sum:row.subtotal==null?sum:n(row.subtotal),disc:n(ord?ord.discount:row.discount_amount),
      parts:ord?[]:saleParts(row),ship:n(ord&&ord.shipping),cashback:n(ord&&ord.cashback_used),gift:ord&&ord.gift_name||"",gifts:giftItems(gf),
      cust:card?{name:card.name,phone:card.phone,code:card.code}:ord?{name:ord.name,phone:ord.phone}:null,ret:rt.length?{v:r2(rt.reduce((a,r)=>a+n(r.total),0))}:null},row.employee||""];
}
/* اسم الخصم من مصدره: manual يدوي · manager خصم المدير · level مستوى العميل · code كود. الاسم اللي المدير كتبه بيتسجل برقم الخصم */
const discNotes=new Map(),pTxt=p=>num(Math.round((Number(p)||0)*100)/100)+"%";
function discT({source,percent,note,disc_id,code}){
  if(note&&disc_id)discNotes.set(disc_id,note);
  const n=note||discNotes.get(disc_id)||"",p=Number(percent)>0?" "+pTxt(percent):"";
  return source==="campaign_amount"?"عرض الفرع":source==="manager"?`خصم${p} من المدير${n?": "+n:""}`:source==="level"?"خصم مستوى العميل":source==="code"?("خصم كود "+(code||"")).trim():source==="manual_amount"?"خصم إضافي":"خصم إضافي"+p;
}
/* أجزاء خصم الفاتورة، من رد البيع أو من صف المبيعات. مجموعهم = الخصم كله */
function saleDisc(s){
  const n=v=>Number(v)||0,all=n(s.discount_amount??s.discount),percent=n(s.discount_pct??s.disc_percent),mgr=n(s.mgr_discount),level=n(s.level_discount);
  /* فواتير قديمة: خصم الكود ما كانش متسجل لوحده */
  const code=s.code&&!s.disc_source&&!level&&!n(s.code_discount)&&s.subtotal!=null?Math.max(0,r2(all-r2(n(s.subtotal)*percent/100))):n(s.code_discount);
  return [{source:"manager",amount:mgr,percent,disc_id:s.disc_id,note:s.disc_note},{source:"level",amount:level},{source:"code",amount:code,code:s.code},
    {source:"manual",amount:r2(all-mgr-level-code),percent:s.disc_source&&s.disc_source!=="manual_amount"?percent:0}].filter(x=>x.amount>0);
}
const saleParts=s=>saleDisc(s).map(x=>[discT(x),x.amount]);
/* أسماء خصومات المدير بتاعة فواتير قديمة. للي معاه التقرير، ولغيره الخصم بيتكتب من غير الاسم */
async function loadDiscNotes(sales){
  const need=sales.filter(s=>s.disc_id&&!discNotes.has(s.disc_id));if(!need.length||!can("rep"))return;
  const months=[...new Set(need.map(s=>cairoInput(s.created_at).slice(0,7)))];
  await Promise.all(months.map(async m=>{const {data}=await sb.rpc("app_disc_report",{p_year:+m.slice(0,4),p_month:+m.slice(5)});(data||[]).forEach(discT)})).catch(()=>{});
  need.forEach(s=>{if(!discNotes.has(s.disc_id))discNotes.set(s.disc_id,"")});
}
