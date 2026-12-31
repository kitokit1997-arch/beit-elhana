/* Branch operating accounts: accruals, actual charges, transport and offers. */
const BRN = {
  from: cairoDay(0).slice(0, 8) + "01",
  to: cairoDay(0),
  location: "",
  data: null,
};
const BCAT = {
  rent: "إيجار",
  commission: "عمولة تعاقدية",
  event_commission: "عمولة إيفنت إضافية",
  transport: "نقل للفروع",
  wages: "أجور ومتابعة",
  utilities: "مرافق",
  samples: "تذوق وعينات",
  breakage: "غرامة / تعويض كسر",
  shipping: "شحن للعملاء",
  other: "مصروف آخر",
  sales_discount: "تسوية خصم مبيعات",
};
const BBASIS = {
  contract: "مستحق تعاقدي",
  recorded_expense: "مصروف مسجل",
  additional: "إضافة فعلية",
  settlement: "تسوية بدل المستحق",
};
async function vBranches() {
  const h = $("#main");
  h.innerHTML = `<div class="row pghead"><h2 class="sp">حسابات الفروع والأوبن داي</h2>${canEdit("branch_fin") ? '<button class="chip" id="branchcontract">اتفاق فرع</button><button class="chip" id="branchcharge">مصروف / تسوية</button><button class="chip" id="branchtrip">توزيع رحلة نقل</button><button class="chip" id="branchallocation">توزيع مصروف مشترك</button><button class="chip" id="branchcampaign">عرض لفرع</button>' : ""}</div><div class="card finfilters"><label>من<input id="branchfrom" type="date" value="${BRN.from}"></label><label>إلى<input id="branchto" type="date" value="${BRN.to}"></label><label>المكان<select id="branchlocation">${wfOpts(myLocs(), BRN.location, "كل الفروع")}</select></label><button class="btn" id="branchload">عرض الحسابات</button></div><div id="branchbody">جاري التحميل...</div>`;
  for (const [k, id] of [
    ["from", "branchfrom"],
    ["to", "branchto"],
    ["location", "branchlocation"],
  ])
    $("#" + id).onchange = (e) => (BRN[k] = e.target.value);
  $("#branchload").onclick = branchLoad;
  if ($("#branchcontract"))
    $("#branchcontract").onclick = () => branchContract();
  if ($("#branchcharge")) $("#branchcharge").onclick = () => branchCharge();
  if ($("#branchallocation")) $("#branchallocation").onclick = branchAllocation;
  if ($("#branchtrip")) $("#branchtrip").onclick = branchTrip;
  if ($("#branchcampaign"))
    $("#branchcampaign").onclick = () => branchCampaign();
  return branchLoad();
}
async function branchLoad() {
  const h = $("#branchbody");
  if (!h) return;
  h.textContent = "جاري تجميع حسابات الفروع...";
  try {
    const d = await wfRpc("app_branch_accounts", {
      p_from: BRN.from,
      p_to: BRN.to,
      p_location: BRN.location || null,
    });
    if (!h.isConnected) return;
    BRN.data = d;
    h.innerHTML = `<p class="fin-note">النتيجة التشغيلية قبل الضرائب والمصروفات غير المسجلة. المستحقات التعاقدية تُوزّع على أيام الفترة؛ التسوية تستبدل المستحق لنفس البند والفترة. المبيعات لا تعني تحصيلًا نقديًا. التكلفة الناقصة تمنع عرض ربح نهائي، والتكلفة التقديرية موضحة. ربح الفرع هنا من بيعه المحلي؛ الأونلاين وخدمة المخزن يظهران مستقلين حتى لو خرجت بضاعتهما من نفس المكان.</p><div class="finstats">${d.locations
      .map((l) => {
        const t = l.profit.totals;
        return `<section class="card"><h3>${esc(l.name)}</h3><p>صافي المبيعات ${finMoney(t.net_sales)}<br>تسويات الخصم ${finMoney(t.discount_adjustments)}<br>تكلفة المباع المعلومة ${finMoney(t.cogs)}<br>هدايا ${finMoney(t.gift_cost)} · هالك مخزون ${finMoney(t.inventory_loss)}<br>مصاريف ومستحقات ${finMoney(t.expenses)}</p><b>${t.complete ? "مجمل الربح " + finMoney(t.gross_profit) + "<br>نتيجة تشغيلية " + finMoney(t.operating_profit) : "الأرباح غير مكتملة: " + num(t.unknown_rows) + " بند تكلفة ناقص"}</b>${Number(t.estimated_rows) > 0 ? '<p class="error">يشمل تكاليف تقديرية / تاريخية معتمدة</p>' : ""}<p>الرصيد الحالي ${num(l.stock.qty)} قطعة · قيمة الجزء المعلوم ${finMoney(l.stock.value)}<br>كمية غير مقيمة ${num(Number(l.stock.qty) - Number(l.stock.known_qty))}</p><button class="chip" data-brdetail="${esc(l.id)}">تفاصيل الربح والتكاليف</button><button class="chip" data-brstock="${esc(l.id)}">منتجات الفرع وقيمتها</button></section>`;
      })
      .join("")}</div><h3>مصروفات ومستحقات الفترة</h3>${finTable(
      ["اليوم", "المكان", "النشاط", "البند", "القيمة", "البيان", "الأساس"],
      d.cost_rows.map((x) => [
        esc(x.expense_date),
        esc(locName(x.location_id)),
        esc(opsCenterName(x.cost_center || "branch")),
        esc(BCAT[x.category] || x.category),
        finMoney(x.amount),
        esc(x.details),
        esc(BBASIS[x.basis] || x.basis),
      ]),
    )}<details><summary>الاتفاقات وتواريخ سريانها</summary>${finTable(
      [
        "الفرع",
        "من",
        "إلى",
        "الإيجار",
        "الفترة",
        "العمولة",
        "أساس العمولة",
        "تعديل",
      ],
      d.contracts.map((c) => [
        esc(locName(c.location_id)),
        esc(c.starts),
        esc(c.ends || "مستمر"),
        finMoney(c.rent),
        esc({ month: "شهر", day: "يوم", period: "فترة كاملة" }[c.rent_period]),
        num(c.commission_pct) + "%",
        esc(
          {
            net_merch: "صافي المنتجات بعد الخصم والمرتجع",
            gross_merch: "المنتجات قبل الخصم",
            net_total: "صافي الفواتير شامل الشحن",
          }[c.commission_basis],
        ),
        canEdit("branch_fin")
          ? `<button class="chip" data-bredit="${c.id}">تعديل بسجل</button>`
          : "—",
      ]),
    )}</details><details><summary>القيود اليدوية والتسويات — تشمل الملغى</summary>${finTable(
      [
        "الفرع",
        "البند",
        "الفترة",
        "المبلغ",
        "النوع",
        "الحالة",
        "البيان",
        "إلغاء",
      ],
      d.charges.map((c) => [
        esc(locName(c.location_id)),
        esc(BCAT[c.category]),
        esc(c.period_from + " / " + c.period_to),
        finMoney(c.amount),
        c.mode === "settlement" ? "بدل المستحق" : "إضافي",
        c.status === "posted" ? "مسجل" : "ملغي",
        esc(c.note),
        c.status === "posted" && canDel("branch_fin")
          ? `<button class="chip" data-brcancel="${c.id}">إلغاء القيد</button>`
          : "—",
      ]),
    )}</details><h3>العروض والإيفنتات</h3>${finTable(
      ["العرض", "الفرع", "بداية", "نهاية", "نوعه", "الحالة", "متابعة"],
      d.campaigns.map((c) => [
        esc(c.name),
        esc(locName(c.location_id)),
        esc(wfAt(c.starts_at)),
        esc(wfAt(c.ends_at)),
        c.discount_kind === "gift"
          ? "هدية"
          : c.discount_kind === "percent"
            ? num(c.discount_value) + "%"
            : finMoney(c.discount_value),
        c.active ? "مفعل" : "موقوف",
        `<button class="chip" data-broff="${c.id}">النتائج</button>${canEdit("branch_fin") ? `<button class="chip" data-broedit="${c.id}">تعديل</button>` : ""}`,
      ]),
    )}<details><summary>سجل التعديلات والاعتمادات</summary>${finTable(
      ["الوقت", "العملية", "المسؤول", "السبب"],
      d.audit.map((x) => [
        esc(wfAt(x.created_at)),
        esc(x.action),
        esc(x.actor_name),
        esc(x.reason || ""),
      ]),
    )}</details>`;
    h.querySelectorAll("[data-brstock]").forEach(
      (b) =>
        (b.onclick = () => {
          VAL.location = b.dataset.brstock;
          VAL.mode = valuationCanCost() ? "both" : "sale";
          goPage("valuation");
        }),
    );
    h.querySelectorAll("[data-brdetail]").forEach(
      (b) =>
        (b.onclick = () =>
          branchProfitDetail(
            d.locations.find((l) => l.id === b.dataset.brdetail),
          )),
    );
    h.querySelectorAll("[data-bredit]").forEach(
      (b) =>
        (b.onclick = () =>
          branchContract(d.contracts.find((c) => c.id === b.dataset.bredit))),
    );
    h.querySelectorAll("[data-brcancel]").forEach(
      (b) => (b.onclick = () => branchCancel(b.dataset.brcancel)),
    );
    h.querySelectorAll("[data-broedit]").forEach(
      (b) =>
        (b.onclick = () =>
          branchCampaign(d.campaigns.find((c) => c.id === b.dataset.broedit))),
    );
    h.querySelectorAll("[data-broff]").forEach(
      (b) => (b.onclick = () => branchOfferResults(b.dataset.broff)),
    );
    if (d.online && d.warehouse) {
      const panel = document.createElement("section");
      panel.className = "workspace-grid";
      panel.innerHTML = [
        ["الأونلاين من المخازن المختارة", d.online],
        ["خدمة المخزن في الأماكن المختارة", d.warehouse],
      ]
        .map(
          ([name, p]) =>
            `<section class="card"><h3>${name}</h3><p>صافي المبيعات ${finMoney(p.totals.net_sales)} · المصروفات ${finMoney(p.totals.expenses)}</p><b>${p.totals.complete ? "النتيجة التشغيلية " + finMoney(p.totals.operating_profit) : "نتيجة غير مكتملة لوجود تكاليف ناقصة"}</b></section>`,
        )
        .join("");
      h.prepend(panel);
    }
    exportMount(h, () => [
      ...branchSheets(d),
      ...(d.online ? profitSheets(d.online, "تكاليف الأونلاين") : []),
      ...(d.warehouse ? profitSheets(d.warehouse, "خدمة المخزن") : []),
    ]);
  } catch (e) {
    wfError(h, e);
  }
}
function branchSheets(d) {
  return [
    {
      name: "نتائج الفروع",
      rows: [
        ["من", d.from, "إلى", d.to],
        [
          "الفرع",
          "صافي المبيعات",
          "تسويات خصم",
          "تكلفة مباع معلومة",
          "هدايا",
          "هالك",
          "المصروفات والمستحقات",
          "مجمل الربح",
          "النتيجة التشغيلية",
          "بنود تكلفة ناقصة",
          "بنود تقديرية",
          "قيمة مخزون معلومة",
          "رصيد غير مقيم",
        ],
        ...d.locations.map((l) => {
          const t = l.profit.totals;
          return [
            l.name,
            Number(t.net_sales),
            Number(t.discount_adjustments),
            Number(t.cogs),
            Number(t.gift_cost),
            Number(t.inventory_loss),
            Number(t.expenses),
            t.complete ? Number(t.gross_profit) : "غير مكتمل",
            t.complete ? Number(t.operating_profit) : "غير مكتمل",
            Number(t.unknown_rows),
            Number(t.estimated_rows),
            Number(l.stock.value),
            Number(l.stock.qty) - Number(l.stock.known_qty),
          ];
        }),
      ],
    },
    {
      name: "تفاصيل تكاليف الفروع",
      rows: [
        ["اليوم", "الفرع", "البند", "القيمة", "البيان", "أساس التسجيل"],
        ...d.cost_rows.map((x) => [
          x.expense_date,
          locName(x.location_id),
          BCAT[x.category],
          Number(x.amount),
          x.details,
          BBASIS[x.basis],
        ]),
      ],
    },
    {
      name: "قيود وتسويات الفروع",
      rows: [
        [
          "الرقم",
          "الفرع",
          "البند",
          "المبلغ",
          "من",
          "إلى",
          "النوع",
          "الحالة",
          "البيان",
          "المسؤول",
          "وقت التسجيل",
        ],
        ...d.charges.map((x) => [
          x.id,
          locName(x.location_id),
          BCAT[x.category],
          Number(x.amount),
          x.period_from,
          x.period_to,
          x.mode,
          x.status,
          x.note,
          x.actor,
          wfAt(x.created_at),
        ]),
      ],
    },
  ];
}
function branchContract(c = {}) {
  const d = {
    location_id: BRN.location || S.loc,
    starts: BRN.from,
    ends: "",
    mode: "fixed",
    rent: 0,
    rent_period: "month",
    commission_pct: 0,
    commission_basis: "net_merch",
    ...c,
  };
  ppSheetOpen(
    "اتفاق الفرع",
    `<h2>${c.id ? "تعديل اتفاق محفوظ" : "اتفاق جديد أو إصدار بتاريخ سريان جديد"}</h2><p>الاتفاق الجديد يقفل الاتفاق المفتوح الأقدم قبل تاريخ بدايته. تغيير اتفاق قديم يتطلب سببًا محفوظًا ويؤثر على تقرير فترته بشكل صريح. لا تُضاعف الإيجار أو العمولة بإدخال سدادها كمصروف إضافي؛ استخدم تسوية أو اربط المصروف الموجود.</p><div class="pp-form"><label>الفرع<select id="bcloc">${wfOpts(myLocs(), d.location_id)}</select></label><label>البداية<input id="bcstart" type="date" value="${d.starts}"></label><label>النهاية (اختياري)<input id="bcend" type="date" value="${d.ends || ""}"></label><label>الطريقة<select id="bcmode"><option value="fixed">إيجار ثابت</option><option value="commission">عمولة مبيعات</option><option value="both">إيجار وعمولة معًا</option></select></label><label>الإيجار<input id="bcrent" type="number" min="0" step="0.01" value="${d.rent}"></label><label>الإيجار مقابل<select id="bcperiod"><option value="month">شهر — موزع على أيام الشهر الفعلية</option><option value="day">كل يوم</option><option value="period">الفترة الكاملة — يلزم تاريخ نهاية</option></select></label><label>نسبة العمولة %<input id="bcpct" type="number" min="0" max="100" step="0.01" value="${d.commission_pct}"></label><label>أساس العمولة<select id="bcbasis"><option value="net_merch">صافي المنتجات بعد الخصم والمرتجعات، بدون الشحن</option><option value="gross_merch">المنتجات قبل الخصم والمرتجعات</option><option value="net_total">صافي الفواتير شامل الشحن</option></select></label></div><label>ملاحظات<textarea id="bcnote">${esc(d.note || "")}</textarea></label><label>سبب التسجيل / التعديل<textarea id="bcreason"></textarea></label>${ppButtons("اعتماد الاتفاق")}`,
  );
  $("#bcmode").value = d.mode;
  $("#bcperiod").value = d.rent_period;
  $("#bcbasis").value = d.commission_basis;
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_branch_contract", {
      p: {
        id: c.id,
        location_id: $("#bcloc").value,
        starts: $("#bcstart").value,
        ends: $("#bcend").value,
        mode: $("#bcmode").value,
        rent: Number($("#bcrent").value),
        rent_period: $("#bcperiod").value,
        commission_pct: Number($("#bcpct").value),
        commission_basis: $("#bcbasis").value,
        note: $("#bcnote").value,
      },
      p_reason: $("#bcreason").value,
    });
    closeSheet();
    toast("اتحفظ الاتفاق وسجل التغيير");
    vBranches();
  });
}
async function branchCharge(p = {}) {
  if (!BRN.data || p.task_id)
    try {
      BRN.data = await wfRpc("app_branch_accounts", {
        p_from: BRN.from,
        p_to: BRN.to,
        p_location: null,
      });
    } catch (e) {
      return toast(e.message, true);
    }
  const req = uid(),
    loc = p.location_id || BRN.location || S.loc;
  ppSheetOpen(
    "مصروف أو تسوية فرع",
    `<h2>مصروف / تسوية / خصم للفرع</h2><div class="pp-form"><label>الفرع<select id="bhloc">${wfOpts(myLocs(), loc)}</select></label><label>جهة التحميل<select id="bhcenter"><option value="branch">بيع الفرع</option><option value="online">الأونلاين</option><option value="warehouse">خدمة المخزن</option></select></label><label>قناة الأونلاين إن كانت محددة<select id="bhsource"><option value="">أونلاين عام</option><option value="site">الموقع</option><option value="whatsapp">واتساب</option><option value="facebook">ماسنجر</option></select></label><label>البند<select id="bhcat">${Object.entries(
      BCAT,
    )
      .map(
        ([k, v]) =>
          `<option value="${k}" ${k === (p.category || "other") ? "selected" : ""}>${v}</option>`,
      )
      .join(
        "",
      )}</select></label><label>المبلغ<input id="bhamount" type="number" step="0.01"></label><label>الطريقة<select id="bhmode"><option value="additional">إضافة فعلية مستقلة</option><option value="settlement">بدل الإيجار أو العمولة التعاقدية للفترة</option></select></label><label>من<input id="bhfrom" type="date" value="${BRN.to}"></label><label>إلى<input id="bhto" type="date" value="${BRN.to}"></label><label>ربط بمصروف موجود (لمنع التكرار)<select id="bhexpense"><option value="">مصروف جديد / غير مسجل سابقًا</option>${BRN.data.expenses.map((e) => `<option value="${e.id}">${esc(locName(e.location_id))} · ${esc(e.details || "مصروف")} · ${money2(e.amount)}</option>`).join("")}</select></label><label>تكليف الصرف إن وجد<select id="bhtask"><option value="">بدون تكليف</option>${BRN.data.tasks.map((t) => `<option value="${t.id}" ${p.task_id === t.id ? "selected" : ""}>#${num(t.task_no)} · ${esc(locName(t.to_location))}</option>`).join("")}</select></label><label>عرض / إيفنت مرتبط<select id="bhcampaign"><option value="">بدون عرض</option>${BRN.data.campaigns.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label></div><label>البيان / السبب<textarea id="bhnote"></textarea></label><p class="muted">الخصم المسجل على فاتورة لا يعاد إدخاله هنا. تسوية خصم المبيعات للتسويات الخارجية غير المسجلة فقط. الهدايا وهالك المخزون يُحسبان من حركتهما تلقائيًا؛ لا تدخل تكلفتهما مرة ثانية. توزيع المبلغ على الفترة لا يعني أنه دُفع نقدًا.</p>${ppButtons("تسجيل القيد")}`,
  );
  $("#bhcenter").value = p.cost_center || "branch";
  $("#bhsource").disabled = $("#bhcenter").value !== "online";
  $("#bhcenter").onchange = () =>
    ($("#bhsource").disabled = $("#bhcenter").value !== "online");
  $("#bhexpense").onchange = (e) => {
    const x = BRN.data.expenses.find((x) => x.id === e.target.value);
    if (x) {
      $("#bhloc").value = x.location_id;
      $("#bhcenter").value = x.cost_center || "branch";
      $("#bhamount").value = x.amount;
      $("#bhnote").value = x.details || "";
      $("#bhfrom").value = $("#bhto").value = x.expense_date;
    }
  };
  $("#bhfrom").onchange = (e) => {
    if ($("#bhto").value < e.target.value) $("#bhto").value = e.target.value;
  };
  ppBusy($("#ppok"), async () => {
    if ($("#bhamount").value === "") throw new Error("أدخل المبلغ");
    await wfRpc("app_branch_charge", {
      p: {
        location_id: $("#bhloc").value,
        category: $("#bhcat").value,
        cost_center: $("#bhcenter").value,
        source_channel:
          $("#bhcenter").value === "online"
            ? $("#bhsource").value || null
            : null,
        amount: Number($("#bhamount").value),
        period_from: $("#bhfrom").value,
        period_to: $("#bhto").value,
        mode: $("#bhmode").value,
        expense_id: $("#bhexpense").value,
        task_id: $("#bhtask").value,
        campaign_id: $("#bhcampaign").value,
        note: $("#bhnote").value,
      },
      p_request: req,
    });
    closeSheet();
    toast("اتسجل قيد الفرع");
    vBranches();
  });
}
function branchCancel(id) {
  const charge = BRN.data.charges.find((c) => c.id === id),
    allocation = BRN.data.allocations?.find((a) => a.id === charge?.trip_id);
  ppSheetOpen(
    "إلغاء قيد مع حفظ أصله",
    `<h2>إلغاء القيد</h2><p>${allocation ? "هذا نصيب من توزيع مشترك؛ سيتم إلغاء التوزيع بكل أنصبته ويعود المصروف الأصلي إن وجد. " : ""}لو القيد تسوية، يرجع المستحق التعاقدي للظهور. لو مرتبط بمصروف أصلي، يظل المصروف الأصلي محفوظًا ويعود لحسابه المعتاد.</p><label>السبب<textarea id="cancelchargereason"></textarea></label>${ppButtons("تأكيد إلغاء القيد")}`,
  );
  ppBusy($("#ppok"), async () => {
    await wfRpc(
      allocation ? "app_branch_allocation_cancel" : "app_branch_charge_cancel",
      {
        p_id: allocation ? allocation.id : id,
        p_reason: $("#cancelchargereason").value,
      },
    );
    closeSheet();
    vBranches();
  });
}
function branchTrip() {
  const req = uid();
  ppSheetOpen(
    "توزيع تكلفة رحلة نقل",
    `<h2>رحلة واحدة لعدة فروع</h2><label>تاريخ الرحلة<input id="tripday" type="date" value="${BRN.to}"></label><label>إجمالي تكلفة الرحلة<input id="triptotal" type="number" min="0" step="0.01"></label><div id="tripparts">${myLocs()
      .map(
        (l) =>
          `<label>${esc(l.name)}<input type="number" min="0" step="0.01" data-trip="${esc(l.id)}" placeholder="نصيب الفرع"></label>`,
      )
      .join(
        "",
      )}</div><p id="tripsum"></p><label>البيان<textarea id="tripnote"></textarea></label><p>اكتب توزيعًا فعليًا متفقًا عليه؛ يجب أن يساوي إجمالي الرحلة. لا تسجل الرحلة نفسها كقيود إضافية أخرى.</p>${ppButtons("حفظ توزيع الرحلة")}`,
  );
  const sum = () =>
    ($("#tripsum").textContent =
      "مجموع التوزيع: " +
      money2(
        [...$("#tripparts").querySelectorAll("input")].reduce(
          (n, e) => n + Number(e.value || 0),
          0,
        ),
      ));
  $("#tripparts").oninput = sum;
  sum();
  ppBusy($("#ppok"), async () => {
    if ($("#triptotal").value === "") throw new Error("أدخل تكلفة الرحلة");
    const parts = [...$("#tripparts").querySelectorAll("input")]
      .filter((e) => e.value !== "" && Number(e.value) > 0)
      .map((e) => ({ location_id: e.dataset.trip, amount: Number(e.value) }));
    await wfRpc("app_branch_trip", {
      p_date: $("#tripday").value,
      p_total: Number($("#triptotal").value),
      p_parts: parts,
      p_note: $("#tripnote").value,
      p_request: req,
    });
    closeSheet();
    toast("اتسجلت الرحلة مرة واحدة بتوزيعها");
    vBranches();
  });
}
function branchProductPicker(host, selected, { single = false } = {}) {
  const st = { q: "", cat: "" };
  host.classList.add("branch-product-picker");
  host.innerHTML =
    '<div class="branch-picked"></div><div class="branch-pool"></div>';
  const names = () =>
    (host.querySelector(".branch-picked").innerHTML =
      [...selected]
        .map(
          (id) =>
            `<button class="chip" data-bpd="${id}">${esc(S.byId.get(id)?.name || id)} ×</button>`,
        )
        .join("") ||
      '<p class="muted">لم يتم تحديد أصناف؛ عروض الخصم تطبق على كل الأصناف عند تركها فارغة.</p>');
  const draw = () => {
    names();
    host.querySelectorAll("[data-bpd]").forEach(
      (b) =>
        (b.onclick = () => {
          selected.delete(b.dataset.bpd);
          draw();
        }),
    );
  };
  prodList(host.querySelector(".branch-pool"), {
    st,
    pool: () => S.prods,
    showQty: false,
    stickyTop: false,
    onPick: (p) => {
      if (single) selected.clear();
      selected.add(p.id);
      draw();
    },
  });
  draw();
}
function branchCampaign(c = {}) {
  const selected = new Set(c.product_ids || []),
    gift = new Set(c.gift_product_id ? [c.gift_product_id] : []);
  ppSheetOpen(
    "عرض أو إيفنت للفرع",
    `<h2>${c.id ? "تعديل العرض" : "عرض جديد لفرع أو أوبن داي"}</h2><div class="pp-form"><label>الاسم<input id="offname" value="${esc(c.name || "")}"></label><label>الفرع<select id="offloc">${wfOpts(myLocs(), c.location_id || BRN.location || S.loc)}</select></label><label>بداية العرض<input id="offstart" type="datetime-local" value="${c.starts_at ? cairoInput(c.starts_at) : BRN.from + "T00:00"}"></label><label>نهاية العرض<input id="offend" type="datetime-local" value="${c.ends_at ? cairoInput(c.ends_at) : BRN.to + "T23:59"}"></label><label>نوع العرض<select id="offkind"><option value="percent">خصم نسبة على الأصناف المحددة</option><option value="amount">خصم قيمة على الأصناف المحددة</option><option value="gift">هدية عند استيفاء الكمية</option></select></label><label>قيمة الخصم / النسبة<input id="offvalue" type="number" min="0" step="0.01" value="${c.discount_value || 0}"></label><label>أقل عدد قطع من الأصناف المشمولة<input id="offmin" type="number" min="1" value="${c.min_qty || 1}"></label><label>عدد قطع الهدية<input id="offgiftqty" type="number" min="1" max="5" value="${c.gift_qty || 1}"></label><label class="row"><input id="offactive" type="checkbox" ${c.active !== false ? "checked" : ""}>العرض مفعل</label></div><div class="row">${["branch", "whatsapp", "facebook"].map((k) => `<label><input type="checkbox" data-offchannel="${k}" ${(c.channels || ["branch"]).includes(k) ? "checked" : ""}>${esc(FIN_CHANNEL[k])}</label>`).join("")}</div><details><summary>المنتجات المشمولة — البحث والأقسام</summary><div id="offproducts"></div></details><details><summary>اختيار صنف الهدية — لنوع عرض الهدية فقط</summary><div id="offgift"></div></details><label>ملاحظات<textarea id="offnote">${esc(c.note || "")}</textarea></label><label>سبب التسجيل / التعديل<textarea id="offreason"></textarea></label><p class="muted">عرض واحد للسلة؛ الخصومات المالية لا تتجمع، ويطبق الأعلى. يمكن اختيار عرض مؤهل من صفحة البيع. هدية العرض تظهر مستقلة وتُحسب تكلفتها وقت الصرف.</p>${ppButtons("حفظ العرض")}`,
  );
  $("#offkind").value = c.discount_kind || "percent";
  branchProductPicker($("#offproducts"), selected);
  branchProductPicker($("#offgift"), gift, { single: true });
  ppBusy($("#ppok"), async () => {
    const channels = [
      ...document.querySelectorAll("[data-offchannel]:checked"),
    ].map((e) => e.dataset.offchannel);
    const cv = (x) => {
      const [d, t] = x.split("T");
      return ppInstant(d, t);
    };
    await wfRpc("app_branch_campaign", {
      p: {
        id: c.id,
        name: $("#offname").value,
        location_id: $("#offloc").value,
        starts_at: cv($("#offstart").value),
        ends_at: cv($("#offend").value),
        discount_kind: $("#offkind").value,
        discount_value: Number($("#offvalue").value),
        min_qty: Number($("#offmin").value),
        gift_qty: Number($("#offgiftqty").value),
        gift_product_id: [...gift][0] || null,
        product_ids: [...selected],
        channels,
        active: $("#offactive").checked,
        note: $("#offnote").value,
      },
      p_reason: $("#offreason").value,
    });
    closeSheet();
    toast("اتحفظ العرض؛ الفواتير السابقة تظل على العرض المحفوظ وقتها");
    vBranches();
  });
}
function branchProfitDetail(l) {
  const p = l.profit,
    t = p.totals;
  ppSheetOpen(
    "تفاصيل ربح الفرع",
    `<h2>${esc(l.name)}</h2><p>${esc(BRN.from)} إلى ${esc(BRN.to)}</p><p>${t.complete ? "مجمل الربح " + finMoney(t.gross_profit) + " · النتيجة التشغيلية " + finMoney(t.operating_profit) : "لا يمكن اعتماد الربح النهائي قبل استكمال التكاليف الناقصة"}</p>${profitProductTable(p.products || [])}${profitItemsTable(p.items)}<h3>الهدايا</h3>${finTable(
      ["المنتج", "العدد", "التكلفة", "الحالة", "اعتماد"],
      p.gifts.map((g) => [
        esc(g.name),
        num(g.qty),
        g.complete ? finMoney(g.cost) : "ناقصة",
        g.estimated ? "تقديرية" : g.complete ? "معلومة" : "غير مقيمة",
        !g.complete && canDel("costs")
          ? `<button class="chip" data-profitcost="${g.sale_id}|${g.product_id}|gift">تكلفة تاريخية للهدية</button>`
          : "",
      ]),
    )}<button class="btn ghost" data-x>إغلاق</button>`,
  );
  profitWire($("#sh"), () => {
    closeSheet();
    vBranches();
  });
  exportMount($("#sh .box"), () => profitSheets(p, l.name));
}
function profitItemsTable(items) {
  return finTable(
    [
      "الفاتورة",
      "المنتج",
      "الحجم",
      "العدد",
      "إيراد بعد الخصم بدون الشحن",
      "تكلفة المباع",
      "مجمل ربح الأصناف",
      "الحالة",
      "المرجع",
    ],
    items.map((x) => [
      esc(x.sale_id.slice(-6).toUpperCase()),
      esc(x.name),
      esc(x.size_label || ""),
      num(x.qty),
      finMoney(x.revenue),
      x.complete ? finMoney(x.cost) : "غير مكتملة",
      x.complete ? finMoney(Number(x.revenue) - Number(x.cost)) : "غير مكتمل",
      x.estimated
        ? "تقديرية / تاريخية معتمدة"
        : x.complete
          ? "من المخزون"
          : "ناقصة",
      `<button class="chip" data-finbill="${x.sale_id}">الفاتورة</button>${!x.complete && canDel("costs") ? `<button class="chip" data-profitcost="${x.sale_id}|${x.product_id}">تكلفة تاريخية</button>` : ""}`,
    ]),
  );
}
function profitWire(h, done) {
  finWireBills(h);
  h.querySelectorAll("[data-profitcost]").forEach(
    (b) =>
      (b.onclick = () => {
        const [sale, product, gift] = b.dataset.profitcost.split("|"),
          req = uid();
        ppSheetOpen(
          "اعتماد تكلفة تاريخية",
          `<h2>تكلفة تاريخية لفاتورة ناقصة</h2><p>هذا اعتماد خاص بهذا المنتج في هذه الفاتورة؛ لا يغير قيمة المخزون الحالية. يظهر في التقرير كأساس تاريخي معتمد، مع حفظ السبب والمسؤول.</p><label>تكلفة الوحدة النهائية<input id="historicalcost" type="number" min="0" step="any"></label><label>مرجع التكلفة / السبب<textarea id="historicalreason"></textarea></label>${ppButtons("اعتماد التكلفة التاريخية")}`,
        );
        ppBusy($("#ppok"), async () => {
          if ($("#historicalcost").value === "")
            throw new Error("أدخل التكلفة");
          await wfRpc("app_cost_sale_override", {
            p_gift: gift === "gift",
            p_sale: sale,
            p_product: product,
            p_cost: Number($("#historicalcost").value),
            p_reason: $("#historicalreason").value,
            p_request: req,
          });
          toast("اتسجل اعتماد التكلفة");
          await done();
        });
      }),
  );
}
function profitSheets(p, name = "الأرباح") {
  return [
    {
      name: "ربح المنتجات",
      rows: [
        [
          "الكود",
          "المنتج",
          "صافي القطع",
          "صافي الإيراد",
          "تكلفة المباع",
          "مجمل الربح",
          "مكتملة",
          "تقديرية",
        ],
        ...(p.products || []).map((x) => [
          x.code,
          x.name,
          Number(x.net_qty),
          Number(x.net_revenue),
          x.complete ? Number(x.cogs) : null,
          x.complete ? Number(x.gross_profit) : null,
          x.complete ? "نعم" : "لا",
          x.estimated ? "نعم" : "لا",
        ]),
      ],
    },
    {
      name: "ملخص الأرباح",
      rows: [
        ["البند", "القيمة"],
        ...Object.entries(p.totals).map(([k, v]) => [
          {
            net_sales: "صافي المبيعات",
            cogs: "تكلفة المباع بعد المرتجعات",
            gross_profit: "مجمل الربح",
            operating_profit: "النتيجة التشغيلية",
            gift_cost: "تكلفة الهدايا",
            inventory_loss: "تكلفة الهالك",
            expenses: "مصروفات ومستحقات",
            unknown_rows: "بنود ناقصة",
            estimated_rows: "بنود تقديرية",
            discount_adjustments: "تسويات خصم",
            complete: "التكلفة مكتملة",
          }[k] || k,
          v,
        ]),
      ],
    },
    {
      name: "تكاليف المرتجعات",
      rows: [
        ["المرتجع", "الفاتورة", "المنتج", "العدد", "التكلفة", "مكتملة"],
        ...(p.return_costs || []).map((x) => [
          x.return_id,
          x.sale_id,
          S.byId.get(x.product_id)?.name || x.product_id,
          Number(x.qty),
          x.complete ? Number(x.cost) : null,
          x.complete ? "نعم" : "لا",
        ]),
      ],
    },
    {
      name: "تكاليف الهدايا",
      rows: [
        ["الفاتورة", "المنتج", "العدد", "التكلفة", "مكتملة", "تقديرية"],
        ...(p.gifts || []).map((x) => [
          x.sale_id,
          x.name,
          Number(x.qty),
          x.complete ? Number(x.cost) : null,
          x.complete ? "نعم" : "لا",
          x.estimated ? "نعم" : "لا",
        ]),
      ],
    },
    {
      name,
      rows: [
        [
          "الفاتورة",
          "التاريخ",
          "المنتج",
          "الحجم",
          "الكمية",
          "الإيراد بعد الخصم دون الشحن",
          "التكلفة المعلومة",
          "مكتملة",
          "تقديرية",
          "الأساس",
        ],
        ...p.items.map((x) => [
          x.sale_id,
          x.created_at,
          x.name,
          x.size_label,
          Number(x.qty),
          Number(x.revenue),
          x.complete ? Number(x.cost) : null,
          x.complete ? "نعم" : "لا",
          x.estimated ? "نعم" : "لا",
          x.basis,
        ]),
      ],
    },
  ];
}
async function branchOfferResults(id) {
  ppSheetOpen(
    "نتائج العرض",
    `<h2>نتائج العرض</h2><div id="offerresults">جاري التحميل...</div><button class="btn ghost" data-x>إغلاق</button>`,
  );
  const h = $("#offerresults");
  try {
    const all = await wfRpc("app_branch_campaign_report", {
        p_from: BRN.from,
        p_to: BRN.to,
        p_location: BRN.location || null,
      }),
      c = all.find((c) => c.id === id);
    if (!h.isConnected) return;
    if (!c) throw new Error("العرض خارج الفترة المختارة");
    const current = c.comparison.current,
      prev = c.comparison.previous;
    h.innerHTML = `<h3>${esc(c.name)}</h3><p>مرتجعات الفترة ${finMoney((c.returns || []).reduce((n, r) => n + Number(r.total), 0))} · الفواتير المرتبطة بالعرض ${num(c.sales.length)} · قيمتها ${finMoney(c.sales.reduce((n, s) => n + Number(s.total), 0))}</p><p>مقارنة الفرع كله بفترة سابقة مساوية: المبيعات ${finMoney(current.net_sales)} مقابل ${finMoney(prev.net_sales)}. الربح ${current.complete ? finMoney(current.operating_profit) : "غير مكتمل"} مقابل ${prev.complete ? finMoney(prev.operating_profit) : "غير مكتمل"}. المقارنة وصفية ولا تثبت أن العرض وحده سبب التغير.</p>${finTable(
      ["الفاتورة", "التاريخ", "القيمة", "تكلفة المباع", "الهدايا", "الحالة"],
      c.sales.map((s) => [
        esc(s.id.slice(-6)),
        esc(wfAt(s.at)),
        finMoney(s.total),
        s.costs.every((x) => x.complete)
          ? finMoney(s.costs.reduce((n, x) => n + Number(x.cost), 0))
          : "ناقصة",
        s.gifts.every((x) => x.complete)
          ? finMoney(s.gifts.reduce((n, x) => n + Number(x.cost), 0))
          : "ناقصة",
        s.costs.some((x) => x.estimated) || s.gifts.some((x) => x.estimated)
          ? "يشمل تقدير"
          : "حسب التكلفة المحفوظة",
      ]),
    )}`;
    h.querySelectorAll("[data-finbill]").forEach(
      (b) => (b.onclick = () => openBill("sale", b.dataset.finbill)),
    );
  } catch (e) {
    wfError(h, e);
  }
}

