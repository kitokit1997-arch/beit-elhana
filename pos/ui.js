/* ---------- ماسح الكيو آر ---------- */
let scan=null;
const loadJsQR=()=>loadJsQR.p??=new Promise((ok,no)=>{const s=document.createElement("script");s.src="jsqr.js";s.onload=()=>ok(window.jsQR);s.onerror=()=>{loadJsQR.p=null;no(new Error("jsqr"))};document.head.append(s)});
let beepCtx=null;
function beep(ok){try{beepCtx??=new (window.AudioContext||window.webkitAudioContext)();beepCtx.resume();const o=beepCtx.createOscillator(),g=beepCtx.createGain();o.frequency.value=ok?1150:260;g.gain.setValueAtTime(.16,beepCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,beepCtx.currentTime+(ok?.14:.3));o.connect(g).connect(beepCtx.destination);o.start();o.stop(beepCtx.currentTime+.32)}catch(e){}
  if(navigator.vibrate)navigator.vibrate(ok?60:[60,60,60])}
function openScan(){
  if(scan)return;const st=scan={stream:null,last:"",seen:0,run:0};beep.warm=1;
  document.body.insertAdjacentHTML("beforeend",`<div class="scan" id="scan" role="dialog" aria-modal="true" aria-label="كاشير"><div class="scv"><video id="scvid" playsinline muted autoplay></video><div class="scframe" id="scfr"><i></i></div><div class="sctop"><b>كاشير</b><span>${esc(locShort(S.loc))}</span><button id="scx" aria-label="إغلاق"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="scmsg" id="scmsg" role="status">بنفتح الكاميرا...</div></div>
  <div class="scp"><form class="scman" id="scman"><input type="text" id="sccode" inputmode="numeric" autocomplete="off" placeholder="أو اكتب كود المنتج" aria-label="كود المنتج"><button class="btn">ضيف</button></form><div id="sclines"></div><div id="scfoot"></div></div></div>`);
  document.body.classList.add("noscroll");
  $("#scx").onclick=closeScan;
  $("#scman").onsubmit=e=>{e.preventDefault();const i=$("#sccode");if(i.value.trim()){scanHit(i.value);i.value=""}};
  drawScan();startCam(st);
}
function closeScan(){if(!scan)return;stopCam(scan);scan=null;const el=$("#scan");if(el)el.remove();document.body.classList.remove("noscroll");drawCart()}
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
  const ok=addCart(p.id);beep(ok);scMsg(ok?"اتضاف: "+p.name:"ما اتضافش: "+p.name);
  if(f){f.classList.remove("ok","no");void f.offsetWidth;f.classList.add(ok?"ok":"no")}
  drawScan(ok?p.id:null);
}
function drawScan(hot){
  const el=$("#sclines");if(!el)return;const {t,n}=cartTotal();
  el.innerHTML=[...S.cart].reverse().map(([id,q])=>{const p=S.byId.get(id);return `<div class="line ${id===hot?"hot":""}">${picOf(p)?`<img src="${IMG_BASE}${esc(picOf(p))}.webp" alt="">`:""}<div class="nm">${esc(p.name)}<div class="muted">${esc(p.size_label||"")} · ${money2(p.price)}</div></div><div class="step"><button data-m="${id}" aria-label="نقص">−</button><b>${num(q)}</b><button data-p="${id}" aria-label="زود">+</button></div></div>`}).join("")||`<div class="scempty">${ic.qr}<span>السلة فاضية. امسح أول منتج.</span></div>`;
  $("#scfoot").innerHTML=n?`<button class="btn cta" id="scgo"><span>كمّل البيع (${num(n)})</span><b>${money2(t)}</b></button>`:"";
  el.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{addCart(b.dataset.p);drawScan(b.dataset.p)});
  el.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{S.saleReq=null;const id=b.dataset.m,q=S.cart.get(id)-1;q<=0?S.cart.delete(id):S.cart.set(id,q);drawCart();drawScan()});
  if($("#scgo"))$("#scgo").onclick=()=>{closeScan();openCart()};
}
