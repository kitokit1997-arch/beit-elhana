/* ---------- فاتورة العميل: عرض، طباعة، صورة للمشاركة، ورسالة واتساب. اسم الموظف مش بيظهر في أي واحدة فيهم ---------- */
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

/* x: فاتورة {id,loc,at,items:[{name,size,qty,price}],sub,disc,parts:[[سبب الخصم,مبلغ]],ship,cashback,gift,total,pay,paid,cust} */
const r2=n=>Math.round(+(Number(n)*100).toFixed(6))/100;
const branchName=id=>String(locName(id)).split(" - ")[0];
const saleNo=x=>x.id?String(x.id).slice(-6).toUpperCase():"";
const saleWhen=x=>new Date(x.at).toLocaleString("ar-EG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Cairo"});
/* الخصم بأسبابه. أي باقي من غير سبب متسجل بيتكتب "خصم" */
function discLines(x){
  const l=(x.parts||[]).filter(([,v])=>v>0),rest=r2(x.disc-l.reduce((a,[,v])=>a+v,0));
  return rest>0?[["خصم",rest],...l]:l;
}
function receiptRows(x){
  const cut=discLines(x).map(([t,v])=>[t,"− "+money2(v)]);
  if(x.ship>0)cut.push(["التوصيل",money2(x.ship)]);
  if(x.cashback>0)cut.push(["من رصيد الكاش باك","− "+money2(x.cashback)]);
  return cut.length?[["المجموع",money2(x.sub)],...cut]:[];
}
/* هدايا الفاتورة بالاسم من غير سعر: هدية طلب الموقع (gift) وهدايا الكاشير (gifts) */
const giftItems=l=>(l||[]).map(g=>{const p=S.byId.get(g.product_id);return {name:p?[p.name,p.size_label].filter(Boolean).join(" "):g.name||"هدية",qty:Number(g.qty)||1}});
const giftNames=x=>[...(x.gift?[x.gift]:[]),...(x.gifts||[]).map(g=>g.name+(g.qty>1?" × "+num(g.qty):""))];
const paidRows=x=>x.pay==="cash"&&x.paid>=x.total?[["المدفوع",money2(x.paid)],["الباقي",money2(r2(x.paid-x.total))]]:[];
function receiptHtml(x){
  const rr=l=>l.map(([t,v])=>`<div class="rr"><span>${esc(t)}</span><span>${esc(v)}</span></div>`).join("");
  return `<div class="receipt"><img class="rlogo" src="brand.webp" alt="" width="76" height="70"><div class="rh">بيت الهنا</div><div>فرع ${esc(branchName(x.loc))}</div><div>${esc(saleWhen(x))}</div>
  ${x.id?`<div>فاتورة رقم <span dir="ltr">${esc(saleNo(x))}</span></div>`:""}${x.cust&&x.cust.name?`<div>العميل: ${esc(x.cust.name)}</div>`:""}
  <table><tbody>${x.items.map(i=>`<tr><td>${esc([i.name,i.size].filter(Boolean).join(" "))}<br>${num(i.qty)} × ${money2(i.price)}</td><td>${money2(i.qty*i.price)}</td></tr>`).join("")}${giftNames(x).map(g=>`<tr class="rgift"><td>${esc(g)}</td><td>هدية</td></tr>`).join("")}</tbody></table>
  ${rr(receiptRows(x))}<div class="rr rt"><span>الإجمالي</span><span>${money2(x.total)}</span></div>${rr([["الدفع",PAY[x.pay]||"—"],...paidRows(x)])}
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
  const paint=live=>{
    let y=26;c.direction="rtl";c.fillStyle="#07292A";
    const font=(s,w)=>{c.font=`${w} ${s}px ${F}`};
    const mid=(t,s,w=400)=>{font(s,w);c.textAlign="center";for(const l of wrap(t,W-2*M)){y+=s*1.55;if(live)c.fillText(l,W/2,y-s*.4)}};
    const pair=(a,b,s,w=400)=>{font(s,w);const l=wrap(a,W-2*M-c.measureText(b).width-24);
      l.forEach((t,i)=>{y+=s*1.6;if(!live)return;c.textAlign="right";c.fillText(t,W-M,y-s*.45);if(!i){c.textAlign="left";c.fillText(b,M,y-s*.45)}})};
    const rule=()=>{y+=16;if(live){c.strokeStyle="#9DB5B3";c.lineWidth=2;c.setLineDash([8,7]);c.beginPath();c.moveTo(M,y);c.lineTo(W-M,y);c.stroke();c.setLineDash([])}y+=12};
    if(logo){const h=130,w=logo.width*h/logo.height;if(live)c.drawImage(logo,(W-w)/2,y,w,h);y+=h+6}
    mid("بيت الهنا",40,800);mid("فرع "+branchName(x.loc),27,700);mid(saleWhen(x),25);
    if(x.id)mid("فاتورة رقم \u2066"+saleNo(x)+"\u2069",25);
    if(x.cust&&x.cust.name)mid("العميل: "+x.cust.name,25);
    rule();
    x.items.forEach(i=>{pair([i.name,i.size].filter(Boolean).join(" "),money2(i.qty*i.price),27,700);if(live)c.fillStyle="#546E6B";pair(num(i.qty)+" × "+money2(i.price),"",23);c.fillStyle="#07292A";y+=6});
    giftNames(x).forEach(g=>{pair(g,"هدية",27,700);y+=6});
    rule();receiptRows(x).forEach(([a,b])=>pair(a,b,26));
    pair("الإجمالي",money2(x.total),36,800);pair("الدفع",PAY[x.pay]||"—",26);paidRows(x).forEach(([a,b])=>pair(a,b,26));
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
    ...(x.id?["فاتورة رقم "+saleNo(x)]:[]),"فرع "+branchName(x.loc),saleWhen(x),"",
    ...x.items.map(i=>"• "+[i.name,i.size].filter(Boolean).join(" ")+" × "+i.qty+" = "+m(i.qty*i.price)),
    ...giftNames(x).map(g=>"🎁 هدية: "+g.replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d))),
    ...discLines(x).map(([t,v])=>t.replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace("٫",".").replace("٪","%")+": "+m(v)),...(x.ship>0?["التوصيل: "+m(x.ship)]:[]),...(x.cashback>0?["من رصيد الكاش باك: "+m(x.cashback)]:[]),
    "*الإجمالي: "+m(x.total)+"*","الدفع: "+(PAY[x.pay]||"—"),""];
  if(c.earned_points>0)L.push("أضفنا إلى رصيدك "+new Intl.NumberFormat("en-US").format(Math.round(c.earned_points))+" نقطة"+(c.earned_cashback>0?" و"+m(c.earned_cashback)+" كاش باك":"")+" 🎁");
  L.push(c.token?"أكمل تسجيل حسابك من هنا لتحتفظ بنقاطك وتستفيد من هداياك:":c.name?"تابع نقاطك وهداياك من حسابك:":"موقعنا:",joinLink(c));
  return "https://wa.me/"+(isPhone(ph)?"2"+ph:"")+"?text="+encodeURIComponent(L.join("\n"));
}

/* ---------- النوافذ ---------- */
/* emp للإدارة بس، ومكتوب برة ورقة العميل */
function receiptSheet(x,emp){
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box rcbox">${receiptHtml(x)}
  ${emp?`<div class="muted noprint rcemp">البائع: ${esc(emp)} (مش بيظهر للعميل)</div>`:""}
  <div class="rcacts noprint"><a class="btn wa" href="${esc(waLink(x))}" target="_blank" rel="noopener">${ic.wa} واتساب</a><button class="btn cta" id="shr">مشاركة</button><button class="btn" id="pr">طباعة</button><button class="btn ghost" id="cc">إغلاق</button></div></div></div>`);
  const sh=$("#sh");sh.onclick=e=>{if(e.target===sh)closeSheet()};
  $("#cc").onclick=closeSheet;$("#pr").onclick=()=>window.print();wireShare($("#shr"),x);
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
async function receiptFromSale(row){
  try{
    if(typeof row==="string")row=(await rows(sb.from("sales").select("*").eq("id",row)))[0];
    if(!row)throw new Error("الفاتورة مش موجودة");
    /* اسم العميل وهدية الطلب حسب صلاحية الموظف. لو مش مسموح الفاتورة بتطلع من غيرهم */
    const [its,card,ord,gf]=await Promise.all([rows(sb.from("sale_items").select("*").eq("sale_id",row.id)),
      row.customer_id?sb.rpc("app_customer_card",{p_id:row.customer_id}).then(r=>r.data&&r.data.found?r.data:null):null,
      can("ord")?sb.from("orders").select("name,phone,subtotal,shipping,discount,cashback_used,gift_name").eq("sale_id",row.id).limit(1).then(r=>(r.data||[])[0]):null,
      S.v6?sb.from("sale_gifts").select("product_id,name,qty").eq("sale_id",row.id).then(r=>r.data||[],()=>[]):[],
      need("settings").catch(()=>{}),loadDiscNotes([row])]);
    const miss=its.map(i=>i.product_id).filter(id=>!S.byId.has(id));
    const old=new Map(miss.length?(await rows(sb.from("products").select("id,name,size_label").in("id",miss))).map(p=>[p.id,p]):[]);
    const items=its.map(i=>{const p=S.byId.get(i.product_id)||old.get(i.product_id)||{};return {name:p.name||"صنف",size:p.size_label||"",qty:i.qty,price:Number(i.price)||0}});
    const sum=r2(items.reduce((a,i)=>a+i.qty*i.price,0)),n=v=>Number(v)||0;
    receiptSheet({id:row.id,loc:row.location_id,at:row.created_at,pay:row.pay_method,items,total:n(row.total),
      sub:ord?n(ord.subtotal)||sum:row.subtotal==null?sum:n(row.subtotal),disc:n(ord?ord.discount:row.discount_amount),
      parts:ord?[]:saleParts(row),ship:n(ord&&ord.shipping),cashback:n(ord&&ord.cashback_used),gift:ord&&ord.gift_name||"",gifts:giftItems(gf),
      cust:card?{name:card.name,phone:card.phone}:ord?{name:ord.name,phone:ord.phone}:null},can("rep")?row.employee:"");
  }catch(e){toast(e.message,true)}
}
/* اسم الخصم من مصدره: manual يدوي · manager خصم المدير · level مستوى العميل · code كود. الاسم اللي المدير كتبه بيتسجل برقم الخصم */
const discNotes=new Map(),pTxt=p=>num(Math.round((Number(p)||0)*100)/100)+"٪";
function discT({source,percent,note,disc_id,code}){
  if(note&&disc_id)discNotes.set(disc_id,note);
  const n=note||discNotes.get(disc_id)||"",p=Number(percent)>0?" "+pTxt(percent):"";
  return source==="manager"?`خصم${p} من المدير${n?": "+n:""}`:source==="level"?"خصم مستوى العميل":source==="code"?("خصم كود "+(code||"")).trim():source==="manual_amount"?"خصم إضافي":"خصم إضافي"+p;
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