function branchAllocation() {
  const req = uid(),
    d = BRN.data,
    rows = [];
  let next = 0;
  const sources = (d.charges || []).filter(
    (c) =>
      c.status === "posted" &&
      !c.trip_id &&
      Number(c.amount) > 0 &&
      c.category !== "sales_discount" &&
      !(d.allocations || []).some(
        (a) => a.status === "posted" && a.source_charge_id === c.id,
      ),
  );
  ppSheetOpen(
    "توزيع مصروف أو خدمة مشتركة",
    `<h2>مصدر واحد وتوزيع محفوظ</h2><label>المصدر<select id="allocsource"><option value="">مصروف جديد لم يسجل سابقًا</option><optgroup label="مصروف مدفوع مسجل">${d.expenses.map((e) => `<option value="e:${e.id}">${esc(e.details || "مصروف")} · ${finMoney(e.amount)}</option>`).join("")}</optgroup><optgroup label="قيد تكلفة / خدمة مخزن / أجر معتمد">${sources.map((c) => `<option value="c:${c.id}">${esc(c.note)} · ${finMoney(c.amount)} · ${esc(opsCenterName(c.cost_center || "branch"))}</option>`).join("")}</optgroup></select></label><div class="pp-form"><label>البند<select id="alloccat">${["rent", "commission", "transport", "wages", "utilities", "samples", "breakage", "shipping", "other"].map((k) => `<option value="${k}">${BCAT[k]}</option>`).join("")}</select></label><label>الإجمالي<input id="alloctotal" type="number" min="0.01" step="0.01"></label><label>طريقة التوزيع<select id="allocmethod"><option value="manual">مبالغ يدوية محددة</option><option value="percent">نسب ثابتة مجموعها 100%</option><option value="equal">بالتساوي بين الجهات المختارة</option><option value="sales">حسب صافي مبيعات الفترة</option></select></label><label>من<input type="date" id="allocfrom" value="${BRN.from}"></label><label>إلى<input type="date" id="allocto" value="${BRN.to}"></label></div><div id="allocrows"></div><button class="chip" id="allocadd">إضافة جهة / نشاط</button><p id="allocsum" class="muted"></p><label>البيان ومرجع قاعدة التوزيع<textarea id="allocnote"></textarea></label><p class="fin-note">المصروف الأصلي يُستبدل بأنصبته في التقارير، ولا يتحمل مرتين. التوزيع حسب المبيعات أو النسب يُحفظ بقيمته وقت الاعتماد، ولا يتغير لاحقًا وحده. لا تضف أجرًا جديدًا إذا كان مسجلًا من توزيع وقت العمل؛ اختر قيد خدمة المخزن أو الأجر كمصدر.</p>${ppButtons("اعتماد التوزيع")}`,
  );
  $("#alloccat").value = "other";
  const sum = () => {
    const method = $("#allocmethod").value,
      total = rows
        .filter((r) => r.use)
        .reduce((n, r) => n + Number(r.value || 0), 0);
    $("#allocsum").textContent =
      method === "manual"
        ? "مجموع المبالغ المختارة: " + finMoney(total)
        : method === "percent"
          ? "مجموع النسب المختارة: " + num(total) + "%"
          : "الجهات المختارة: " + num(rows.filter((r) => r.use).length);
  };
  const draw = () => {
    const method = $("#allocmethod").value;
    $("#allocrows").innerHTML = rows
      .map(
        (r) =>
          `<div class="card allocation-target"><label class="row"><input type="checkbox" data-aruse="${r.id}" ${r.use ? "checked" : ""}>جهة مستفيدة</label><div class="pp-form"><label>المكان<select data-arloc="${r.id}">${wfOpts(myLocs(), r.loc)}</select></label><label>النشاط<select data-arcenter="${r.id}">${["branch", "online", "warehouse"].map((k) => `<option value="${k}" ${r.center === k ? "selected" : ""}>${opsCenterName(k)}</option>`).join("")}</select></label><label>قناة الأونلاين<select data-arsource="${r.id}" ${r.center !== "online" ? "disabled" : ""}><option value="">أونلاين عام</option>${["site", "whatsapp", "facebook"].map((k) => `<option value="${k}" ${r.source === k ? "selected" : ""}>${WF_CHANNEL[k]}</option>`).join("")}</select></label>${["manual", "percent"].includes(method) ? `<label>${method === "percent" ? "النسبة %" : "المبلغ"}<input data-arvalue="${r.id}" type="number" min="0" step="0.01" value="${r.value}"></label>` : ""}</div><button class="chip" data-ardel="${r.id}">حذف الجهة</button></div>`,
      )
      .join("");
    for (const [attr, key] of [
      ["aruse", "use"],
      ["arloc", "loc"],
      ["arcenter", "center"],
      ["arsource", "source"],
      ["arvalue", "value"],
    ])
      $("#allocrows")
        .querySelectorAll("[data-" + attr + "]")
        .forEach(
          (e) =>
            (e.onchange = () => {
              const r = rows.find((r) => r.id === Number(e.dataset[attr]));
              r[key] = key === "use" ? e.checked : e.value;
              if (key === "center") {
                r.source = "";
                draw();
              }
              sum();
            }),
        );
    $("#allocrows")
      .querySelectorAll("[data-ardel]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            rows.splice(
              rows.findIndex((r) => r.id === Number(b.dataset.ardel)),
              1,
            );
            draw();
            sum();
          }),
      );
    sum();
  };
  for (const loc of myLocs())
    rows.push({
      id: next++,
      loc: loc.id,
      center: "branch",
      source: "",
      value: "",
      use: false,
    });
  $("#allocadd").onclick = () => {
    rows.push({
      id: next++,
      loc: BRN.location || S.loc,
      center: "online",
      source: "",
      value: "",
      use: true,
    });
    draw();
  };
  $("#allocmethod").onchange = draw;
  $("#allocsource").onchange = () => {
    const [type, id] = $("#allocsource").value.split(":"),
      x =
        type === "e"
          ? d.expenses.find((e) => e.id === id)
          : sources.find((c) => c.id === id);
    if (x) {
      $("#alloctotal").value = x.amount;
      $("#allocnote").value = x.details || x.note || "";
      if (type === "c") {
        $("#allocfrom").value = x.period_from;
        $("#allocto").value = x.period_to;
        $("#alloccat").value = x.category;
      }
      sum();
    }
  };
  draw();
  ppBusy($("#ppok"), async () => {
    const [type, id] = $("#allocsource").value.split(":"),
      method = $("#allocmethod").value,
      parts = rows
        .filter((r) => r.use)
        .map((r) => ({
          location_id: r.loc,
          cost_center: r.center,
          source_channel: r.center === "online" ? r.source || null : null,
          ...(method === "percent"
            ? { percent: Number(r.value) }
            : { amount: Number(r.value) }),
        }));
    if (!parts.length) throw new Error("اختر جهة مستفيدة واحدة على الأقل");
    await wfRpc("app_ops_allocate", {
      p: {
        from: $("#allocfrom").value,
        to: $("#allocto").value,
        category: $("#alloccat").value,
        total: Number($("#alloctotal").value),
        method,
        parts,
        expense_id: type === "e" ? id : null,
        source_charge_id: type === "c" ? id : null,
        note: $("#allocnote").value,
      },
      p_request: req,
    });
    closeSheet();
    vBranches();
  });
}

function profitProductTable(rows) {
  return `<h3>ربح المنتجات بعد الخصم والمرتجعات</h3>${finTable(
    [
      "الكود",
      "المنتج",
      "صافي القطع",
      "صافي إيراد المنتجات",
      "صافي تكلفة المباع",
      "مجمل ربح المنتجات",
      "الحالة",
    ],
    rows.map((x) => [
      esc(x.code),
      esc(x.name + " " + (x.size_label || "")),
      num(x.net_qty),
      finMoney(x.net_revenue),
      x.complete ? finMoney(x.cogs) : "ناقصة",
      x.complete ? finMoney(x.gross_profit) : "غير مكتمل",
      x.estimated ? "يشمل تقدير" : x.complete ? "معلومة" : "ناقصة",
    ]),
  )}<p class="muted">مجمل ربح المنتج قبل الهدايا ومصاريف الفرع والهالك والتسويات الخارجية.</p>`;
}
