/* Shared catalogue workflows. Source selection retains the existing basket. */
const WO = { draft: null, seq: 0 };
async function workflowDefaultWarehouse(previous,who,channel,location){
 if(['whatsapp','facebook'].includes(previous))return;
 SS.ready=false;paintSteps();
 const cfg=await wfRpc('app_fulfillment_config');
 if(S.me?.user_id!==who||S.saleChannel!==channel)return false;
 if(S.loc===location)S.loc=WO.draft?.location||cfg.warehouse||location;
 return true;
}
async function workflowStartOnline(channel = "whatsapp") {
  if (!canAct("online_add"))
    return toast("تسجيل الطلب يحتاج صلاحية طلبات الأونلاين", true);
  const previous=S.saleChannel,who=S.me.user_id,location=S.loc,origin=S.view;
  S.campaignID=null;if(typeof CAMP!=="undefined")CAMP.sig="";
  S.saleChannel = channel;
  S.saleReq = null;
  S.srvNum = null;
  try{if(await workflowDefaultWarehouse(previous,who,channel,location)===false)return}catch(e){SS.ready=false;SS.error='تعذر تحميل مخزن الأونلاين';toast(e.message,true);return}
  if(S.me?.user_id!==who||S.view!==origin||S.saleChannel!==channel)return;
  if (S.view !== "sell") goPage("sell");else vSell();
}
async function workflowSourceChanged(channel,from=S.saleChannel) {
  if (
    (channel === "branch" && !canAct("sale_add")) ||
    (channel !== "branch" && !canAct("online_add"))
  ) {
    toast("تسجيل الطلب يحتاج صلاحية الأونلاين", true);
    return mountSellTools();
  }
  const previous=from,who=S.me.user_id,location=S.loc,origin=S.view;
  S.campaignID=null;if(typeof CAMP!=="undefined")CAMP.sig="";
  S.saleChannel = channel;
  S.saleReq = null;
  S.srvNum = null;
  if(WO.draft){WO.draft.channel=channel;WO.draft.request=uid()}
  SS.ready=false;drawCart();mountSellTools();
  try{if(channel!=='branch'&&await workflowDefaultWarehouse(previous,who,channel,location)===false)return}catch(e){SS.error='تعذر تحميل مخزن الأونلاين';toast(e.message,true);return}
  if(S.me?.user_id!==who||S.view!==origin||S.saleChannel!==channel)return;
  vSell();
}
async function vIssue() {
  const h = $("#main"),
    st = mv.issue;
  st.from =
    st.from || (openLocs().some((l) => l.id === "main") ? "main" : S.loc);
  h.innerHTML = `<div class="row pghead"><h2 class="sp">الصرف من مخزن إلى فرع</h2><button class="chip" id="issuefollow">متابعة التكليفات</button></div><div class="card mvform" id="issueform"></div><div id="issuelist"></div><div id="issuebar" class="mvbar"></div><details class="mvhist"><summary>سجل أذونات الصرف القديمة</summary><div id="mvhf"></div><div id="mvh"></div></details>`;
  $("#issuefollow").onclick = () => wfTasksPage(true);
  mvHistory("issue");
  const form = $("#issueform");
  if (!canAct("dispatch_add")) {
    form.innerHTML =
      "<p>حسابك للعرض فقط. إنشاء الصرف يحتاج صلاحية تكليفات الصرف من الإدارة.</p>";
    return;
  }
  form.innerHTML = `<div class="pp-form"><label>من المخزن<select id="issuefrom">${wfOpts(openLocs(), st.from)}</select></label><label>إلى الفرع / الأوبن داي<select id="issueto">${wfOpts(
    S.locs.filter((l) => !l.closed && l.id !== st.from),
    st.other,
  )}</select></label><label>الموظف المكلف بالصرف<select id="issueperson"><option value="">جاري تحميل الموظفين...</option></select></label></div><div id="issuelines"></div><label>ملاحظات<textarea id="issuenote" maxlength="1000">${esc(st.note)}</textarea></label><p class="muted">تسجيل التكليف يرسل إشعارًا بدون تحريك الرصيد. تأكيد الموظف يخصم من المصدر ويضيف للفرع فورًا. الأوبن داي يظهر بعد إنشائه من صفحته.</p><button class="btn cta" id="issuesave">تسجيل أمر الصرف وإشعار الموظف</button>`;
  pickFlow({
    box: $("#issuelines"),
    list: $("#issuelist"),
    bar: $("#issuebar"),
    st,
    pool: () => S.prods.filter((p) => !isBundle(p.id)),
    loc: st.from,
    showQty: true,
    price: true,
  });
  $("#issuefrom").onchange = (e) => {
    st.from = e.target.value;
    if (st.other === st.from) st.other = "";
    st.req = null;
    vIssue();
  };
  $("#issueto").onchange = (e) => {
    st.other = e.target.value;
    st.req = null;
  };
  $("#issuenote").oninput = (e) => {
    st.note = e.target.value;
    st.req = null;
  };
  try {
    const ps = await wfRpc("app_fulfillment_people");
    if (!form.isConnected) return;
    $("#issueperson").innerHTML = wfOpts(ps, st.person);
    $("#issueperson").onchange = (e) => {
      st.person = e.target.value;
      st.req = null;
    };
  } catch (e) {
    return wfError(form, e);
  }
  ppBusy($("#issuesave"), async () => {
    if (!st.other || !st.person || !st.lines.size)
      throw new Error("حدد الفرع والموظف والأصناف");
    st.req = st.req || uid();
    const id = await wfRpc("app_transfer_plan", {
      p_from: st.from,
      p_to: st.other,
      p_assignee: st.person,
      p_items: [...st.lines].map(([product_id, qty]) => ({ product_id, qty })),
      p_note: st.note,
      p_request: st.req,
    });
    st.lines.clear();
    st.note = "";
    st.req = null;
    toast("اتسجل أمر الصرف بدون خصم مخزون");
    await vIssue();
    wfOpenTask(id);
  });
}
async function workflowCheckout() {
  if (!S.cart.size) return;
  if (!canAct("online_add")) return toast("غير مسموح بتسجيل الأونلاين", true);
  const seq=++WO.seq,who=S.me.user_id,channel=S.saleChannel;
  const sig = JSON.stringify([...S.cart]),c=S.cust||{};
  let base=cartNums();
  if (!WO.draft)
    WO.draft = {
      sig,
      request: uid(),
      channel: S.saleChannel,
      name: c.name || "",
      phone: c.phone || "",
      phone_alt: "",
      governorate: c.card?.governorate || "",
      address: c.card?.address || "",
      shipping: 0,
      discount: Math.max(0, base.sub - base.total),
      discount_kind: "amount",
      note: "",
      person: "",
      location: S.loc,
      pay_method: "cash",
    };
  const d = WO.draft;
  if (d.sig !== sig) {
    d.sig = sig;
    d.request = uid();
  }
  const contentSig = JSON.stringify([
    [...S.gifts],
    S.code,
    [...S.cart.keys()].map((id) => S.byId.get(id).price),
  ]);
  if (d.contentSig !== contentSig) {
    d.contentSig = contentSig;
    d.request = uid();
  }
  d.channel = S.saleChannel;
  if(!WF_GOV.includes(d.governorate))d.governorate="";
  try {
    const [cfg, people] = await Promise.all([
      wfRpc("app_fulfillment_config"),
      wfRpc("app_fulfillment_people"),
    ]);
    d.person = d.person || cfg.assignee || "";
    d.location = S.loc;
    if(S.me?.user_id!==who||S.view!=="sell"||S.saleChannel!==channel||seq!==WO.seq)return;
    await salesStockSync(true);
    base=cartNums();
    const quote=await wfRpc("app_branch_offer_quote",{p_location:d.location,p_items:[...S.cart].map(([product_id,qty])=>({product_id,qty})),p_channel:S.saleChannel,p_campaign:d.location===S.loc?S.campaignID||null:null});
    if(S.me?.user_id!==who||S.saleChannel!==channel||S.loc!==d.location||seq!==WO.seq)return;
    salesOffersAccept(quote);
    d.offer=quote.selected||null;d.campaign_id=d.offer?.id||null;
    const cut=Number(d.offer?.discount||0),minimum=Math.max(base.sub-base.total,cut);
    if(d.discount_kind==='amount' && (Number(d.discount)===d.autoDiscount||Number(d.discount)<minimum))d.discount=minimum;
    d.autoDiscount=minimum;

    ppSheetOpen(
      "استكمال طلب أونلاين",
      `<h2>طلب ${esc(WF_CHANNEL[S.saleChannel])}</h2><div id="onlineitems">${[
        ...S.cart,
      ]
        .map(([id, q]) => {
          const p = S.byId.get(id);
          return `<div class="row"><span class="sp">${esc(p.name)} ${esc(p.size_label || "")} × ${num(q)}</span><b>${money2(Number(p.price) * q)}</b></div>`;
        })
        .join(
          "",
        )}</div><button class="chip" id="onlineback">تعديل المنتجات والكميات</button><div class="pp-form"><div class="row"><input id="wonlookup" type="search" placeholder="تليفون العميل أو كوده"><button class="chip" id="wonfind">تحميل بيانات العميل</button></div><label>اسم العميل<input id="wonname" maxlength="100" value="${esc(d.name)}"></label><label>التليفون الأساسي<input id="wonphone" type="tel" dir="ltr" value="${esc(d.phone)}"></label><label>تليفون إضافي (اختياري)<input id="wonphone_alt" type="tel" dir="ltr" value="${esc(d.phone_alt)}"></label><label>المحافظة<select id="wongovernorate"><option value="">اختر المحافظة</option>${WF_GOV.map((g) => `<option ${g === d.governorate ? "selected" : ""}>${esc(g)}</option>`).join("")}</select></label><label>العنوان بالتفصيل<textarea id="wonaddress" maxlength="500">${esc(d.address)}</textarea></label><label>مخزن الصرف<select id="wonlocation">${wfOpts(openLocs(), d.location)}</select></label><label>الموظف المكلف بالتجهيز<select id="wonperson">${wfOpts(people, d.person)}</select></label><label>الخصم<input id="wondiscount" type="number" min="0" step="0.01" value="${d.discount}"></label><label>نوع الخصم<select id="wondiscountkind"><option value="amount" ${d.discount_kind === "amount" ? "selected" : ""}>جنيه</option><option value="percent" ${d.discount_kind === "percent" ? "selected" : ""}>نسبة %</option></select></label><label>الشحن<input id="wonshipping" type="number" min="0" step="0.01" value="${d.shipping}"></label><label>الدفع<select id="wonpay_method"><option value="cash">نقدي / عند الاستلام</option><option value="instapay">إنستاباي</option><option value="vodafone">فودافون كاش</option></select></label><label>ملاحظات<textarea id="wonnote" maxlength="1000">${esc(d.note)}</textarea></label></div><div id="onlinegifts">${manualGiftLines()}${d.offer?.discount_kind==="gift"?`<p>هدية العرض: ${esc(S.byId.get(d.offer.gift_product_id)?.name||"منتج")} × ${num(d.offer.gift_qty)} · ${esc(d.offer.name)}</p>`:""}</div><button class="chip" id="onlinegift">اختيار هدية من المنتجات</button>${S.code ? `<p>كود الخصم: ${esc(S.code)}</p>` : ""}<p id="onlinetotal" aria-live="polite"></p><p class="muted">التسجيل لا يخصم مخزون ولا يسجل مبيعات. الموظف المكلف يؤكد الصرف مع شركة الشحن. مسجل الطلب: ${esc(S.me.name || S.me.username)}.</p>${ppButtons("تسجيل الطلب وإرساله للتجهيز")}`,
    );
    for (const key of [
      "name",
      "phone",
      "phone_alt",
      "governorate",
      "address",
      "location",
      "person",
      "shipping",
      "discount",
      "note",
      "pay_method",
    ]) {
      const input = $("#won" + key);
      input.value = d[key];
      input.oninput = input.onchange = () => {
        d[key] = input.value;
        d.request = uid();
        total();
      };
    }
    $("#wonlocation").onchange=()=>{S.loc=d.location=$("#wonlocation").value;d.request=uid();S.saleReq=null;S.campaignID=null;CAMP.sig="";closeSheet();vSell();workflowCheckout()};
    const total = () => {
      const raw = Number(d.discount) || 0,
        disc =
          $("#wondiscountkind").value === "percent"
            ? Math.round(base.sub * raw) / 100
            : raw;
      d.discount_amount = disc;
      d.total = Math.round((base.sub - disc + Number(d.shipping)) * 100) / 100;
      $("#onlinetotal").textContent =
        `المنتجات ${money2(base.sub)} · الخصم ${money2(disc)} · الشحن ${money2(d.shipping)} · الإجمالي ${money2(d.total)}`;
    };
    $("#wondiscountkind").onchange = (e) => {
      d.discount_kind = e.target.value;
      d.request = uid();
      total();
    };
    total();
    $("#wonfind").onclick = async () => {
      try {
        const c = await wfRpc("app_order_customer_find", {
          p_query: $("#wonlookup").value,
        });
        if (!c.found) return toast("عميل جديد؛ اكتب بياناته");
        for (const k of ["name", "phone", "address", "governorate"]) {
          d[k] = k==="governorate"&&!WF_GOV.includes(c[k])?"":c[k] || "";
          $("#won" + k).value = d[k];
        }
        d.request = uid();
        toast("اتحملت بيانات العميل");
      } catch (e) {
        toast(e.message, true);
      }
    };
    $("#onlineback").onclick = () => {
      closeSheet();
      drawCart();
    };
    $("#onlinegift").onclick = () => openGift(workflowCheckout);
    $("#onlinegifts").onclick = (e) => {
      if (e.target.closest("[data-gx]")) {
        giftClick(e);
        workflowCheckout();
      } else giftClick(e, workflowCheckout);
    };
    ppBusy($("#ppok"), async () => {
      const box=$('#sh .box'),request=d.request,content=JSON.stringify([S.loc,S.saleChannel,[...S.cart],[...S.gifts]]);box.inert=true;SS.saving=true;
      try{
      const retry=d.sentRequest===d.request;
      if(!retry){const oldTotal=d.total;await salesPreflight();const fresh=await wfRpc('app_branch_offer_quote',{p_location:d.location,p_items:[...S.cart].map(([product_id,qty])=>({product_id,qty})),p_channel:S.saleChannel,p_campaign:d.campaign_id||null});if(Number(cartNums().sub)!==Number(base.sub)||JSON.stringify(fresh.selected||null)!==JSON.stringify(d.offer||null)){await workflowCheckout();throw new Error('الأسعار أو العرض اتغيروا؛ راجع الطلب ثم أكّد مرة أخرى')}if(d.total!==oldTotal)throw new Error('الإجمالي اتغير؛ راجع الطلب')}
      if (
        !(d.total >= 0) ||
        d.discount_amount < 0 ||
        d.discount_amount > base.sub
      )
        throw new Error("راجع الخصم والإجمالي");
      if(S.me?.user_id!==who||WO.draft!==d||d.request!==request||JSON.stringify([S.loc,S.saleChannel,[...S.cart],[...S.gifts]])!==content)throw new Error('محتوى الطلب اتغير؛ راجعه قبل التأكيد');
      d.sentRequest=request;
      const id = await wfRpc("app_online_order_create", {
        p: {
          channel: S.saleChannel,
          name: d.name,
          phone: phoneOf(d.phone),
          phone_alt: phoneOf(d.phone_alt),
          governorate: d.governorate,
          address: d.address,
          location: d.location,
          shipping: Number(d.shipping),
          discount: d.discount_amount,
          note: d.note,
          pay_method: d.pay_method,
          expected_total: d.total,
          code: S.code || null,
          campaign_id:d.campaign_id||null,
        },
        p_items: [...S.cart].map(([product_id, qty]) => ({ product_id, qty })),
        p_gifts: [...S.gifts].map(([product_id, qty]) => ({ product_id, qty })),
        p_assignee: d.person || null,
        p_request: d.request,
      });
      if(S.me?.user_id!==who||WO.draft!==d||d.request!==request)return;
      closeSheet();
      S.cart.clear();
      S.gifts.clear();
      S.saleReq = null;
      S.code = S.codeInfo = null;
      S.srvNum = null;
      delete DISCOUNT[S.loc];
      WO.draft = null;
      drawCart();
      toast("اتسجل الطلب واترسل للتجهيز بدون خصم مخزون");
      goPage("ord");
      }finally{SS.saving=false;if(box.isConnected)box.inert=false}
    });
  } catch (e) {
    toast(e.message, true);
  }
}
