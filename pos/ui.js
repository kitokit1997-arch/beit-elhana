/* ---------- مكونات مشتركة: صف المنتج، القايمة، الأصناف المختارة، التبويبات ---------- */
/* صف واحد لكل منتج. act (زي 'data-add') بيخلي الصورة والاسم والكيو آر زرار واحد قيمته رقم المنتج. من غيره الكيو آر بيفتح الملصق */
function prodRow(p,{right="",sub="",cls="",act=""}={}){
  const qr=`${qrOf(p.code)}<b dir="ltr">${esc(p.code)}</b>`,
    main=`<span class="ppic">${img(p)}</span><span class="pinf"><b class="pnm">${esc(p.name)}</b>${p.size_label?`<span class="psz">${esc(p.size_label)}</span>`:""}<span class="ppr">${p.price==null?"من غير سعر":money2(p.price)}</span>${sub?`<span class="psub">${sub}</span>`:""}</span>`;
  return `<div class="prow ${cls}" data-id="${esc(p.id)}">${act?`<button type="button" class="pmain" ${act}="${esc(p.id)}">${main}<span class="pqr">${qr}</span></button>`
    :`<div class="pmain">${main}<button type="button" class="pqr" data-label="${esc(p.id)}" aria-label="كيو آر ${esc(p.name)}، كود ${esc(p.code)}">${qr}</button></div>`}${right?`<div class="pright">${right}</div>`:""}</div>`;
}
/* قايمة منتجات كاملة: بحث + ماسح + أقسام + صفوف.
   st:{q,cat} · pool:()=>منتجات · loc+showQty: المتاح في المكان · right/sub/cls:p=>نص · onPick:(p,el)=>false لو ما اتضافش
   scan:true أو {خيارات openScan} · filter:p=>bool · sort:l=>l · extra:(host,redraw)=>فلاتر زيادة · onDraw:(el,list)=>ربط أزرار right */
function prodList(host,o){
  const st=o.st;st.q=st.q||"";st.cat=st.cat||"";
  host.innerHTML=`<div class="plbar"><div class="search"><input type="search" placeholder="اكتب كود المنتج أو اسمه" aria-label="بحث بالكود أو الاسم" autocomplete="off" enterkeyhint="done" value="${esc(st.q)}"></div>${o.scan?`<button type="button" class="plscan" aria-label="امسح كيو آر">${ic.scan}</button>`:""}</div>
  <div class="plx"></div><div class="cats ${o.stickyTop===false?"flow":""}" role="group" aria-label="الأقسام"></div><div class="plist"></div>`;
  const inp=host.querySelector(".search input"),chips=host.querySelector(".cats"),box=host.querySelector(".plist");
  const cs=[...new Set(o.pool().map(p=>p.category).filter(Boolean))],list=[["","الكل"],...(cs.includes(PROMO)?[[PROMO,"العروض"]]:[]),...cs.filter(c=>c!==PROMO).map(c=>[c,c])];
  const pick=(p,el)=>{const r=o.onPick(p,el);return r!==false};
  const redraw=()=>{
    drawCats(chips,list,redraw,st);
    const ex=exactCode(st.q);
    let l=o.pool().filter(p=>(!st.cat||p.category===st.cat)&&matchP(p,st.q)&&(!o.filter||o.filter(p)));
    if(o.sort)l=o.sort(l);
    const hit=ex&&l.find(p=>p.id===ex.id);if(hit)l=norm(st.q).length>=3?[hit]:[hit,...l.filter(p=>p!==hit)];
    box.innerHTML=l.map(p=>{const q=o.showQty?availQty(o.loc,p.id):null,known=isBundle(p.id)?q!==null:hasRow(o.loc,p.id);
      const av=o.showQty?`<span class="pav ${!known?"":q<=0?"z":q<=LOW_QTY?"low":""}">${!known?"الرصيد مش متسجل":q<=0?"خلص":"متاح "+num(q)}</span>`:"";
      return prodRow(p,{right:o.right?o.right(p):"",sub:av+(o.sub?o.sub(p):""),cls:(o.cls?o.cls(p):"")+(o.showQty&&known&&q<=0?" out":"")+(p===hit?" hit":""),act:o.onPick?"data-pick":""})}).join("")||`<div class="muted plnone">مفيش منتج مطابق</div>`;
    if(o.onDraw)o.onDraw(box,l);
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
      return `<div class="line lbx" data-id="${esc(id)}">${picOf(p)?`<img src="${IMG_BASE}${esc(picOf(p))}.webp" alt="">`:""}<div class="nm">${esc(p.name)}<div class="muted">${esc(p.size_label||"")} <span dir="ltr">${esc(p.code)}</span>${price?" · "+money2((Number(p.price)||0)*q):""}</div></div><div class="step"><button type="button" data-lm aria-label="نقص ${esc(p.name)}">−</button><input type="number" min="1" inputmode="numeric" value="${q}" aria-label="كمية ${esc(p.name)}"><button type="button" data-lp aria-label="زود ${esc(p.name)}">+</button></div></div>`}).join("")||`<div class="muted plnone">لسه مفيش أصناف</div>`;
    host.querySelectorAll(".lbx").forEach(r=>{const id=r.dataset.id,set=n=>{n>0?map.set(id,n):map.delete(id);redraw();if(onChange)onChange(map)};
      r.querySelector("[data-lm]").onclick=()=>set(map.get(id)-1);r.querySelector("[data-lp]").onclick=()=>set(map.get(id)+1);
      r.querySelector("input").onchange=e=>set(Math.floor(Number(e.target.value))||0)});
  };
  redraw();return {redraw};
}
/* تبويبات فوق الصفحة: [[key,title]]. تبويب واحد مش محتاج شريط */
function subTabs(tabs,cur,cb,host){
  host.innerHTML=tabs.length<2?"":`<div class="stabs" role="tablist">${tabs.map(([k,t])=>`<button type="button" role="tab" data-t="${esc(k)}" aria-selected="${k===cur}">${esc(t)}</button>`).join("")}</div>`;
  host.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>{host.querySelectorAll("[data-t]").forEach(x=>x.setAttribute("aria-selected",String(x===b)));cb(b.dataset.t)});
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-label]");if(b)labelSheet(b.dataset.label)});

