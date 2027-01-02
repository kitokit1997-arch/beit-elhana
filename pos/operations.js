/* Cashier operations. The stock branch and the marketing source are separate fields. */
const SALE_CHANNELS={branch:"بيع من الفرع",whatsapp:"أونلاين · واتساب",facebook:"أونلاين · ماسنجر",website:"طلب الموقع"};
const supplierOptions=()=>[["","كل الموردين"],...(S.inventorySups?.suppliers||[]).map(s=>[s.id,s.name])];
const supplierMatch=(id,supplier)=>!supplier||(S.inventorySups?.items||[]).some(i=>i.product_id===id&&i.supplier_id===supplier);
function mountSellTools(){
  const host=$("#selltools");if(!host)return;
  const c=S.cust;
  host.innerHTML=`<section class="card sell-tools"><label>مصدر البيع<select id="salechannel">${Object.entries(SALE_CHANNELS).filter(([k])=>k!=="website"&&(k==="branch"?canAct("sale_add"):canAct("online_add"))).map(([k,t])=>`<option value="${k}" ${(S.saleChannel||"branch")===k?"selected":""}>${t}</option>`).join("")}</select></label><small class="muted">بيع الفرع يتسجل فورًا. واتساب وماسنجر يفتحوا نموذج طلب للتجهيز والشحن.</small>
  <div class="row"><input type="search" id="sellcustomer" placeholder="تليفون العميل أو كوده أو رابط QR" aria-label="تليفون العميل أو كوده أو رابط QR"><button class="chip" id="sellfind">بحث</button><button class="chip" id="sellqr" aria-label="مسح QR العميل">${ic.qr}</button></div>
  <div id="sellcustinfo" aria-live="polite">${c?.id?`<b>${esc(c.name)}</b> · <bdi dir="ltr">${esc(c.phone||"")}</bdi> · ${esc(c.code||"")} <button class="chip" id="sellcustclear">شيل العميل</button>`:"اختار العميل قبل إضافة المنتجات علشان مشترياته ونقاطه تتسجل على حسابه."}</div></section>`;
  $('#salechannel').onchange=e=>{const value=e.target.value,previous=S.saleChannel,me=S.me;if((value==='branch'&&!canAct('sale_add'))||(value!=='branch'&&!canAct('online_add'))){toast('غير مسموح بتسجيل هذا المصدر',true);return mountSellTools()}if(typeof workflowSourceChanged==='function')return workflowSourceChanged(value);S.saleChannel=value;S.saleReq=null;SS.ready=false;drawCart();const seq=mountSellTools.sourceSeq=(mountSellTools.sourceSeq||0)+1;extras().then(()=>{if(S.me===me&&S.view==='sell'&&mountSellTools.sourceSeq===seq)return workflowSourceChanged(value,previous)},err=>toast(err.message,true))};
  if(typeof campaignPaint==="function")campaignPaint();
  if($("#sellcustclear"))$("#sellcustclear").onclick=dropCust;
  const choose=async q=>{const k=await findCust(q);if(!k)return false;await setCust(k);return "العميل: "+k.name};
  $("#sellqr").onclick=()=>openScan({title:"كيو آر العميل",custOnly:true,onCust:choose,onClose:mountSellTools});
  const search=async()=>{
    const raw=$("#sellcustomer").value.trim(),button=$("#sellfind"),info=$("#sellcustinfo");if(!raw)return;
    button.disabled=true;info.textContent="بنبحث عن العميل...";
    try{
      let q;const ph=phoneOf(raw);
      if(isPhone(ph)){const {data,error}=await sb.rpc("app_customer_find",{p_phone:ph});if(error)throw error;if(!data?.found)throw new Error("الرقم مش مسجل؛ تقدر تضيف بيانات العميل عند تأكيد البيع.");q={p_id:data.user_id}}
      else if(/^https?:\/\//i.test(raw)){const u=new URL(raw),token=u.searchParams.get("m");if(!token)throw new Error("رابط كيو آر العميل غير صحيح");q={p_token:token}}
      else q={p_code:norm(raw).replace(/\s/g,"").toUpperCase()};
      if(!await choose(q))throw new Error("العميل مش موجود؛ راجع الكود.");
    }catch(e){if(info.isConnected)info.textContent=e.message;toast(e.message,true)}finally{if(button.isConnected)button.disabled=false}
  };
  $("#sellfind").onclick=search;$("#sellcustomer").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();search()}};
}
function voidSaleDialog(id,sale,done){
  if(!canAct("sale_void"))return toast("غير مسموح بإلغاء الفاتورة",true);
  closeSheet();
  ppSheetOpen("إلغاء الفاتورة",`<h2>إلغاء الفاتورة</h2><p>فاتورة <bdi dir="ltr">${esc(String(id).slice(-6).toUpperCase())}</bdi> · ${money2(sale.total)}</p><p>هيتم إلغاء صافي البيع والمرتجعات التابعة، ورجوع الكميات المتبقية مرة واحدة. أصل الفاتورة وسبب الإلغاء محفوظين للمراجعة.</p><label>سبب الإلغاء<textarea id="voidreason" maxlength="500" placeholder="مثال: فاتورة تجربة، أو تسجيل مكرر"></textarea></label>${ppButtons("تأكيد إلغاء الفاتورة")}`);
  ppBusy($("#ppok"),async()=>{const reason=$("#voidreason").value.trim();if(reason.length<3)throw new Error("اكتب سبب الإلغاء");await ppRpc("app_sale_void",{p_sale:id,p_reason:reason});closeSheet();toast("اتلغت الفاتورة واتحدث صافي المخزون والحسابات");await done()});
}
function reportTools(){
  const host=$("#rproot .pghead");if(!host)return;
  exportMount(host,()=>salesExport());
  if(can("rep")&&!$("#voidarchive")){const b=document.createElement("button");b.className="chip";b.id="voidarchive";b.textContent="الفواتير الملغاة";b.onclick=voidArchive;host.append(b)}
}
async function voidArchive(){
  ppSheetOpen("الفواتير الملغاة",`<h2>الفواتير الملغاة</h2><div id="voidlist">جاري التحميل...</div><button class="btn ghost" data-x>رجوع</button>`);
  const host=$("#voidlist");
  try{
    let q=sb.from("sales").select("id,total,created_at,employee,seller_code,voided_at,void_reason,location_id").not("voided_at","is",null).order("voided_at",{ascending:false});
    const list=await fetchAll(()=>q);if(!host.isConnected)return;
    const allowed=list.filter(s=>myLocs().some(l=>l.id===s.location_id));
    host.innerHTML=allowed.map(s=>`<article class="line"><div class="sp"><b>${esc(s.employee||"—")} · ${money2(s.total)}</b><div>${esc(qDate(s.voided_at))} · ${esc(s.void_reason||"")}</div></div><button class="chip" data-vbill="${esc(s.id)}">عرض الأصل</button></article>`).join("")||"مفيش فواتير ملغاة";
    host.querySelectorAll("[data-vbill]").forEach(b=>b.onclick=()=>{closeSheet();openBill("sale",b.dataset.vbill)});
    exportMount(host,()=>[{name:"الفواتير الملغاة",rows:[["الفاتورة","البائع","الكود","المبلغ الأصلي","تاريخ الإلغاء","السبب"],...allowed.map(s=>[s.id,s.employee,s.seller_code,Number(s.total),s.voided_at,s.void_reason])]}]);
  }catch(e){if(host.isConnected)host.textContent=e.message}
}
function advanceForm(p,st,done){
  const req=uid();
  ppSheetOpen("تسجيل سلفة",`<h2>تسجيل سلفة · ${esc(p.name)}</h2><div class="muted">تسجيل مبلغ تم تسليمه للموظف بالفعل. يُخصم مرة واحدة من مرتب شهر التاريخ المختار.</div><label>اليوم<input type="date" id="avday" value="${cairoDay(0)}" max="${cairoDay(0)}"></label><label>المبلغ<input type="number" min="0.01" step="0.01" id="avamount"></label><label>البيان<input id="avnote" maxlength="500" placeholder="سلفة نقدية"></label>${ppButtons("تسجيل السلفة")}`);
  ppBusy($("#ppok"),async()=>{const amount=Number($("#avamount").value);if(!Number.isFinite(amount)||amount<=0)throw new Error("اكتب مبلغ السلفة");await ppRpc("app_advance_add",{p_user:p.user_id,p_day:$("#avday").value,p_amount:amount,p_note:$("#avnote").value,p_request:req});closeSheet();toast("اتسجلت السلفة");await done()});
}
function payrollBonusButton(rows,done){
  const h=$("#main .pghead");if(!h||$("#bulkbonus"))return;
  const b=document.createElement("button");b.id="bulkbonus";b.className="btn ghost";b.textContent="نسبة بونص المبيعات";h.append(b);
  b.onclick=()=>{
    ppSheetOpen("بونص المبيعات",`<h2>نسبة بونص المبيعات</h2><label>من شهر<input type="month" id="bmmonth" value="${payYm(payAll.y,payAll.m).slice(0,7)}"></label><label>النسبة %<input type="number" id="bmpct" min="0" max="100" step="0.01"></label><p>النسبة من صافي مبيعات الموظف بعد الخصم والمرتجعات، وتشمل واتساب وفيسبوك. طلبات الموقع منفصلة.</p><div id="bmpeople">${rows.map(r=>`<label class="row"><input type="checkbox" value="${esc(r.user_id)}" ${r.configured?"":"disabled"}>${esc(r.name)}${r.configured?"":" — حدد الأساسي أولًا"}</label>`).join("")}</div>${ppButtons("حفظ النسبة للمختارين")}`);
    ppBusy($("#ppok"),async()=>{const pct=Number($("#bmpct").value),month=$("#bmmonth").value;if(!$("#bmpct").value||!Number.isFinite(pct)||pct<0||pct>100||!month)throw new Error("راجع الشهر والنسبة");const ids=[...$("#bmpeople").querySelectorAll("input:checked")].map(e=>e.value);if(!ids.length)throw new Error("اختار الموظفين");await ppRpc("app_pay_bonus_set",{p_users:ids,p_month:month+"-01",p_pct:pct});closeSheet();toast("نسبة البونص اتحفظت");await done()});
  };
}
async function createPosProduct(){
  const sups=S.inventorySups?.suppliers||[];
  ppSheetOpen("منتج للكاشير",`<h2>إضافة منتج للكاشير فقط</h2><div class="muted">مناسب للعبوات القديمة والمنتجات الموسمية. مش هيظهر في متجر العملاء.</div><div class="pp-form"><label>الاسم<input id="npname" maxlength="150"></label><label>كود فريد<input id="npcode" dir="ltr" maxlength="40"></label><label>الحجم / العبوة<input id="npsize" placeholder="500 جم · عبوة قديمة"></label><label>القسم<input id="npcat"></label><label>السعر<input id="npprice" type="number" min="0" step="0.01"></label><label>رابط الصورة (اختياري)<input id="npimage" type="url"></label><label>الوصف<textarea id="npdesc"></textarea></label><label>المورد<select id="npsupplier"><option value="">من غير مورد</option>${sups.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label>${canEdit("all")?`<label>فرع الرصيد الافتتاحي<select id="nploc">${openLocs().map(l=>`<option value="${esc(l.id)}">${esc(l.name)}</option>`).join("")}</select></label><label>الرصيد الافتتاحي (اختياري)<input type="number" id="npqty" min="0" step="1"></label>`:""}</div>${ppButtons("إضافة المنتج")}`);
  ppBusy($("#ppok"),async()=>{
    const p={name:$("#npname").value.trim(),code:$("#npcode").value.trim(),size_label:$("#npsize").value.trim(),category:$("#npcat").value.trim(),price:Number($("#npprice").value),image:$("#npimage").value.trim(),description:$("#npdesc").value.trim()};
    if(!p.name||!p.code||!$("#npprice").value||!Number.isFinite(p.price)||p.price<0)throw new Error("اكتب الاسم والكود والسعر الصحيح");
    const raw=$("#npqty")?.value||"",qty=raw===""?null:Number(raw);if(qty!==null&&(!Number.isInteger(qty)||qty<0))throw new Error("الرصيد لازم عدد صحيح");
    await ppRpc("app_product_create",{p,p_location:$("#nploc")?.value||null,p_qty:qty,p_supplier:$("#npsupplier").value||null});
    await loadData();await LOADERS.inventorySups();closeSheet();toast("اتضاف للكاشير فقط");vProd();
  });
}
function wireAdvanceCancel(host,p,st,done){
  host.querySelectorAll('[data-advancecancel]').forEach(b=>b.onclick=()=>payAsk('إلغاء تسجيل السلفة',p.name,'يلغى قيد السلفة من كشف المرتب مع الاحتفاظ بتاريخه.','تأكيد الإلغاء',async()=>{await ppRpc('app_advance_cancel',{p_id:b.dataset.advancecancel});closeSheet();await done()}));
}
