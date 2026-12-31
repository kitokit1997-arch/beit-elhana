/* Online collections use explicit account events; order/sale status never implies cash. */
const COLLECT_STATUS = {
  unconfirmed: "التحصيل غير مؤكد",
  partial: "محصل جزئيًا",
  paid: "محصل بالكامل",
  carrier: "مبلغ لدى شركة الشحن",
  refund_due: "مبلغ مطلوب رده",
  refunded: "تم رد التحصيل",
};
const CL = {
  from: cairoDay(0).slice(0, 8) + "01",
  to: cairoDay(0),
  location: "",
  data: null,
  seq: 0,
};
const opsCenterName = (c) =>
  ({
    all: "كل النشاط",
    branch: "بيع الفرع",
    online: "الأونلاين",
    warehouse: "خدمة المخزن",
  })[c] || c;
const opsCurrent = (who, h) => S.me?.user_id === who && h?.isConnected;
function collectionTag(c) {
  return `<span class="tag ${c?.status === "paid" ? "in" : "out"}">${esc(COLLECT_STATUS[c?.status] || "التحصيل غير مؤكد")}</span>`;
}
async function vCollections() {
  const h = $("#main");
  h.innerHTML = `<div class="row pghead"><h2 class="sp">التحصيل والحسابات الفعلية</h2>${canDel("collect") ? '<button class="chip" id="colaccount">إضافة حساب / درج</button>' : ""}</div><p class="fin-note">اختيار نقدي أو إنستاباي عند تسجيل الطلب هو طريقة سداد متوقعة. التحصيل يُثبت هنا بعد الاستلام الفعلي. هذه حركة التحصيل المسجلة وليست رصيد البنك أو المحفظة الكامل.</p><div class="card finfilters"><label>من<input id="colfrom" type="date" value="${CL.from}"></label><label>إلى<input id="colto" type="date" value="${CL.to}"></label><label>المكان<select id="colloc">${wfOpts(myLocs(), CL.location, "كل الأماكن المسموح بها")}</select></label><button class="btn" id="colload">عرض</button></div><div id="colbody">جاري التحميل...</div>`;
  $("#colload").onclick = () => {
    CL.from = $("#colfrom").value;
    CL.to = $("#colto").value;
    CL.location = $("#colloc").value;
    collectionLoad();
  };
  if ($("#colaccount")) $("#colaccount").onclick = () => collectionAccount();
  return collectionLoad();
}
async function collectionLoad() {
  const h = $("#colbody"),
    who = S.me.user_id,
    seq = ++CL.seq;
  try {
    const d = await wfRpc("app_collections_period", {
      p_from: CL.from,
      p_to: CL.to,
      p_location: CL.location || null,
    });
    if (!opsCurrent(who, h) || seq !== CL.seq) return;
    CL.data = d;
    const t = d.totals;
    h.innerHTML = `<div class="finstats">${finTile("تحصيل مثبت خلال الفترة", finMoney(t.receipts), "قبل الرسوم")}${finTile("رد فلوس فعلي", finMoney(t.refunds))}${finTile("رسوم مستقطعة", finMoney(t.fees))}${finTile("صافي الداخل للحسابات", finMoney(t.actual_net))}${finTile("متبقي التأكيد / التحصيل", finMoney(t.remaining), "يشمل الطلبات السابقة")}${finTile("مبالغ لدى شركة الشحن", finMoney(t.carrier_held), "بتأكيد مستقل من الشركة")}</div><h3>طلبات تحتاج متابعة</h3><p class="muted">${num(t.outstanding_count)} طلبًا · تعرض القائمة أقدم 200 طلب. افتح أي طلب من الأونلاين لمتابعة تحصيله مباشرة.</p>${collectionOrdersTable(d.outstanding)}<details><summary>كل طلبات الفترة والحركات المرتبطة بها</summary>${collectionOrdersTable(d.orders)}</details><h3>قيود التحصيل والرد — الأصل والملغى</h3>${finTable(
      [
        "الوقت",
        "الطلب",
        "الحساب",
        "النوع",
        "الإجمالي",
        "الرسوم",
        "الداخل / الخارج",
        "المسجل",
        "الحالة",
        "",
      ],
      d.entries.map((e) => [
        esc(wfAt(e.event_at)),
        "#" + num(e.order_no),
        esc(e.account_name),
        e.direction === "receipt" ? "تحصيل" : "رد فلوس",
        finMoney(e.amount),
        finMoney(e.fee),
        finMoney(
          e.direction === "receipt"
            ? Number(e.amount) - Number(e.fee)
            : -Number(e.amount),
        ),
        esc(e.collector),
        e.canceled_at ? "ملغي" : "مثبت",
        !e.canceled_at && canDel("collect")
          ? `<button class="chip" data-colcancel="${e.id}">إلغاء القيد</button>`
          : "",
      ]),
    )}<details><summary>الحسابات ومسؤولو الأدراج</summary>${finTable(
      ["الحساب", "المكان", "الوسيلة", "المسؤول", "الحالة", ""],
      d.accounts.map((a) => [
        esc(a.name),
        esc(locName(a.location_id)),
        esc(PAY[a.method]),
        esc(a.holder || "المستلم المسجل بالقيد"),
        a.active ? "فعال" : "موقوف",
        canDel("collect")
          ? `<button class="chip" data-colacc="${a.id}">تعديل</button>`
          : "",
      ]),
    )}</details><details><summary>سجل التعديلات</summary>${finTable(
      ["الوقت", "العملية", "المسؤول", "السبب"],
      d.audit.map((a) => [
        esc(wfAt(a.at)),
        esc(a.action),
        esc(a.actor_name),
        esc(a.reason || ""),
      ]),
    )}</details>`;
    collectionWire(h);
    h.querySelectorAll("[data-colcancel]").forEach(
      (b) => (b.onclick = () => collectionCancel(b.dataset.colcancel)),
    );
    h.querySelectorAll("[data-colacc]").forEach(
      (b) =>
        (b.onclick = () =>
          collectionAccount(d.accounts.find((a) => a.id === b.dataset.colacc))),
    );
    exportMount(h, () => collectionSheets(d));
  } catch (e) {
    if (opsCurrent(who, h)) wfError(h, e);
  }
}
function collectionOrdersTable(rows) {
  return finTable(
    [
      "الطلب / العميل",
      "القناة",
      "المستحق بعد المرتجع",
      "صافي المحصل",
      "المتبقي",
      "مطلوب رده",
      "الحالة",
      "متابعة",
    ],
    rows.map((o) => {
      const c = o.collection;
      return [
        `#${num(o.order_no)} · ${esc(o.name)}`,
        esc(WF_CHANNEL[o.channel] || o.channel),
        finMoney(c.due),
        finMoney(c.net_received),
        finMoney(c.remaining),
        finMoney(c.refund_due),
        collectionTag(c),
        `<button class="chip" data-colorder="${o.id}">التحصيل والفاتورة</button>`,
      ];
    }),
  );
}
function collectionWire(h) {
  h.querySelectorAll("[data-colorder]").forEach(
    (b) => (b.onclick = () => collectionOrder(b.dataset.colorder)),
  );
}
async function collectionOrder(id) {
  ppSheetOpen(
    "تحصيل الطلب",
    `<h2>تحصيل الطلب</h2><div id="colorderbody">جاري التحميل...</div><button class="btn ghost" data-x>إغلاق</button>`,
  );
  const h = $("#colorderbody"),
    who = S.me.user_id;
  try {
    const d = await wfRpc("app_collection_order_get", { p_order: id });
    if (!opsCurrent(who, h)) return;
    const o = d.order,
      c = o.collection;
    h.innerHTML = `<h3>طلب #${num(o.order_no)} · ${esc(o.name)}</h3><p>${collectionTag(c)}</p><p>المستحق ${finMoney(c.due)} · صافي المحصل ${finMoney(c.net_received)}<br>المتبقي ${finMoney(c.remaining)} · مطلوب رده ${finMoney(c.refund_due)}<br>لدى شركة الشحن ${finMoney(c.carrier_held)}</p><div class="row"><button class="chip" id="colbill">عرض / طباعة الطلب والفاتورة</button>${canEdit("collect") ? '<button class="btn" id="colreceive">تسجيل تحصيل فعلي</button><button class="btn ghost" id="colrefund">تسجيل رد فلوس فعلي</button><button class="chip" id="colcarrier">تأكيد مبلغ لدى شركة الشحن</button>' : ""}</div>${finTable(
      ["التاريخ", "الحساب", "النوع", "المبلغ", "الرسوم", "المرجع", "الحالة"],
      d.entries.map((e) => [
        esc(wfAt(e.event_at)),
        esc(e.account_name),
        e.direction === "receipt" ? "تحصيل" : "رد",
        finMoney(e.amount),
        finMoney(e.fee),
        esc(e.reference || ""),
        e.canceled_at ? "ملغي" : "مثبت",
      ]),
    )}`;
    $("#colbill").onclick = () => {
      closeSheet();
      openBill("order", id);
    };
    if ($("#colreceive")) {
      $("#colreceive").onclick = () => collectionRecord(d, "receipt");
      $("#colrefund").onclick = () => collectionRecord(d, "refund");
      $("#colcarrier").onclick = () => collectionCarrier(o);
    }
  } catch (e) {
    if (opsCurrent(who, h)) wfError(h, e);
  }
}
function collectionRecord(d, direction) {
  const o = d.order,
    c = o.collection,
    req = uid(),
    refund = direction === "refund";
  ppSheetOpen(
    refund ? "رد مبلغ فعلي" : "تسجيل تحصيل فعلي",
    `<h2>${refund ? "رد مبلغ فعلي" : "استلام مبلغ فعلي"} · طلب #${num(o.order_no)}</h2><p>${esc(o.name)} · ${refund ? "صافي التحصيل المتاح للرد " + finMoney(c.net_received) : "المتبقي " + finMoney(c.remaining)}</p><label>الحساب / الدرج الفعلي<select id="craccount">${d.accounts
      .filter((a) => a.active)
      .map(
        (a) =>
          `<option value="${a.id}">${esc(a.name)} · ${esc(PAY[a.method])}${a.holder ? " · " + esc(a.holder) : ""}</option>`,
      )
      .join(
        "",
      )}</select></label><label>المبلغ الإجمالي<input id="cramount" type="number" min="0.01" step="0.01" value="${refund ? Number(c.refund_due) || "" : Number(c.remaining) || ""}"></label>${refund ? "" : `<label>رسوم شركة الشحن المستقطعة من نفس التحصيل<input id="crfee" type="number" min="0" step="0.01" value="0"></label><label class="row"><input type="checkbox" id="crcarrier" ${Number(c.carrier_held) > 0 ? "checked" : ""}>المبلغ تسوية واردة من شركة الشحن</label>`}<div class="pp-form"><label>تاريخ الاستلام الفعلي<input id="crday" type="date" value="${cairoDay(0)}" max="${cairoDay(0)}"></label><label>الوقت<input id="crtime" type="time" value="${cairoInput(new Date()).slice(11, 16)}"></label></div><label>مرجع التحويل / الإيصال<input id="crref" maxlength="200"></label><label>البيان / إثبات الاستلام<textarea id="crnote"></textarea></label><p class="muted">هذه خطوة مالية فعلية. الفاتورة والمخزون لا يتكرران. الرسوم تظهر مصروفًا على الأونلاين، وصافي المبلغ فقط يدخل الحساب المحدد.</p>${ppButtons(refund ? "تأكيد رد الفلوس" : "تأكيد الاستلام الفعلي")}`,
  );
  ppBusy($("#ppok"), async () => {
    if (!$("#cramount").value) throw new Error("أدخل المبلغ");
    await wfRpc("app_collection_record", {
      p: {
        order_id: o.id,
        account_id: $("#craccount").value,
        direction,
        amount: Number($("#cramount").value),
        fee: Number($("#crfee")?.value || 0),
        from_carrier: !!$("#crcarrier")?.checked,
        event_at: ppInstant($("#crday").value, $("#crtime").value),
        reference: $("#crref").value,
        note: $("#crnote").value,
      },
      p_request: req,
    });
    closeSheet();
    toast("اتسجلت الحركة المالية");
    if (S.view === "collect") await collectionLoad();
    collectionOrder(o.id);
  });
}
function collectionCarrier(o) {
  const req = uid();
  ppSheetOpen(
    "مبلغ لدى شركة الشحن",
    `<h2>تأكيد تحصيل لدى شركة الشحن</h2><p>طلب #${num(o.order_no)} · هذا تأكيد لما استلمته الشركة من العميل، ولا يدخل أي مبلغ إلى درجك أو حسابك. أدخل إجمالي المبلغ المؤكد لهذا الطلب، وليس الزيادة فقط.</p><label>إجمالي المبلغ المؤكد<input id="ccamount" type="number" min="0" step="0.01" value="${Number(o.collection.carrier_confirmed) || ""}"></label><label>تاريخ تأكيد الشركة<input id="ccday" type="date" value="${cairoDay(0)}" max="${cairoDay(0)}"></label><label>الوقت<input id="cctime" type="time" value="${cairoInput(new Date()).slice(11, 16)}"></label><label>المرجع<input id="ccref"></label><label>البيان<textarea id="ccnote"></textarea></label>${ppButtons("حفظ تأكيد الشركة")}`,
  );
  ppBusy($("#ppok"), async () => {
    if ($("#ccamount").value === "") throw new Error("أدخل المبلغ");
    await wfRpc("app_collection_carrier", {
      p_order: o.id,
      p_amount: Number($("#ccamount").value),
      p_at: ppInstant($("#ccday").value, $("#cctime").value),
      p_reference: $("#ccref").value,
      p_note: $("#ccnote").value,
      p_request: req,
    });
    closeSheet();
    if (S.view === "collect") await collectionLoad();
    collectionOrder(o.id);
  });
}
function collectionCancel(id) {
  ppSheetOpen(
    "إلغاء قيد مالي",
    `<h2>إلغاء القيد مع الاحتفاظ بأصله</h2><p>الإلغاء يصحح التسجيل في النظام؛ لا ينفذ تحويلًا أو رد فلوس خارج النظام.</p><label>السبب<textarea id="colcancelreason"></textarea></label>${ppButtons("تأكيد إلغاء القيد")}`,
  );
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_collection_cancel", {
      p_id: id,
      p_reason: $("#colcancelreason").value,
    });
    closeSheet();
    collectionLoad();
  });
}
async function collectionAccount(a = {}) {
  ppSheetOpen(
    "إدارة حساب تحصيل",
    `<h2>${a.id ? "تعديل الحساب" : "إضافة حساب / درج"}</h2><label>الاسم<input id="caname" value="${esc(a.name || "")}"></label><div class="pp-form"><label>المكان<select id="caloc">${wfOpts(myLocs(), a.location_id || S.loc)}</select></label><label>الوسيلة<select id="camethod">${Object.entries(
      PAY,
    )
      .map(([k, t]) => `<option value="${k}">${t}</option>`)
      .join(
        "",
      )}</select></label></div><label>مسؤول الدرج / الحساب<select id="caholder"><option value="">المستلم المسجل بالقيد</option></select></label><label class="row"><input type="checkbox" id="caactive" ${a.active !== false ? "checked" : ""}>الحساب فعال</label><label>سبب التسجيل / التعديل<textarea id="careason"></textarea></label>${ppButtons("حفظ الحساب")}`,
  );
  $("#camethod").value = a.method || "cash";
  const h = $("#caholder");
  try {
    const rows = await wfRpc("app_collection_people", {});
    if (h.isConnected) {
      h.insertAdjacentHTML(
        "beforeend",
        rows
          .map((p) => `<option value="${p.id}">${esc(p.name)}</option>`)
          .join(""),
      );
      h.value = a.holder_id || "";
    }
  } catch (e) {
    if (h.isConnected) toast(e.message, true);
  }
  if (!h.isConnected) return;
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_collection_account_save", {
      p: {
        id: a.id,
        name: $("#caname").value,
        location_id: $("#caloc").value,
        method: $("#camethod").value,
        holder_id: $("#caholder").value,
        active: $("#caactive").checked,
      },
      p_reason: $("#careason").value,
    });
    closeSheet();
    if (S.view === "collect") collectionLoad();
  });
}
function collectionSheets(d) {
  return [
    {
      name: "قيود التحصيل",
      rows: [
        [
          "الطلب",
          "الوقت",
          "النوع",
          "المبلغ",
          "الرسوم",
          "صافي الحركة",
          "الحساب",
          "الوسيلة",
          "المستلم",
          "المسجل",
          "المرجع",
          "ملغي",
        ],
        ...d.entries.map((e) => [
          e.order_no,
          e.event_at,
          e.direction,
          Number(e.amount),
          Number(e.fee),
          e.direction === "receipt"
            ? Number(e.amount) - Number(e.fee)
            : -Number(e.amount),
          e.account_name,
          e.method,
          e.holder,
          e.collector,
          e.reference,
          !!e.canceled_at,
        ]),
      ],
    },
    {
      name: "طلبات الفترة",
      rows: [
        [
          "الطلب",
          "العميل",
          "القناة",
          "المستحق",
          "صافي المحصل",
          "المتبقي",
          "مطلوب رده",
          "لدى الشحن",
          "الحالة",
        ],
        ...d.orders.map((o) => [
          o.order_no,
          o.name,
          o.channel,
          Number(o.collection.due),
          Number(o.collection.net_received),
          Number(o.collection.remaining),
          Number(o.collection.refund_due),
          Number(o.collection.carrier_confirmed),
          COLLECT_STATUS[o.collection.status],
        ]),
      ],
    },
    {
      name: "إجماليات التحصيل",
      rows: [["البند", "القيمة"], ...Object.entries(d.totals)],
    },
  ];
}