/* ---------- ماسح الكيو آر ---------- */
let scan=null;
const loadJsQR=()=>loadJsQR.p??=new Promise((ok,no)=>{const s=document.createElement("script");s.src="jsqr.js";s.onload=()=>ok(window.jsQR);s.onerror=()=>{loadJsQR.p=null;no(new Error("jsqr"))};document.head.append(s)});
let beepCtx=null;
function beep(ok){try{beepCtx??=new (window.AudioContext||window.webkitAudioContext)();beepCtx.resume();const o=beepCtx.createOscillator(),g=beepCtx.createGain();o.frequency.value=ok?1150:260;g.gain.setValueAtTime(.16,beepCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,beepCtx.currentTime+(ok?.14:.3));o.connect(g).connect(beepCtx.destination);o.start();o.stop(beepCtx.currentTime+.32)}catch(e){}
  if(navigator.vibrate)navigator.vibrate(ok?60:[60,60,60])}
/* من غير خيارات = كاشير البيع. onHit:p=>اتضاف ولا لأ · lines:()=>[{p,qty,sub}] · onPlus/onMinus:p · foot:()=>نص الزرار تحت · onFoot · onClose */
const sellScan=()=>({title:"كاشير",onHit:p=>addCart(p.id),
  lines:()=>[...S.cart].reverse().map(([id,qty])=>{const p=S.byId.get(id);return {p,qty,sub:money2(p.price)}}),
  onPlus:p=>addCart(p.id),onMinus:p=>cartMinus(p.id),
  foot:()=>{const {t,n}=cartTotal();return n?`<span>كمّل البيع (${num(n)})</span><b>${money2(t)}</b>`:""},onFoot:openCart,empty:"السلة فاضية. امسح أول منتج."});
