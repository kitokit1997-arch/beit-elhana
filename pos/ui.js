/* ---------- مكونات مشتركة: صف المنتج، القايمة، الأصناف المختارة، التبويبات ---------- */
/* صف واحد لكل منتج. act (زي 'data-add') بيخلي الصورة والاسم والكيو آر زرار واحد قيمته رقم المنتج. من غيره الكيو آر بيفتح الملصق */
function prodRow(p,{right="",sub="",cls="",act="",disabled=false}={}){
  const qr=`${qrOf(p.code)}<b dir="ltr">${esc(p.code)}</b>`,
    main=`<span class="ppic">${img(p)}</span><span class="pinf"><b class="pnm">${esc(p.name)}</b>${p.size_label?`<span class="psz">${esc(p.size_label)}</span>`:""}<span class="ppr">${p.price==null?"من غير سعر":money2(p.price)}</span>${sub?`<span class="psub">${sub}</span>`:""}</span>`;
  return `<div class="prow ${cls}" data-id="${esc(p.id)}">${act?`<button type="button" class="pmain" ${disabled?'disabled aria-disabled="true"':''} ${act}="${esc(p.id)}">${main}<span class="pqr">${qr}</span></button>`
    :`<div class="pmain">${main}<button type="button" class="pqr" data-label="${esc(p.id)}" aria-label="كيو آر ${esc(p.name)}، كود ${esc(p.code)}">${qr}</button></div>`}${right?`<div class="pright">${right}</div>`:""}</div>`;
}
/* رسم قايمة طويلة بسرعة: الصف اللي ما اتغيرش بيفضل مكانه، والجديد بيتبني اللي باين منه الأول والباقي على دفعات */
/* lazy: الباقي بيتبني لما السكرول يقرب منه بس، فالصفحة ما بتبقاش آلاف العناصر من أول لحظة */
function listPainter(box,html,empty,after,lazy){
  const cache=new Map();let run=0,next=null,more=null,io=null;
  if(lazy){more=document.createElement("div");more.setAttribute("aria-hidden","true");box.after(more);
    io=new IntersectionObserver(es=>{if(next&&es.some(e=>e.isIntersecting)){const f=next;next=null;f()}},{rootMargin:"0px 0px 900px 0px"})}
  return list=>{
    const id=++run;let i=0;
    const node=p=>{const h=html(p),c=cache.get(p.id);if(c&&c.h===h)return c.n;
      const t=document.createElement("template");t.innerHTML=h;const n=t.content.firstElementChild;cache.set(p.id,{h,n});left--;return n};
    let left=0;
    const fill=max=>{
      for(left=max;i<list.length&&left>0;i++){const n=node(list[i]),at=box.children[i];if(at!==n)box.insertBefore(n,at||null)}
      while(box.children.length>i)box.lastElementChild.remove();
      if(!list.length)box.innerHTML=empty;
      if(after)after(list);
      if(lazy){io.unobserve(more);if(i<list.length){next=()=>{if(id===run&&box.isConnected)fill(12)};io.observe(more)}else next=null}
      else if(i<list.length)setTimeout(()=>{if(id===run&&box.isConnected)fill(12)},16);
    };
    fill(10);
  };
}
/* قايمة منتجات كاملة: بحث + ماسح + أقسام + صفوف.
   st:{q,cat} · pool:()=>منتجات · loc+showQty: المتاح في المكان · right/sub/cls:p=>نص · onPick:(p,el)=>false لو ما اتضافش
   scan:true أو {خيارات openScan} · filter:p=>bool · sort:l=>l · avail:p=>المتاح بدل رصيد المكان · extra:(host,redraw)=>فلاتر زيادة · onDraw:(el,list)=>ربط أزرار right، وبيتنده بعد كل دفعة · lazy:true الصفوف بتتبني مع السكرول */
