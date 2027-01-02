/* Assigned warehouse fulfillment. All stock mutations are authorized and atomic RPCs. */
const WF_CHANNEL = { site: "الموقع", whatsapp: "واتساب", facebook: "ماسنجر" };
const WF_STATE = {
  queued: "بانتظار الصرف",
  partial: "صُرف جزء",
  dispatched: "تم الصرف",
  corrected: "تم الصرف مع تصحيح",
  cancelled: "ملغي",
};
const WF_ORDER = {
  new: "طلب جديد",
  confirmed: "معتمد للتجهيز",
  out_for_delivery: "خرج مع الشحن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
  returned: "مرتجع",
};
const WF_GOV = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "المنوفية",
  "الغربية",
  "الشرقية",
  "الدقهلية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "الوادي الجديد",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
];
const WF = {
  mine: true,
  state: "open",
  kind: "",
  orders: [],
  channel: "",
  orderStatus: "",
  query: "",
  from: "",
  to: "",
  report: null,
};
const wfRpc = async (n, p = {}) => {
  const { data, error } = await sb.rpc(n, p);
  if (error) throw new Error(error.message);
  return data;
};
const wfAt = (x) =>
  x
    ? new Date(x).toLocaleString("ar-EG-u-nu-latn", {
        timeZone: "Africa/Cairo",
      })
    : "—";
const wfOpts = (a, v, blank = "اختار") =>
  `<option value="">${esc(blank)}</option>` +
  a
    .map(
      (x) =>
        `<option value="${esc(x.id)}" ${x.id === v ? "selected" : ""}>${esc(x.name)}${x.code ? " · " + esc(x.code) : ""}</option>`,
    )
    .join("");
const wfLineName = (i) => esc(i.name + " " + (i.size_label || ""));
const wfTracking = (t) =>
  `${t.carrier ? `<span>${esc(t.carrier)}</span> · ` : ""}${t.tracking_code ? `<bdi dir="ltr">${esc(t.tracking_code)}</bdi> ` : ""}${/^https?:\/\/\S+$/i.test(t.tracking_url || "") ? `<a href="${esc(t.tracking_url)}" target="_blank" rel="noopener noreferrer">تتبع الشحنة</a>` : ""}`;