function openScan(opt){
  if(scan)return;const o=opt||sellScan(),st=scan={o,stream:null,last:"",seen:0,run:0};
  document.body.insertAdjacentHTML("beforeend",`<div class="scan" id="scan" role="dialog" aria-modal="true" aria-label="${esc(o.title)}"><div class="scv"><video id="scvid" playsinline muted autoplay></video><div class="scframe" id="scfr"><i></i></div><div class="sctop"><b>${esc(o.title)}</b><span>${esc(locShort(S.loc))}</span><button id="scx" aria-label="إغلاق"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="scmsg" id="scmsg" role="status">بنفتح الكاميرا...</div></div>
  <div class="scp"><form class="scman" id="scman"><input type="text" id="sccode" inputmode="numeric" autocomplete="off" placeholder="أو اكتب كود المنتج" aria-label="كود المنتج"><button class="btn">ضيف</button></form><div id="sclines"></div><div id="scfoot"></div></div></div>`);
  document.body.classList.add("noscroll");
  $("#scx").onclick=closeScan;
  $("#scman").onsubmit=e=>{e.preventDefault();const i=$("#sccode");if(i.value.trim()){scanHit(i.value);i.value=""}};
  drawScan();startCam(st);
}
function closeScan(){if(!scan)return;const o=scan.o;stopCam(scan);scan=null;const el=$("#scan");if(el)el.remove();document.body.classList.remove("noscroll");if(o.onClose)o.onClose()}
function stopCam(st){st.run++;if(st.stream)st.stream.getTracks().forEach(t=>t.stop());st.stream=null}
document.addEventListener("visibilitychange",()=>{if(!scan)return;if(document.hidden)stopCam(scan);else if(!scan.stream)startCam(scan)});
const scMsg=t=>{const e=$("#scmsg");if(e)e.textContent=t};
async function startCam(st){
  const run=++st.run,alive=()=>scan===st&&st.run===run;
  try{
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw Object.assign(new Error(),{name:"NoApi"});
    const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}}});
    if(!alive()){s.getTracks().forEach(t=>t.stop());return}
    st.stream=s;const v=$("#scvid");v.srcObject=s;await v.play().catch(()=>{});
    let det=null;
    try{if("BarcodeDetector" in window&&(await BarcodeDetector.getSupportedFormats()).includes("qr_code"))det=new BarcodeDetector({formats:["qr_code"]})}catch(e){}
    let js=det?null:await loadJsQR();
    if(!alive())return;
    scMsg("وجّه الكاميرا على كيو آر المنتج");
    const cv=document.createElement("canvas"),cx=cv.getContext("2d",{willReadFrequently:true});
    while(alive()){
      if(v.readyState>=2&&v.videoWidth){let txt="";
        try{if(det){const r=await det.detect(v);txt=r[0]?r[0].rawValue:""}
          else{const k=Math.min(1,720/Math.max(v.videoWidth,v.videoHeight));cv.width=v.videoWidth*k;cv.height=v.videoHeight*k;cx.drawImage(v,0,0,cv.width,cv.height);const d=cx.getImageData(0,0,cv.width,cv.height),r=js(d.data,cv.width,cv.height,{inversionAttempts:"dontInvert"});txt=r?r.data:""}
        }catch(e){if(det){det=null;js=await loadJsQR()}}
        if(!alive())return;
        /* نفس الكود قدام الكاميرا بيتحسب مرة واحدة، ولازم يبعد ويرجع عشان يتضاف تاني */
        const now=Date.now();if(txt){if(txt!==st.last||now-st.seen>1200)scanHit(txt);st.last=txt;st.seen=now}
      }
      await new Promise(r=>setTimeout(r,110));
    }
  }catch(e){if(!alive())return;
    scMsg(e.name==="NotAllowedError"?"الكاميرا مقفولة. اسمح للموقع بالكاميرا من إعدادات المتصفح، أو اكتب الكود تحت.":e.name==="NotFoundError"||e.name==="NoApi"?"مفيش كاميرا متاحة هنا. اكتب الكود تحت.":"الكاميرا ما فتحتش. اقفل أي برنامج بيستخدمها، أو اكتب الكود تحت.");
    $("#scan").classList.add("nocam")}
}
function scanHit(raw){
  const p=exactCode(String(raw).trim()),f=$("#scfr");
  if(!p){beep(false);scMsg("الكود ده مش لمنتج عندنا");return}
  const ok=!!scan.o.onHit(p);beep(ok);if(!scan)return;
  scMsg((ok?"اتضاف: ":"ما اتضافش: ")+p.name);
  f.classList.remove("ok","no");void f.offsetWidth;f.classList.add(ok?"ok":"no");
  drawScan(ok?p.id:null);
}
function drawScan(hot){
  const el=$("#sclines");if(!el)return;const o=scan.o,l=o.lines?o.lines():[],foot=o.foot?o.foot():"";
  el.innerHTML=l.map(({p,qty,sub})=>`<div class="line ${p.id===hot?"hot":""}">${picOf(p)?`<img src="${IMG_BASE}${esc(picOf(p))}.webp" alt="">`:""}<div class="nm">${esc(p.name)}<div class="muted">${[esc(p.size_label||""),sub].filter(Boolean).join(" · ")}</div></div><div class="step">${o.onMinus?`<button data-m="${esc(p.id)}" aria-label="نقص">−</button>`:""}<b>${num(qty)}</b>${o.onPlus?`<button data-p="${esc(p.id)}" aria-label="زود">+</button>`:""}</div></div>`).join("")||`<div class="scempty">${ic.qr}<span>${esc(o.empty||"امسح أول منتج.")}</span></div>`;
  $("#scfoot").innerHTML=foot?`<button class="btn cta" id="scgo">${foot}</button>`:"";
  el.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{o.onPlus(S.byId.get(b.dataset.p));drawScan(b.dataset.p)});
  el.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{o.onMinus(S.byId.get(b.dataset.m));drawScan()});
  if(foot)$("#scgo").onclick=()=>{closeScan();if(o.onFoot)o.onFoot()};
}