function prodList(host,o){
  const st=o.st;st.q=st.q||"";st.cat=st.cat||"";
  host.innerHTML=`<div class="plbar"><div class="search"><input type="search" placeholder="اكتب كود المنتج أو اسمه" aria-label="بحث بالكود أو الاسم" autocomplete="off" enterkeyhint="done" value="${esc(st.q)}"></div>${o.scan?`<button type="button" class="plscan" aria-label="امسح كيو آر">${ic.scan}</button>`:""}</div>
  <div class="plx"></div><div class="cats ${o.stickyTop===false?"flow":""}" role="group" aria-label="الأقسام"></div><div class="plist"></div>`;
  const inp=host.querySelector(".search input"),chips=host.querySelector(".cats"),box=host.querySelector(".plist");
  const cs=[...new Set(o.pool().map(p=>p.category).filter(Boolean))],list=[["","الكل"],...(cs.includes(PROMO)?[[PROMO,"العروض"]]:[]),...cs.filter(c=>c!==PROMO).map(c=>[c,c])];
  const pick=(p,el)=>{if(o.canPick&&!o.canPick(p))return false;const r=o.onPick(p,el);return r!==false};
  let hit=null;
  const paint=listPainter(box,p=>{const q=o.showQty?o.avail?o.avail(p):availQty(o.loc,p.id):null,known=isBundle(p.id)?q!==null:hasRow(o.loc,p.id);
    const av=o.showQty?`<span class="pav ${!known?"":q<=0?"z":q<=LOW_QTY?"low":""}">${!known?"الرصيد مش متسجل":q<=0?"خلص":"متاح "+num(q)}</span>`:"";
    return prodRow(p,{right:o.right?o.right(p):"",sub:av+(o.sub?o.sub(p):""),cls:(o.cls?o.cls(p):"")+(o.showQty&&known&&q<=0?" out":"")+(p===hit?" hit":""),act:o.onPick?"data-pick":"",disabled:!!o.canPick&&!o.canPick(p)})},
    `<div class="muted plnone">مفيش منتج مطابق</div>`,l=>{if(o.onDraw)o.onDraw(box,l)},o.lazy);
  const redraw=()=>{
    drawCats(chips,list,redraw,st);
    const ex=exactCode(st.q);
    let l=o.pool().filter(p=>(!st.cat||p.category===st.cat)&&matchP(p,st.q)&&(!o.filter||o.filter(p)));
    if(o.sort)l=o.sort(l);
    const h=ex&&l.find(p=>p.id===ex.id);if(h)l=norm(st.q).length>=3?[h]:[h,...l.filter(p=>p!==h)];
    hit=h;paint(l);
  };
  box.onclick=e=>{const b=e.target.closest("[data-pick]");if(b){const p=o.pool().find(x=>x.id===b.dataset.pick);if(p)pick(p,b)}};
  inp.oninput=()=>{st.q=inp.value;redraw()};
  inp.onkeydown=e=>{if(e.key!=="Enter")return;e.preventDefault();if(!o.onPick||!st.q)return;
    const l=o.pool().filter(p=>matchP(p,st.q)),ex=exactCode(st.q),p=ex?l.find(x=>x.id===ex.id):l.length===1?l[0]:null;
    if(p&&pick(p,inp)){st.q=inp.value="";redraw()}};
  if(o.scan)host.querySelector(".plscan").onclick=()=>openScan({title:"امسح المنتج",onHit:p=>{
      if(!o.onPick){st.q=inp.value=p.code;closeScan();return true}
      return o.pool().some(x=>x.id===p.id)&&pick(p,null)},onClose:redraw,...(o.scan===true?{}:o.scan)});
  if(o.extra)o.extra(host.querySelector(".plx"),redraw);
  redraw();return {redraw};
}
/* الأصناف المختارة: map من رقم المنتج للكمية */
function linesBox(host,map,{onChange,price}={}){
  const redraw=()=>{
    host.innerHTML=[...map].map(([id,q])=>{const p=S.byId.get(id);if(!p)return"";
      return `<div class="line lbx" data-id="${esc(id)}">${picOf(p)?`<img src="${picUrl(p)}" alt="">`:""}<div class="nm">${esc(p.name)}<div class="muted">${esc(p.size_label||"")} <span dir="ltr">${esc(p.code)}</span>${price?" · "+money2((Number(p.price)||0)*q):""}</div></div><div class="step"><button type="button" data-lm aria-label="نقص ${esc(p.name)}">−</button><input type="number" min="1" inputmode="numeric" value="${q}" aria-label="كمية ${esc(p.name)}"><button type="button" data-lp aria-label="زود ${esc(p.name)}">+</button></div></div>`}).join("")||`<div class="muted plnone">لسه مفيش أصناف</div>`;
    host.querySelectorAll(".lbx").forEach(r=>{const id=r.dataset.id,set=n=>{n>0?map.set(id,n):map.delete(id);redraw();if(onChange)onChange(map)};
      r.querySelector("[data-lm]").onclick=()=>set(map.get(id)-1);r.querySelector("[data-lp]").onclick=()=>set(map.get(id)+1);
      r.querySelector("input").onchange=e=>set(Math.floor(Number(e.target.value))||0)});
  };
  redraw();return {redraw};
}
/* تبويبات فوق الصفحة: [[key,title]]. تبويب واحد مش محتاج شريط. لو جوه الصفحة، كل تاب ليه سجل في الرجوع */
function subTabs(tabs,cur,cb,host){
  host.innerHTML=tabs.length<2?"":`<div class="stabs" role="tablist">${tabs.map(([k,t])=>`<button type="button" role="tab" data-t="${esc(k)}" aria-selected="${k===cur}">${esc(t)}</button>`).join("")}</div>`;
  if(tabs.length<2)return;
  const page=!!host.closest("#main"),want=page&&tabs.some(t=>t[0]===tabWant)?tabWant:"";
  const pick=k=>{cur=k;host.querySelectorAll("[data-t]").forEach(x=>x.setAttribute("aria-selected",String(x.dataset.t===k)));cb(k)};
  host.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>{if(page)navTab(cur,b.dataset.t);pick(b.dataset.t)});
  if(!page)return;
  /* رجوع لتاب معين: الصفحة بتترسم الأول وبعدها التاب المطلوب */
  if(want&&want!==cur){tabWant="";queueMicrotask(()=>pick(want))}else navTab(cur);
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-label]");if(b)labelSheet(b.dataset.label)});