function wfError(host, e) {
  if (host.isConnected)
    host.innerHTML = `<p class="error">${esc(e.message)}</p>`;
}
function wfSheets(tasks) {
  return [
    {
      name: "تكليفات الصرف",
      rows: [
        [
          "رقم التكليف",
          "النوع",
          "من",
          "إلى",
          "الموظف المكلف",
          "الحالة",
          "تاريخ التسجيل",
          "تاريخ الصرف",
          "الصنف",
          "مطلوب",
          "تم صرفه",
          "المنفذ",
          "وقت التأكيد",
        ],
        ...tasks.flatMap((t) =>
          (t.items || []).map((i) => [
            t.task_no,
            t.kind === "order" ? "طلب أونلاين" : "تحويل",
            t.from_name,
            t.to_name || t.order?.name,
            t.assignee,
            WF_STATE[t.state],
            wfAt(t.created_at),
            wfAt(t.dispatched_at),
            i.name + " " + (i.size_label || ""),
            i.requested_qty,
            i.dispatched_qty,
            i.executor,
            wfAt(i.dispatched_at),
          ]),
        ),
      ],
    },
  ];
}
async function vTasks() {
  WF.mine = true;
  return wfTasksPage(false);
}
async function vDispatch() {
  return wfTasksPage(true);
}
async function wfTasksPage(coordinator) {
  const host = $("#main");
  host.innerHTML = `<div class="pghead row"><h2 class="sp">${coordinator ? "تكليفات الصرف والتحويل" : "مهام التجهيز الخاصة بي"}</h2>${coordinator && canEdit("dispatch_plan") ? '<button class="btn" id="wfnew">تكليف صرف جديد</button>' : ""}${coordinator && canDel("dispatch_plan") ? '<button class="chip" id="wfconfig">إعداد التجهيز</button>' : ""}</div><p class="muted">تسجيل التكليف لا يخصم المخزون. تأكيد الموظف هو إثبات الصرف الفعلي${coordinator ? " ويضيف التحويل للفرع المستلم فورًا" : ""}.</p><div class="row wf-filters"><label>الحالة<select id="wfstate"><option value="open">قيد التنفيذ</option><option value="all">الكل</option>${Object.entries(
    WF_STATE,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join(
      "",
    )}</select></label><label>النوع<select id="wfkind"><option value="">الكل</option><option value="transfer">تحويل فرع / أوبن داي</option><option value="order">أونلاين</option></select></label></div><div id="wflist" aria-live="polite">جاري التحميل...</div>`;
  if ($("#wfnew")) $("#wfnew").onclick = wfTransferForm;
  if ($("#wfconfig")) $("#wfconfig").onclick = wfConfigForm;
  const list = $("#wflist");
  $("#wfstate").value = WF.state;
  $("#wfkind").value = WF.kind;
  try {
    const data = await wfRpc("app_fulfillment_list", {
      p_mine: !coordinator,
      p_kind: coordinator ? "transfer" : null,
    });
    if (!list.isConnected) return;
    const draw = () => {
      WF.state = $("#wfstate").value;
      WF.kind = $("#wfkind").value;
      const shown = data.filter(
        (t) =>
          (!WF.kind || t.kind === WF.kind) &&
          (["all", "open"].includes(WF.state)
            ? WF.state === "all" || ["queued", "partial"].includes(t.state)
            : t.state === WF.state),
      );
      list.innerHTML =
        shown.map((t) => wfTaskCard(t)).join("") ||
        '<div class="card">مفيش تكليفات بالحالة دي.</div>';
      list
        .querySelectorAll("[data-task]")
        .forEach((b) => (b.onclick = () => wfOpenTask(b.dataset.task)));
    };
    $("#wfstate").onchange = $("#wfkind").onchange = draw;
    draw();
    exportMount(host, () => wfSheets(data));
  } catch (e) {
    wfError(list, e);
  }
}
function wfTaskCard(t) {
  return `<article class="card wf-card"><div class="row"><b class="sp">#${num(t.task_no)} · ${t.kind === "order" ? "أونلاين · " + esc(WF_CHANNEL[t.order?.channel] || "") : esc(t.from_name) + " ← " + esc(t.to_name)}</b><span class="tag">${esc(WF_STATE[t.state])}</span></div>${t.order ? `<p>${esc(t.order.name)} · ${esc(t.order.governorate)} · ${money2(t.order.total)}</p>` : ""}<p>المكلف: ${esc(t.assignee || "لم يتم الإسناد")} · ${num((t.items || []).reduce((n, i) => n + Number(i.dispatched_qty), 0))} / ${num((t.items || []).reduce((n, i) => n + Number(i.requested_qty), 0))} قطعة</p><small class="muted">${esc(wfAt(t.created_at))}</small><div class="row">${wfTracking(t)}<button class="chip" data-task="${esc(t.id)}">التفاصيل${t.can_execute ? " وتأكيد الصرف" : ""}</button></div></article>`;
}
async function wfOpenTask(id) {
  ppSheetOpen(
    "تفاصيل التكليف",
    '<h2>تفاصيل التكليف</h2><div id="wfdetail">جاري التحميل...</div><button class="btn ghost" data-x>إغلاق</button>',
  );
  const h = $("#wfdetail");
  try {
    const t = await wfRpc("app_fulfillment_get", { p_task: id });
    if (!h.isConnected) return;
    const o = t.order,
      canRun = t.can_execute && (!o || o.status === "confirmed");
    h.innerHTML = `<div class="row"><b class="sp">تكليف #${num(t.task_no)}</b><span class="tag">${esc(WF_STATE[t.state])}</span></div><p>من ${esc(t.from_name)}${t.to_name ? " إلى " + esc(t.to_name) : ""}<br>المسجل: ${esc(t.creator)} · المكلف: ${esc(t.assignee || "لم يتم الإسناد")}</p>${o ? `<section class="card"><b>طلب #${num(o.number)} · ${esc(WF_CHANNEL[o.channel])}</b><p>${esc(o.name)} · <bdi dir="ltr">${esc(o.phone)}</bdi>${o.phone_alt ? ' / <bdi dir="ltr">' + esc(o.phone_alt) + "</bdi>" : ""}<br>${esc(o.governorate)} · ${esc(o.address)}</p><p>المنتجات ${money2(o.subtotal)} · الخصم ${money2(o.discount)} · الشحن ${money2(o.shipping)}<br><b>الإجمالي ${money2(o.total)}</b></p>${o.note ? "<p>" + esc(o.note) + "</p>" : ""}${o.status === "new" ? '<p class="error">في انتظار اعتماد الإدارة قبل الصرف.</p>' : ""}</section>` : ""}${t.note ? "<p>" + esc(t.note) + "</p>" : ""}<p>${wfTracking(t)}</p><div class="wf-items">${t.items
      .map((i) => {
        const rem = i.requested_qty - i.dispatched_qty;
        return `<article class="wf-item"><div><b>${wfLineName(i)}${i.gift ? " · هدية" : ""}</b><p>مطلوب ${num(i.requested_qty)} · تم ${num(i.dispatched_qty)} · المتاح ${num(i.available || 0)}</p>${i.dispatched_at ? `<small>${esc(i.executor || "")} · ${esc(wfAt(i.dispatched_at))}</small>` : ""}</div>${canRun && rem > 0 ? `<div class="row"><b data-approved-qty="${esc(i.id)}">الكمية المعتمدة: ${num(rem)}</b><button class="chip" data-send="${esc(i.id)}">تم صرف الصنف</button></div>` : ""}${t.can_correct && ["dispatched", "corrected", "cancelled"].includes(t.state) ? `<button class="chip" data-correct="${esc(i.id)}">تصحيح الكمية</button>` : ""}</article>`;
      })
      .join(
        "",
      )}</div><div class="wf-actions">${canRun ? `<button class="btn" id="wfall">${o ? "تم خروج الطلب بالكامل مع شركة الشحن" : "تم صرف كل المتبقي"}</button><small class="muted">التأكيد يخصم الكميات فعليًا${o ? " ويسجل المبيعات عند اكتمال الطلب" : " ويضيفها للفرع المستلم"}.</small>` : ""}${t.can_plan && ["queued", "partial"].includes(t.state) ? '<button class="btn ghost" id="wfreassign">تغيير الموظف المكلف</button>' : ""}${t.can_track ? '<button class="btn ghost" id="wftrack">بيانات التتبع والشحن</button>' : ""}${t.can_cancel && ["queued", "partial"].includes(t.state) ? '<button class="btn danger" id="wfclose">إلغاء المتبقي فقط</button>' : ""}${o?`<button class="btn ghost" id="wfbill">${o.sale_id?"عرض / طباعة فاتورة البيع":"عرض / طباعة طلب التجهيز"}</button><button class="chip" id="wfprints">مطبوعات داخل الطلب</button>${can("collect")?'<button class="chip" id="wfcollect">حالة التحصيل</button>':""}`:""}${t.can_plan||t.assigned_to===S.me.user_id?'<button class="chip" id="wfworktime">تسجيل وقت العمل لهذا التكليف</button>':""}${t.kind==="transfer"&&canEdit("branch_fin")?'<button class="chip" id="wftransport">تكلفة نقل الرحلة</button>':""}${t.can_edit_quantities&&['queued','partial'].includes(t.state)?'<button class="chip" id="wfeditqty">تعديل الكميات المعتمدة</button>':''}</div><p class="muted">المنفذ يؤكد كامل الكمية المعتمدة للصنف. أي تعديل يحتاج الإدارة ومراجعة الأعداد الجديدة.</p><details><summary>سجل التنفيذ والتعديلات</summary>${t.events.map((e) => `<p>${esc(wfEvent(e, t))}<br><small>${esc(e.actor_name)} · ${esc(wfAt(e.at))}</small></p>`).join("")}</details>`;
    if($("#wfbill"))$("#wfbill").onclick=()=>{closeSheet();openBill(o.sale_id?"sale":"order",o.sale_id||o.id)};
    if($("#wfcollect"))$("#wfcollect").onclick=()=>collectionOrder(o.id);
    if($("#wfprints"))$("#wfprints").onclick=()=>printPackDialog(t).catch(e=>toast(e.message,true));
    if($("#wfworktime"))$("#wfworktime").onclick=()=>workTaskDialog({fulfillment_task_id:t.id,assigned_to:t.assigned_to,source_location:t.from_location,target_location:t.to_location,label:t.kind==="order"?"تجهيز طلب أونلاين #"+o.number:"صرف تكليف #"+t.task_no,activity:t.kind==="order"?"online":"transfer",source_channel:o?.channel});
    if($("#wftransport"))$("#wftransport").onclick=()=>branchCharge({location_id:t.to_location,category:"transport",task_id:t.id});
    if($("#wfeditqty"))$("#wfeditqty").onclick=()=>accessEditQuantities(t);
    const send = (items) => wfDispatchAsk(t, items);
    h.querySelectorAll("[data-send]").forEach(
      (b) =>
        (b.onclick = () => {
          const item=t.items.find(i=>i.id===b.dataset.send),q=item.requested_qty-item.dispatched_qty;
          send([{ item_id: b.dataset.send, qty: q }]);
        }),
    );
    if ($("#wfall")) $("#wfall").onclick = () => send(null);
    if ($("#wfreassign")) $("#wfreassign").onclick = () => wfAssignForm(t);
    if ($("#wftrack")) $("#wftrack").onclick = () => wfTrackingForm(t);
    if ($("#wfclose")) $("#wfclose").onclick = () => wfCloseForm(t);
    h.querySelectorAll("[data-correct]").forEach(
      (b) =>
        (b.onclick = () =>
          wfCorrectForm(
            t,
            t.items.find((i) => i.id === b.dataset.correct),
          )),
    );
  } catch (e) {
    wfError(h, e);
  }
}
function wfEvent(e, t) {
  const p = e.payload || {},
    name = (id) => {
      const i = t.items.find((x) => x.id === id);
      return i ? i.name + " " + (i.size_label || "") : "صنف";
    };
  return (
    {
      quantities_edited:"تعديل الأعداد المعتمدة",
      created: "تسجيل التكليف",
      assigned: "تغيير الموظف المكلف",
      dispatched:
        (p.complete ? "اكتمال الصرف: " : "صرف جزئي: ") +
        (p.items || []).map((i) => name(i.item_id) + " × " + i.qty).join("، "),
      tracking: "تحديث بيانات التتبع",
      cancelled_remaining: "إلغاء المتبقي من التكليف · " + (p.reason || ""),
      order_cancelled: "إلغاء الطلب · " + (p.reason || ""),
      invoice_voided: "إلغاء الفاتورة · " + (p.reason || ""),
      corrected: `تصحيح ${name(p.item_id)}: ${p.before} ← ${p.after} · ${p.reason || ""}`,
    }[e.action] || e.action
  );
}
function wfDispatchAsk(t, items) {
  const req = uid(),
    n = items
      ? items.reduce((a, x) => a + x.qty, 0)
      : t.items.reduce(
          (a, x) => a + Math.max(0, x.requested_qty - x.dispatched_qty),
          0,
        );
  ppSheetOpen(
    "تأكيد الصرف الفعلي",
    `<h2>تأكيد صرف ${num(n)} قطعة</h2><p>أنت ${esc(S.me.name || S.me.username)} تؤكد خروج هذه الكميات فعليًا من ${esc(t.from_name)}${t.to_name ? " إلى " + esc(t.to_name) : " لتسليمها إلى شركة الشحن"}. سيتم الخصم الآن.</p>${ppButtons("نعم، تم الصرف الفعلي")}`,
  );
  ppBusy($("#ppok"), async () => {
    try{await wfRpc("app_fulfillment_confirm", {
      p_task: t.id,p_item:items?.[0]?.item_id||null,p_revision:t.revision,p_request:req,
    })}catch(e){if(String(e.message).includes('التكليف اتعدل')){await wfOpenTask(t.id);toast(e.message,true);return}throw e}
    closeSheet();
    toast("اتسجل الصرف واتحدث المخزون");
    await wfRefreshStock();
    await wfRefreshPage();
    await wfOpenTask(t.id);
  });
}
async function wfRefreshPage() {
  if (S.view === "tasks") await vTasks();
  else if (S.view === "dispatch_plan" || S.view === "move") await vDispatch();
  else if (S.view === "ord") await vOrders();
}
async function wfRefreshStock() {
  try {
    await loadData();
  } catch (e) {
    toast("تم الحفظ؛ حدّث الصفحة لعرض الرصيد الجديد", true);
  }
}
function wfCorrectForm(t, i) {
  const req = uid();
  ppSheetOpen(
    "تصحيح تحويل",
    `<h2>تصحيح ${wfLineName(i)}</h2><p>الصرف المسجل ${num(i.dispatched_qty)}. اكتب العدد الإجمالي الصحيح. الفرق هيتخصم أو يرجع بين الفرعين، والعملية الأصلية محفوظة.</p><label>إجمالي ما صُرف فعليًا<input type="number" id="wfactual" min="0" step="1" value="${i.dispatched_qty}"></label><label>سبب التصحيح<textarea id="wfreason" maxlength="500"></textarea></label>${ppButtons("تسجيل التصحيح")}`,
  );
  ppBusy($("#ppok"), async () => {
    const q = Number($("#wfactual").value);
    if (!$("#wfactual").value || !Number.isInteger(q) || q < 0)
      throw new Error("راجع الكمية");
    await wfRpc("app_transfer_correct", {
      p_task: t.id,
      p_item: i.id,
      p_qty: q,
      p_reason: $("#wfreason").value,
      p_request: req,
    });
    closeSheet();
    toast("اتسجل فرق التصحيح");
    await wfRefreshStock();
    await wfRefreshPage();
    wfOpenTask(t.id);
  });
}
function wfCloseForm(t) {
  ppSheetOpen(
    "إلغاء المتبقي",
    `<h2>إلغاء المتبقي فقط</h2><p>أي كميات صُرفت بالفعل هتفضل في رصيد الفرع. لإرجاعها استخدم تصحيح الكمية بعد إغلاق المتبقي.</p><label>السبب<textarea id="wfreason"></textarea></label>${ppButtons("إلغاء المتبقي")}`,
  );
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_transfer_close", {
      p_task: t.id,
      p_reason: $("#wfreason").value,
    });
    closeSheet();
    await wfRefreshPage();
    wfOpenTask(t.id);
  });
}
async function wfAssignForm(t) {
  try {
    const ps = await wfRpc("app_fulfillment_people");
    ppSheetOpen(
      "إسناد التكليف",
      `<h2>الموظف المسؤول عن الصرف</h2><label>الموظف<select id="wfperson">${wfOpts(ps, t.assigned_to)}</select></label>${ppButtons("إسناد وإشعار الموظف")}`,
    );
    ppBusy($("#ppok"), async () => {
      await wfRpc("app_fulfillment_assign", {
        p_task: t.id,
        p_user: $("#wfperson").value,
      });
      closeSheet();
      await wfRefreshPage();
      wfOpenTask(t.id);
    });
  } catch (e) {
    toast(e.message, true);
  }
}
function wfTrackingForm(t) {
  ppSheetOpen(
    "التتبع",
    `<h2>بيانات الشحن والتتبع</h2><label>شركة الشحن / وسيلة النقل<input id="wfcarrier" maxlength="100" value="${esc(t.carrier || "")}"></label><label>كود التتبع<input id="wfcode" maxlength="200" dir="ltr" value="${esc(t.tracking_code || "")}"></label><label>رابط التتبع<input id="wfurl" type="url" dir="ltr" value="${esc(t.tracking_url || "")}" placeholder="https://..."></label>${ppButtons("حفظ التتبع")}`,
  );
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_fulfillment_tracking", {
      p_task: t.id,
      p_url: $("#wfurl").value,
      p_code: $("#wfcode").value,
      p_carrier: $("#wfcarrier").value,
    });
    closeSheet();
    toast("اتحفظ التتبع");
    await wfRefreshPage();
    wfOpenTask(t.id);
  });
}
async function wfConfigForm() {
  try {
    const [c, ps] = await Promise.all([
      wfRpc("app_fulfillment_config"),
      wfRpc("app_fulfillment_people"),
    ]);
    ppSheetOpen(
      "إعداد تجهيز الموقع",
      `<h2>تجهيز طلبات الموقع</h2><label>المخزن<select id="wfcfgsource">${wfOpts(openLocs(), c.warehouse)}</select></label><label>المكلف افتراضيًا<select id="wfcfgperson">${wfOpts(ps, c.assignee, "بدون إسناد تلقائي")}</select></label><p>الطلبات الجديدة من الموقع تظهر هنا، ويصله إشعار تلقائي عند الإسناد. يلزم اعتماد الطلب قبل تأكيد الصرف. التغيير يطبق على الطلبات الجديدة.</p>${ppButtons("حفظ الإعداد")}`,
    );
    ppBusy($("#ppok"), async () => {
      await wfRpc("app_fulfillment_config", {
        p: {
          warehouse: $("#wfcfgsource").value,
          assignee: $("#wfcfgperson").value,
        },
      });
      closeSheet();
      toast("اتحفظ إعداد التجهيز");
    });
  } catch (e) {
    toast(e.message, true);
  }
}
function wfLinesEditor(
  host,
  lines,
  { gifts = false, plain = false, onChange = () => {} } = {},
) {
  const products = S.prods.filter(
    (p) => p.active !== false && (!plain || !isBundle(p.id)),
  );
  const draw = () => {
    host.innerHTML = `<div class="row"><select aria-label="اختيار ${gifts ? "هدية" : "صنف"}" data-product>${wfOpts(
      products.map((p) => ({
        ...p,
        name: p.code + " · " + p.name + " " + (p.size_label || ""),
      })),
      null,
    )}</select><input aria-label="الكمية" type="number" data-count min="1" step="1" value="1"><button class="chip" data-add>إضافة</button></div><div>${[
      ...lines,
    ]
      .map(([id, q]) => {
        const p = S.byId.get(id);
        return `<div class="row wf-picked"><span class="sp">${esc(p?.name || id)} ${esc(p?.size_label || "")} × ${num(q)}${gifts ? "" : " · " + money2(q * Number(p?.price || 0))}</span><button class="chip" data-remove="${esc(id)}" aria-label="حذف الصنف">حذف</button></div>`;
      })
      .join("")}</div>`;
    host.querySelector("[data-add]").onclick = () => {
      const id = host.querySelector("[data-product]").value,
        q = Number(host.querySelector("[data-count]").value);
      if (!id || !Number.isInteger(q) || q < 1 || q > 100000)
        return toast("اختر الصنف وكمية صحيحة", true);
      lines.set(id, (lines.get(id) || 0) + q);
      draw();
      onChange();
    };
    host.querySelectorAll("[data-remove]").forEach(
      (b) =>
        (b.onclick = () => {
          lines.delete(b.dataset.remove);
          draw();
          onChange();
        }),
    );
  };
  draw();
}
async function wfTransferForm(){if(S.view==='dispatch_plan'||S.view==='move'&&S.tab.k==='issue')return vIssue();return goPage('dispatch_plan')}
async function vOrders() {
  const host = $("#main");
  host.innerHTML = `<div class="row pghead"><h2 class="sp">طلبات الأونلاين</h2><button class="chip" id="wfrefresh">تحديث</button>${canAct("online_add") ? '<button class="btn" id="wfneworder">طلب واتساب / ماسنجر</button>' : ""}${canAct("dispatch_config") ? '<button class="chip" id="wfoconfig">إعداد التجهيز</button>' : ""}</div><div class="row wf-filters"><label>المصدر<select id="wfosource"><option value="">كل الأونلاين</option>${Object.entries(
    WF_CHANNEL,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join(
      "",
    )}</select></label><label>الحالة<select id="wfostatus"><option value="">الكل</option>${Object.entries(
    WF_ORDER,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join(
      "",
    )}</select></label><label>من<input type="date" id="wfofrom" value="${WF.from}"></label><label>إلى<input type="date" id="wfoto" value="${WF.to}"></label><input type="search" id="wfosearch" placeholder="رقم الطلب / العميل / التليفون" value="${esc(WF.query)}"></div><div id="wfototals"></div><div id="wfoorders" aria-live="polite">جاري التحميل...</div>`;
  $("#wfrefresh").onclick = vOrders;
  if ($("#wfneworder")) $("#wfneworder").onclick = () => wfOnlineForm();
  if ($("#wfoconfig")) $("#wfoconfig").onclick = wfConfigForm;
  $("#wfosource").value = WF.channel;
  $("#wfostatus").value = WF.orderStatus;
  const list = $("#wfoorders");
  try {
    const orders = await wfRpc("app_online_list");
    if (!list.isConnected) return;
    WF.orders = orders;
    const draw = () => {
      WF.channel = $("#wfosource").value;
      WF.orderStatus = $("#wfostatus").value;
      WF.query = $("#wfosearch").value.trim();
      WF.from = $("#wfofrom").value;
      WF.to = $("#wfoto").value;
      const shown = orders.filter((o) => {
        const d = ntDay(o.placed_at);
        return (
          (!WF.channel || o.channel === WF.channel) &&
          (!WF.orderStatus || o.status === WF.orderStatus) &&
          (!WF.from || d >= WF.from) &&
          (!WF.to || d <= WF.to) &&
          (!WF.query ||
            [o.order_no, o.name, o.phone, o.phone_alt]
              .join(" ")
              .includes(WF.query))
        );
      });
      $("#wfototals").innerHTML =
        `<div class="card">${num(shown.length)} طلب · قيمة الطلبات غير الملغاة ${money2(shown.filter((o) => o.status !== "cancelled").reduce((a, o) => a + Number(o.total), 0))}<p class="muted">حسب تاريخ التسجيل. المبيعات المحققة حسب تاريخ الخروج مع شركة الشحن في تقرير الأونلاين بالحسابات.</p></div>`;
      list.innerHTML =
        shown
          .map(
            (o) =>
              `<article class="card wf-card"><div class="row"><b class="sp">#${num(o.order_no)} · ${esc(WF_CHANNEL[o.channel] || o.channel)}</b><span class="tag">${esc(WF_ORDER[o.status] || o.status)}</span></div><p>${esc(o.name)} · <bdi dir="ltr">${esc(o.phone)}</bdi><br>${esc(o.governorate)} · ${money2(o.total)}</p><p>استلام الطلب: ${esc(o.recorder)} · التجهيز: ${esc(o.task?.assignee || "لم يتم الإسناد")}<br><small>${esc(wfAt(o.placed_at))}</small></p><div class="row"><button class="chip" data-order="${esc(o.id)}">تفاصيل الطلب</button>${wfTracking(o)}</div></article>`,
          )
          .join("") || '<div class="card">مفيش طلبات مطابقة.</div>';
      list
        .querySelectorAll("[data-order]")
        .forEach(
          (b) =>
            (b.onclick = () =>
              wfOpenOrder(orders.find((o) => o.id === b.dataset.order))),
        );
      exportMount($("#wfototals"), () => wfOrderSheets(shown));
    };
    ["#wfosource", "#wfostatus", "#wfofrom", "#wfoto"].forEach(
      (s) => ($(s).onchange = draw),
    );
    $("#wfosearch").oninput = draw;
    draw();
  } catch (e) {
    wfError(list, e);
  }
}
function wfOrderSheets(orders) {
  return [
    {
      name: "طلبات الأونلاين",
      rows: [
        [
          "رقم الطلب",
          "المصدر",
          "الحالة",
          "العميل",
          "تليفون",
          "تليفون إضافي",
          "المحافظة",
          "العنوان",
          "المنتجات",
          "الخصم",
          "الشحن",
          "الإجمالي",
          "مسجل الطلب",
          "المكلف بالتجهيز",
          "تاريخ التسجيل",
          "تاريخ الخروج",
          "شركة الشحن",
          "كود التتبع",
          "رابط التتبع",
        ],
        ...orders.map((o) => [
          o.order_no,
          WF_CHANNEL[o.channel],
          WF_ORDER[o.status],
          o.name,
          o.phone,
          o.phone_alt,
          o.governorate,
          o.address,
          Number(o.subtotal),
          Number(o.discount),
          Number(o.shipping),
          Number(o.total),
          o.recorder,
          o.task?.assignee,
          wfAt(o.placed_at),
          wfAt(o.dispatched_at),
          o.carrier,
          o.tracking_code,
          o.tracking_url,
        ]),
      ],
    },
    {
      name: "أصناف الطلبات",
      rows: [
        ["الطلب", "المصدر", "الصنف", "الكمية", "السعر", "القيمة", "هدية"],
        ...orders.flatMap((o) => [
          ...(o.items || []).map((i) => [
            o.order_no,
            WF_CHANNEL[o.channel],
            i.name + " " + (i.size_label || ""),
            i.qty,
            Number(i.unit_price),
            Number(i.line_total),
            "",
          ]),
          ...(o.gifts || []).map((g) => [
            o.order_no,
            WF_CHANNEL[o.channel],
            g.name,
            g.qty,
            0,
            0,
            "نعم",
          ]),
        ]),
      ],
    },
  ];
}
async function wfOpenOrder(o) {
  ppSheetOpen(
    "طلب أونلاين",
    `<h2>طلب #${num(o.order_no)} · ${esc(WF_CHANNEL[o.channel])}</h2><p>${esc(o.name)} · <bdi dir="ltr">${esc(o.phone)}</bdi>${o.phone_alt ? ' / <bdi dir="ltr">' + esc(o.phone_alt) + "</bdi>" : ""}<br>${esc(o.governorate)} · ${esc(o.address)}</p>${(o.items || []).map((i) => `<div class="row"><span class="sp">${wfLineName(i)} × ${num(i.qty)}</span><b>${money2(i.line_total)}</b></div>`).join("")}${(o.gifts || []).map((g) => `<p>🎁 ${esc(g.name)} × ${num(g.qty)}</p>`).join("")}<p>المنتجات ${money2(o.subtotal)} · الخصم ${money2(o.discount)} · الشحن ${money2(o.shipping)}${Number(o.cashback_used) ? " · استخدام كاش باك " + money2(o.cashback_used) : ""}<br><b>الإجمالي ${money2(o.total)}</b></p>${o.note ? "<p>" + esc(o.note) + "</p>" : ""}<p>${wfTracking(o)}</p><div class="wf-actions"><button class="btn ghost" id="wforeceipt">عرض / طباعة الطلب</button>${can("collect")?'<button class="chip" id="wfocollect">التحصيل الفعلي</button>':""}${o.task ? '<button class="btn ghost" id="wfotask">متابعة التجهيز والتتبع</button>' : ""}${canAct("online_manage") && (["new", "confirmed"].includes(o.status) || (o.status === "out_for_delivery" && !o.sale_id)) ? '<button class="btn ghost" id="wfoassign">اختيار / تغيير موظف التجهيز</button>' : ""}${canAct("online_manage") && o.status === "new" ? '<button class="btn" id="wfoconfirm">اعتماد الطلب للتجهيز</button>' : ""}${canAct("online_manage") && o.status === "out_for_delivery" && o.sale_id ? '<button class="btn" id="wfodeliver">تأكيد تسليم العميل</button>' : ""}${canAct("online_cancel") && ["new", "confirmed", "out_for_delivery"].includes(o.status) ? '<button class="btn danger" id="wfocancel">إلغاء الطلب</button>' : ""}</div><button class="btn ghost" data-x>إغلاق</button>`,
  );
  if($("#wfocollect"))$("#wfocollect").onclick=()=>collectionOrder(o.id);
  $("#wforeceipt").onclick = () => {
    closeSheet();
    openBill("order", o.id);
  };
  if ($("#wfotask")) $("#wfotask").onclick = () => wfOpenTask(o.task.id);
  const status = (button, rpc) => {
    if ($(button))
      ppBusy($(button), async () => {
        await wfRpc(rpc, { p_order: o.id });
        closeSheet();
        toast("اتحدثت حالة الطلب");
        vOrders();
      });
  };
  status("#wfoconfirm", "pos_order_confirm");
  status("#wfodeliver", "pos_order_deliver");
  if ($("#wfoassign"))
    $("#wfoassign").onclick = async () => {
      try {
        const ps = await wfRpc("app_fulfillment_people");
        ppSheetOpen(
          "موظف تجهيز الطلب",
          `<h2>الموظف المكلف</h2><select id="wfperson">${wfOpts(ps, o.task?.assigned_to)}</select>${ppButtons("إسناد وإشعار الموظف")}`,
        );
        ppBusy($("#ppok"), async () => {
          await wfRpc("app_order_assign", {
            p_order: o.id,
            p_user: $("#wfperson").value || null,
          });
          closeSheet();
          vOrders();
        });
      } catch (e) {
        toast(e.message, true);
      }
    };
  if ($("#wfocancel")) $("#wfocancel").onclick = () => wfOrderCancel(o);
}
function wfOrderCancel(o) {
  const out = (o.task?.items || []).some((i) => i.dispatched_qty > 0),
    req = uid();
  ppSheetOpen(
    "إلغاء طلب",
    `<h2>إلغاء الطلب #${num(o.order_no)}</h2><label>سبب الإلغاء<textarea id="wfreason" maxlength="500"></textarea></label>${out ? '<label class="row"><input type="checkbox" id="wfreturned">أؤكد أن كل البضاعة المنصرفة رجعت فعليًا إلى المخزن.</label><p>التأكيد يرجع البضاعة ويلغي صافي الفاتورة. يحتاج صلاحية الإلغاء في الطلبات والتقارير.</p>' : "<p>لم يخرج مخزون؛ الإلغاء لا يحرك أي رصيد.</p>"}${ppButtons("تأكيد إلغاء الطلب")}`,
  );
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_online_cancel", {
      p_order: o.id,
      p_reason: $("#wfreason").value,
      p_received_back: $("#wfreturned")?.checked || false,
      p_request: req,
    });
    closeSheet();
    toast("اتلغى الطلب");
    await wfRefreshStock();
    vOrders();
  });
}
async function wfOnlineForm(channel='whatsapp'){return workflowStartOnline(channel)}
async function vOnlineReport() {
  const h = $("#main"),
    d = cairoDay(0),
    from = WF.reportFrom || d.slice(0, 8) + "01",
    to = WF.reportTo || d;
  h.innerHTML = `<div class="row pghead"><h2 class="sp">حسابات الأونلاين</h2></div><div class="row wf-filters"><label>من<input type="date" id="wfrfrom" value="${from}"></label><label>إلى<input type="date" id="wfrto" value="${to}"></label><label>المصدر<select id="wfrchannel"><option value="">كل الأونلاين</option>${Object.entries(
    WF_CHANNEL,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join(
      "",
    )}</select></label><button class="btn" id="wfrgo">عرض التقرير</button></div><p class="muted">الطلبات حسب تاريخ تسجيلها. المبيعات المحققة حسب خروجها مع الشحن، والمرتجعات حسب تاريخها. تأكيد تسليم العميل لا يسجل مبيعات جديدة. مبالغ البيع تشمل الشحن ويظهر منفصلًا.</p><div id="wfrbody" aria-live="polite"></div>`;
  $("#wfrchannel").value = WF.reportChannel || "";
  const load = async () => {
    const body = $("#wfrbody");
    WF.reportFrom = $("#wfrfrom").value;
    WF.reportTo = $("#wfrto").value;
    WF.reportChannel = $("#wfrchannel").value;
    body.textContent = "جاري التحميل...";
    try {
      const r = await wfRpc("app_online_report", {
        p_from: WF.reportFrom,
        p_to: WF.reportTo,
        p_channel: WF.reportChannel || null,
      });
      if (!body.isConnected) return;
      WF.report = r;
      const t = r.totals;
      body.innerHTML = `<div class="wf-stats"><section class="card"><b>المبيعات المحققة ${money2(t.sales_total)}</b><p>${num(t.sales_count)} فاتورة</p></section><section class="card"><b>المرتجعات ${money2(t.returns_total)}</b><p>الصافي ${money2(t.net_sales)}</p></section><section class="card"><b>قيمة الطلبات ${money2(t.recorded_total)}</b><p>${num(t.orders_count)} طلب مسجل · تحت التجهيز ${money2(t.awaiting_total)}</p></section></div><div class="wf-table"><table><thead><tr><th>المصدر</th><th>الطلبات</th><th>قيمتها</th><th>المبيعات</th><th>مرتجعات</th><th>صافي البيع</th><th>الشحن</th></tr></thead><tbody>${r.channels.map((x) => `<tr><td>${esc(WF_CHANNEL[x.channel])}</td><td>${num(x.orders_count)}</td><td>${money2(x.recorded_total)}</td><td>${money2(x.sales_total)}</td><td>${money2(x.returns_total)}</td><td>${money2(x.net_sales)}</td><td>${money2(x.shipping_total)}</td></tr>`).join("")}</tbody></table></div><h3>تفاصيل المبيعات المحققة</h3>${r.sales.map((s) => `<article class="card row"><span class="sp">${esc(WF_CHANNEL[s.src])} · ${esc(s.customer_name || s.employee || "")}<br><small>${esc(wfAt(s.created_at))}</small></span><b>${money2(s.total)}</b><button class="chip" data-sale="${esc(s.id)}">الفاتورة</button></article>`).join("") || "<p>لا توجد مبيعات محققة في الفترة.</p>"}`;
      body
        .querySelectorAll("[data-sale]")
        .forEach((b) => (b.onclick = () => openBill("sale", b.dataset.sale)));
      exportMount(body, () => wfReportSheets(r));
    } catch (e) {
      wfError(body, e);
    }
  };
  $("#wfrgo").onclick = load;
  return load();
}
function wfReportSheets(r) {
  return [
    {
      name: "ملخص الأونلاين",
      rows: [
        ["من", r.from, "إلى", r.to],
        [
          "المصدر",
          "عدد الطلبات",
          "قيمة الطلبات",
          "بانتظار الصرف",
          "عدد المبيعات",
          "المبيعات المحققة",
          "المرتجعات",
          "الصافي",
          "الشحن",
          "الخصومات",
        ],
        ...r.channels.map((x) => [
          WF_CHANNEL[x.channel],
          Number(x.orders_count),
          Number(x.recorded_total),
          Number(x.awaiting_total),
          Number(x.sales_count),
          Number(x.sales_total),
          Number(x.returns_total),
          Number(x.net_sales),
          Number(x.shipping_total),
          Number(x.discount_total),
        ]),
      ],
    },
    {
      name: "المبيعات المحققة",
      rows: [
        [
          "الفاتورة",
          "المصدر",
          "الطلب",
          "العميل",
          "التاريخ",
          "قيمة البيع",
          "الخصم",
          "الشحن",
          "الحالة",
        ],
        ...r.sales.map((s) => [
          s.id,
          WF_CHANNEL[s.src],
          s.order_no,
          s.customer_name,
          wfAt(s.created_at),
          Number(s.total),
          Number(s.discount_amount),
          Number(s.shipping),
          WF_ORDER[s.order_status] || "",
        ]),
      ],
    },
    {
      name: "المرتجعات",
      rows: [
        ["المرتجع", "الفاتورة", "المصدر", "التاريخ", "القيمة"],
        ...r.returns.map((x) => [
          x.id,
          x.sale_id,
          WF_CHANNEL[x.src],
          wfAt(x.created_at),
          Number(x.total),
        ]),
      ],
    },
    ...wfOrderSheets(r.orders),
  ];
}
function wfPersonalTasks() {
  const host = $("#pproot");
  if (!host || $("#wfmytasks")) return;
  const b = document.createElement("button");
  b.id = "wfmytasks";
  b.className = "btn ghost";
  b.textContent = "مهام التجهيز والصرف الخاصة بي";
  b.onclick = () => goPage("tasks");
  host.prepend(b);
}