/* ---------- ماسح الكيو آر ---------- */
let scan=null;
const loadJsQR=()=>loadJsQR.p??=new Promise((ok,no)=>{const s=document.createElement("script");s.src="jsqr.js?v=1.4.0";s.onload=()=>ok(window.jsQR);s.onerror=()=>{loadJsQR.p=null;no(new Error("jsqr"))};document.head.append(s)});
let beepCtx=null;
function beep(ok){try{beepCtx??=new (window.AudioContext||window.webkitAudioContext)();beepCtx.resume();const o=beepCtx.createOscillator(),g=beepCtx.createGain();o.frequency.value=ok?1150:260;g.gain.setValueAtTime(.16,beepCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,beepCtx.currentTime+(ok?.14:.3));o.connect(g).connect(beepCtx.destination);o.start();o.stop(beepCtx.currentTime+.32)}catch(e){}
  if(navigator.vibrate)navigator.vibrate(ok?60:[60,60,60])}
/* رمز العميل من الكيو آر بتاعه: لينك الموقع وفيه m=. الرمز مش كود الخصم */
const custToken=raw=>(String(raw).trim().match(/^https?:\/\/\S*[?&]m=([0-9a-f]{32})(?=[&#]|$)/i)||[])[1]||"";
/* من غير خيارات = كاشير البيع. onHit:p=>اتضاف ولا لأ · lines:()=>[{p,qty,sub}] · onPlus/onMinus:p · foot:()=>نص الزرار تحت · onFoot · onClose
   onCust:q=>نص رسالة أو false (كيو آر عميل، أو كوده مكتوب بالإيد. q بتتبعت لـ findCust زي ما هي) · custOnly:true الماسح للعملاء بس · head:()=>html فوق الأصناف · onHead:el=>ربط أزراره */
const sellScan=()=>({title:"كاشير",onHit:p=>addCart(p.id),
  onCust:async q=>{const c=await findCust(q);if(!c)return false;await setCust(c);return "العميل: "+c.name},
  head:()=>{const c=S.cust,q=S.codeInfo;
    if(!c||!c.id)return q?`<div class="sccust"><div class="sp"><b>كود خصم ${esc(S.code)}</b><div class="muted">بتاع ${esc(q.owner_name||"عميل تاني")} ${q.pct>0?" · خصم "+pctTxt(q.pct):""}</div></div></div>`:"";
    return `<div class="sccust">${ic.staff}<div class="sp"><b>${esc(c.name||"عميل")}</b><div class="muted">${esc(custLine(c))}</div></div><button type="button" class="chip" data-cx>شيل العميل</button></div>`},
  onHead:el=>{const x=el.querySelector("[data-cx]");if(x)x.onclick=async()=>{await dropCust();if(scan)drawScan()}},
  lines:()=>[...S.cart].reverse().map(([id,qty])=>{const p=S.byId.get(id);return {p,qty,sub:money2(p.price)}}),
  onPlus:p=>addCart(p.id),onMinus:p=>cartMinus(p.id),
  foot:()=>{const {t,n}=cartTotal();return n?`<span>كمّل البيع (${num(n)})</span><b>${money2(t)}</b>`:""},onFoot:openCart,empty:"السلة فاضية. امسح أول منتج."});
function openScan(opt){
  if(scan)return;const o=opt||sellScan(),st=scan={o,stream:null,seen:new Map(),run:0};
  document.body.insertAdjacentHTML("beforeend",`<div class="scan" id="scan" role="dialog" aria-modal="true" aria-label="${esc(o.title)}"><div class="scv"><video id="scvid" playsinline muted autoplay></video><div class="scframe" id="scfr"><i></i></div><div class="sctop"><b>${esc(o.title)}</b><span>${esc(locShort(S.loc))}</span><button id="scx" aria-label="إغلاق"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="schelp" id="schelp" role="alert"></div><div class="scmsg" id="scmsg" role="status"></div></div>
  <div class="scp"><form class="scman" id="scman"><input type="text" id="sccode" inputmode="${o.custOnly?"text":"numeric"}" autocomplete="off" ${o.custOnly?`placeholder="أو اكتب كود العميل" aria-label="كود العميل"`:`placeholder="أو اكتب كود المنتج" aria-label="كود المنتج"`}><button class="btn">${o.custOnly?"هات العميل":"ضيف"}</button></form><div id="schead"></div><div id="sclines"></div><div id="scfoot"></div></div></div>`);
  document.body.classList.add("noscroll");
  $("#scx").onclick=closeScan;
  $("#scman").onsubmit=e=>{e.preventDefault();const i=$("#sccode");if(i.value.trim()){scanHit(i.value,true);i.value=""}};
  drawScan();startCam(st);
}
function closeScan(){if(!scan)return;const o=scan.o;stopCam(scan);scan=null;const el=$("#scan");if(el)el.remove();document.body.classList.remove("noscroll");if(o.onClose)o.onClose()}
function stopCam(st){st.run++;if(st.stream)st.stream.getTracks().forEach(t=>t.stop());st.stream=null}
document.addEventListener("visibilitychange",()=>{if(!scan)return;if(document.hidden)stopCam(scan);else if(!scan.stream)startCam(scan)});
const scMsg=t=>{const e=$("#scmsg");if(e)e.textContent=t};
/* حالة إذن الكاميرا: prompt أو granted أو denied، وفاضية لو المتصفح مش بيقول */
async function camState(){try{return (await navigator.permissions.query({name:"camera"})).state}catch(e){return ""}}
/* لو الجهاز رفض المواصفات بنطلب أي كاميرا */
async function openCam(){
  const md=navigator.mediaDevices;if(!md||!md.getUserMedia)throw Object.assign(new Error(),{name:"NoApi"});
  try{return await md.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}}})}
  catch(e){if(/NotAllowed|Security/.test(e.name))throw e;return md.getUserMedia({audio:false,video:true})}
}
/* متصفح جوه تطبيق تاني (فيسبوك، إنستجرام، واتساب...) */
const inApp=()=>/; wv\)|FBAN|FBAV|Instagram|\bLine\/|MicroMessenger|Snapchat|TikTok|musical_ly/i.test(navigator.userAgent);
async function camHelp(e){
  const state=await camState(),li=l=>`<ol>${l.map(x=>`<li>${x}</li>`).join("")}</ol>`,ios=/iPhone|iPad/.test(navigator.userAgent);
  const no=/NotAllowed|Security/.test(e.name);
  if(e.name==="NoApi"||no&&inApp())return {t:"المتصفح ده مش بيفتح الكاميرا",b:"<p>افتح اللينك من كروم، وهيطلب منك إذن الكاميرا.</p>",copy:true};
  if(e.name==="NotFoundError")return {t:"مفيش كاميرا في الجهاز ده",b:"<p>اكتب كود المنتج تحت.</p>"};
  if(!no)return {t:"الكاميرا ما فتحتش",b:"<p>اقفل أي برنامج بيستخدم الكاميرا وجرّب تاني.</p>",retry:true};
  if(state==="granted"||/system/i.test(e.message))return {t:"الموبايل قافل الكاميرا على المتصفح",b:li(["افتح إعدادات الموبايل ← التطبيقات ← "+(ios?"المتصفح":"Chrome"),"الأذونات ← الكاميرا ← السماح","ارجع هنا ودوس «جرّب تاني»"]),retry:true};
  if(state==="prompt")return {t:"الكاميرا محتاجة موافقتك",b:"<p>دوس «جرّب تاني» واختار «السماح».</p>",retry:true};
  return {t:"الكاميرا مقفولة للموقع ده",b:ios?li(["دوس «أA» جنب عنوان الموقع","إعدادات الموقع ← الكاميرا ← السماح","ارجع هنا ودوس «جرّب تاني»"])
    :li(["دوس على العلامة اللي جنب عنوان الموقع فوق","الأذونات ← الكاميرا ← السماح","ارجع هنا ودوس «جرّب تاني»"])+"<p>مش لاقي العلامة؟ دوس ⋮ فوق واختار «فتح في Chrome» الأول.</p>",retry:true};
}
async function copyText(t){
  try{await navigator.clipboard.writeText(t);return true}catch(e){}
  const i=document.createElement("textarea");i.value=t;i.style.cssText="position:fixed;opacity:0";document.body.append(i);i.select();let ok=false;try{ok=document.execCommand("copy")}catch(e){}i.remove();return ok;
}
/* شريط "فعّل الكاميرا" في صفحة البيع: بيظهر لو الموقع لسه ما طلبش الإذن، والطلب بالضغطة بس */
let camAsked=false;
async function camAsk(){
  const el=$("#camask");if(!el||camAsked||!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia))return;
  if(await camState()!=="prompt"||camAsked||!el.isConnected)return;
  el.innerHTML=`<div class="camask">${ic.scan}<span class="sp">عشان تمسح المنتجات، اسمح بالكاميرا</span><button type="button" class="btn" id="camon">فعّل الكاميرا</button></div>`;
  $("#camon").onclick=async e=>{
    e.currentTarget.disabled=true;
    try{(await openCam()).getTracks().forEach(t=>t.stop());toast("الكاميرا جاهزة. دوس «كاشير» وامسح")}
    catch(x){toast((await camHelp(x)).t+". دوس «كاشير» وهتلاقي الحل",true)}
    camAsked=true;if($("#camask"))$("#camask").innerHTML="";
  };
}
/* ---------- الرمز بيتحسب مرة واحدة لكل ظهور ----------
   st.seen: الرموز اللي قدام الكاميرا دلوقتي. الرمز بيخرج منها بعد ما يغيب GONE مللي متواصلة، بعدد الفريمات اللي اتفحصت فعلًا
   (فريم بطيء أو كاميرا وقفت مش غياب). لو ما اتقراش بس مكانه في الصورة لسه نفس الشكل (مهزوز أو فيه لمعة) يبقى لسه قدامها، إلا لو رمز تاني جه مكانه. */
const GONE=800;
function scanEye(js){
  const cv=document.createElement("canvas"),cx=cv.getContext("2d",{willReadFrequently:true}),sm=document.createElement("canvas"),sx=sm.getContext("2d",{willReadFrequently:true}),N=24,M=16;sm.width=sm.height=N;
  const grow=(b,k)=>({x:b.x-b.w*(k-1)/2,y:b.y-b.h*(k-1)/2,w:b.w*k,h:b.h*k});
  /* شكل المكان: مربع ضعف الرمز على شبكة 24×24 رمادي، منعّم عشان الاهتزاز ما يفرقش */
  const area=(v,b)=>{const g=grow(b,2);sx.imageSmoothingQuality="high";sx.fillStyle="#000";sx.fillRect(0,0,N,N);sx.drawImage(v,g.x,g.y,g.w,g.h,0,0,N,N);
    const d=sx.getImageData(0,0,N,N).data,a=[];for(let i=0;i<d.length;i+=4)a.push(d[i]*.3+d[i+1]*.59+d[i+2]*.11);
    return a.map((_,i)=>{const X=i%N,Y=(i-X)/N;let s=0,n=0;for(let y=Math.max(0,Y-1);y<=Math.min(N-1,Y+1);y++)for(let x=Math.max(0,X-1);x<=Math.min(N-1,X+1);x++){s+=a[y*N+x];n++}return s/n})};
  /* نافذة 16×16 متظبطة على الإضاءة. null لو سادة */
  const win=(a,ox,oy)=>{const w=[];for(let y=0;y<M;y++)for(let x=0;x<M;x++)w.push(a[(y+oy)*N+x+ox]);
    const m=w.reduce((s,x)=>s+x,0)/w.length,q=Math.sqrt(w.reduce((s,x)=>s+(x-m)**2,0));return q/M<5?null:w.map(x=>(x-m)/q)};
  /* قراية جزء من الصورة. mask: مربعات اتقرت خلاص */
  const part=(v,b,max,mask=[])=>{const k=Math.min(1,max/Math.max(b.w,b.h));cv.width=Math.round(b.w*k);cv.height=Math.round(b.h*k);
    cx.drawImage(v,b.x,b.y,b.w,b.h,0,0,cv.width,cv.height);cx.fillStyle="#fff";for(const o of mask){const m=grow(o,1.15);cx.fillRect((m.x-b.x)*k,(m.y-b.y)*k,m.w*k,m.h*k)}
    const r=js(cx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height,{inversionAttempts:"dontInvert"});if(!r||!r.data)return null;
    const l=r.location,p=[l.topLeftCorner,l.topRightCorner,l.bottomLeftCorner,l.bottomRightCorner],X=p.map(c=>c.x),Y=p.map(c=>c.y),x=Math.min(...X),y=Math.min(...Y);
    return {txt:r.data,box:{x:b.x+x/k,y:b.y+y/k,w:(Math.max(...X)-x)/k,h:(Math.max(...Y)-y)/k}}};
  let turn=0;
  return {look:(v,b)=>win(area(v,b),4,4),
    /* لسه موجود حوالين مكانه؟ بنمشي معاه لو اتحرك */
    still:(v,s)=>{if(!s.look)return false;const a=area(v,s.box);let top=0,at;
      for(let y=0;y<=N-M;y++)for(let x=0;x<=N-M;x++){const w=win(a,x,y);if(!w)continue;const c=w.reduce((t,k,i)=>t+k*s.look[i],0);if(c>top){top=c;at=[x-4,y-4]}}
      if(top<.8)return false;s.box={...s.box,x:s.box.x+at[0]*s.box.w/12,y:s.box.y+at[1]*s.box.h/12};return true},
    /* jsQR بيرجّع رمز واحد. الرمز اللي متسجل وما اتقراش بندوّر عليه في مكانه بالدقة الكاملة، وجنب الرمز المتسجل بندوّر على الجديد */
    read:(v,seen)=>{const all={x:0,y:0,w:v.width,h:v.height},f=part(v,all,720),out=f?[f]:[];
      if(f&&seen.has(f.txt)&&++turn%2){const g=part(v,all,720,[f.box]);if(g&&g.txt!==f.txt)out.push(g)}
      for(const [t,s] of seen)if(!out.some(o=>o.txt===t)){const g=grow(s.box,1.8),x=Math.max(0,g.x),y=Math.max(0,g.y),r=part(v,{x,y,w:Math.min(all.w,g.x+g.w)-x,h:Math.min(all.h,g.y+g.h)-y},480);if(r&&!out.some(o=>o.txt===r.txt))out.push(r)}
      return out}};
}
/* found: اللي اتقرا في الفريم ده. ms: الوقت من الفريم اللي قبله */
function scanFrame(st,v,eye,found,ms){
  for(const [t,s] of st.seen){const f=found.find(o=>o.txt===t);
    if(f){s.gone=0;s.box=f.box;s.look=eye.look(v,f.box);continue}
    const over=found.some(o=>Math.abs(o.box.x+o.box.w/2-s.box.x-s.box.w/2)<s.box.w/2&&Math.abs(o.box.y+o.box.h/2-s.box.y-s.box.h/2)<s.box.h/2);
    if(!over&&eye.still(v,s)){s.gone=0;continue}
    s.gone+=Math.min(ms,300);if(s.gone>=GONE)st.seen.delete(t)}
  /* أكتر من رمز في الصورة: الأقرب لنص الكاميرا بس هو اللي بيتسجل */
  const far=o=>Math.hypot(o.box.x+o.box.w/2-v.width/2,o.box.y+o.box.h/2-v.height/2),n=found.sort((a,b)=>far(a)-far(b))[0];
  if(n&&!st.seen.has(n.txt)&&scanHit(n.txt)!=="wait")st.seen.set(n.txt,{gone:0,box:n.box,look:eye.look(v,n.box)});
}
async function startCam(st){
  const run=++st.run,alive=()=>scan===st&&st.run===run,box=$("#scan"),help=$("#schelp");
  box.classList.remove("nocam");help.innerHTML="";scMsg("بنفتح الكاميرا...");
  /* قارئ الكيو آر بيتحمّل مع فتح الكاميرا، وللمتصفح اللي مفيهوش قارئ جاهز بس */
  if(!("BarcodeDetector" in window))loadJsQR().catch(()=>{});
  try{
    /* الطلب على طول من الضغطة، من غير انتظار قبله */
    const ask=openCam();camState().then(s=>{if(s==="prompt"&&alive()&&!st.stream)scMsg("المتصفح هيسألك على الكاميرا. دوس «السماح»")});
    const s=await ask;
    if(!alive()){s.getTracks().forEach(t=>t.stop());return}
    st.stream=s;const v=$("#scvid");v.srcObject=s;await v.play().catch(()=>{});
    let det=null;
    try{if("BarcodeDetector" in window&&(await BarcodeDetector.getSupportedFormats()).includes("qr_code"))det=new BarcodeDetector({formats:["qr_code"]})}catch(e){}
    let js=det?null:await loadJsQR();
    if(!alive())return;
    scMsg(st.o.custOnly?"وجّه الكاميرا على كيو آر العميل":"وجّه الكاميرا على كيو آر المنتج");
    let eye=scanEye(js),at=Date.now();
    /* الفريم بيتنسخ مرة، والقراية وشكل المكان من نفس النسخة. الفيديو بيتغيّر بين رسمة والتانية */
    const fr=document.createElement("canvas"),fx=fr.getContext("2d",{willReadFrequently:!det});
    while(alive()){
      if(v.readyState>=2&&v.videoWidth){let found=[];
        if(fr.width!==v.videoWidth||fr.height!==v.videoHeight){fr.width=v.videoWidth;fr.height=v.videoHeight}
        fx.drawImage(v,0,0);
        try{found=det?(await det.detect(fr)).filter(r=>r.rawValue).map(r=>({txt:r.rawValue,box:{x:r.boundingBox.x,y:r.boundingBox.y,w:r.boundingBox.width,h:r.boundingBox.height}})):eye.read(fr,st.seen)}
        catch(e){if(det){det=null;js=await loadJsQR();eye=scanEye(js)}found=null}
        if(!alive())return;
        const now=Date.now();if(found)scanFrame(st,fr,eye,found,now-at);at=now;
      }
      await new Promise(r=>setTimeout(r,110));
    }
  }catch(e){if(!alive())return;
    const h=await camHelp(e);if(!alive())return;
    scMsg("");box.classList.add("nocam");camAsked=true;if($("#camask"))$("#camask").innerHTML="";
    help.innerHTML=`<b>${h.t}</b>${h.b}${h.retry?`<button type="button" class="btn cta" id="scre">جرّب تاني</button>`:""}${h.copy?`<button type="button" class="btn cta" id="sccp">انسخ اللينك</button>`:""}`;
    if(h.retry)$("#scre").onclick=()=>startCam(st);
    if(h.copy)$("#sccp").onclick=async()=>{await copyText(location.href)?toast("اللينك اتنسخ. الصقه في كروم"):toast("النسخ ما اشتغلش. افتح "+location.host+" من كروم",true)}}
}
/* من صفحة العملاء: المسح بيفتح صفحة العميل */
function scanToCustomer(){
  let id="";
  openScan({title:"كيو آر العميل",custOnly:true,onCust:async q=>{const c=await findCust(q);if(!c)return false;id=c.user_id;return "العميل: "+(c.name||"من غير اسم")},onClose:()=>{if(id)goCustomer(id)}});
}
/* كيو آر العميل الأول، وبعده المنتجات. الكود المكتوب بالإيد ممكن يكون كود عميل كمان */
async function custHit(q){
  const st=scan;if(st.busy)return "wait";st.busy=true;scMsg("بندوّر على العميل...");
  let m=false;try{m=await st.o.onCust(q)}catch(e){m=null;if(scan===st)scMsg(e.message)}
  st.busy=false;if(scan!==st)return;
  beep(!!m);if(m===false)scMsg(q.p_code?"الكود ده مش لعميل عندنا":"الكيو آر ده مش لعميل عندنا");
  if(m){scMsg(m);flashScan(true);if(st.o.custOnly)closeScan();else{drawScan();scanPop(ic.staff,m,"",0,$("#schead"))}}
}
function flashScan(ok){const f=$("#scfr");f.classList.remove("ok","no");void f.offsetWidth;f.classList.add(ok?"ok":"no")}
function scanHit(raw,typed){
  const t=norm(raw),link=custToken(raw),p=exactCode(t);
  if(link||typed&&(scan.o.custOnly||scan.o.onCust&&!p&&/^[a-z0-9]{5,12}$/.test(t))){
    if(scan.o.onCust){if(scan.busy)return "wait";custHit(link?{p_token:link.toLowerCase()}:{p_code:t.toUpperCase()});return}
    beep(false);scMsg("ده كيو آر عميل، مش منتج");return}
  if(scan.o.custOnly){beep(false);scMsg("ده مش كيو آر عميل");return}
  if(!p){beep(false);scMsg("الكود ده مش لمنتج عندنا");return}
  const ok=!!scan.o.onHit(p);beep(ok);if(!scan)return;
  scMsg((ok?"اتضاف: ":"ما اتضافش: ")+p.name);
  flashScan(ok);
  drawScan(ok?p.id:null);
  if(ok){const l=scan.o.lines&&scan.o.lines().find(x=>x.p===p);scanPop(picOf(p)?`<img src="${picUrl(p)}" alt="">`:ic.box,p.name,p.size_label,l&&l.qty,$("#scgo")||$("#scfoot"))}
}
/* اللي اتقرا بيظهر كبير في نص الكاميرا ويصغر ناحية السلة. مع "تقليل الحركة" بيظهر ثابت ويختفي */
function scanPop(pic,t,sub,n,to){
  const box=$("#scan"),old=$("#scpop");if(old)old.remove();
  const el=document.createElement("div");el.id="scpop";el.className="scpop";el.setAttribute("aria-hidden","true");
  el.innerHTML=`${pic}<b>${esc(t)}</b>${sub?`<small>${esc(sub)}</small>`:""}${n?`<em>×${num(n)}</em>`:""}`;box.append(el);
  const v=box.querySelector(".scv").getBoundingClientRect(),x=v.left+v.width/2-el.offsetWidth/2,y=Math.max(8,v.top+v.height*.52-el.offsetHeight/2);
  el.style.left=x+"px";el.style.top=y+"px";
  if(calm()){setTimeout(()=>el.remove(),1100);return}
  const b=to.getBoundingClientRect(),go=`translate(${b.left+b.width/2-x-el.offsetWidth/2}px,${b.top+b.height/2-y-el.offsetHeight/2}px) scale(.12)`;
  el.animate([{transform:"scale(.5)",opacity:0,easing:"cubic-bezier(.16,1,.3,1)"},{transform:"scale(1.06)",opacity:1,offset:.2},{transform:"none",opacity:1,offset:.58,easing:"cubic-bezier(.5,0,.8,.4)"},{transform:go,opacity:.4}],{duration:1000,fill:"forwards"})
    .onfinish=()=>{el.remove();const f=$("#scfoot");if(f){f.classList.remove("bump");void f.offsetWidth;f.classList.add("bump")}};
}
function drawScan(hot){
  const el=$("#sclines");if(!el)return;const o=scan.o,l=o.lines?o.lines():[],foot=o.foot?o.foot():"";
  const hd=$("#schead");hd.innerHTML=o.head?o.head():"";if(o.onHead)o.onHead(hd);
  el.innerHTML=o.custOnly?"":l.map(({p,qty,sub})=>`<div class="line ${p.id===hot?"hot":""}">${picOf(p)?`<img src="${picUrl(p)}" alt="">`:""}<div class="nm">${esc(p.name)}<div class="muted">${[esc(p.size_label||""),sub].filter(Boolean).join(" · ")}</div></div><div class="step">${o.onMinus?`<button data-m="${esc(p.id)}" aria-label="نقص">−</button>`:""}<b>${num(qty)}</b>${o.onPlus?`<button data-p="${esc(p.id)}" aria-label="زود">+</button>`:""}</div></div>`).join("")||`<div class="scempty">${ic.qr}<span>${esc(o.empty||"امسح أول منتج.")}</span></div>`;
  $("#scfoot").innerHTML=foot?`<button class="btn cta" id="scgo">${foot}</button>`:"";
  el.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{o.onPlus(S.byId.get(b.dataset.p));drawScan(b.dataset.p)});
  el.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{o.onMinus(S.byId.get(b.dataset.m));drawScan()});
  if(foot)$("#scgo").onclick=()=>{closeScan();if(o.onFoot)o.onFoot()};
}
