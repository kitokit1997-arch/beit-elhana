/* One server snapshot supplies totals, details and exports for the whole selected period. */
const FIN = {
  mode: "day",
  day: cairoDay(0),
  month: cairoDay(0).slice(0, 7),
  from: cairoDay(0),
  to: cairoDay(0),
  location: "",
  center: "all",
  source: "",
  tab: "summary",
  search: "",
  channel: "",
  seller: "",
  page: 0,
  seq: 0,
  data: null,
  analytic: false,
};
const FIN_CHANNEL = {
  branch: "الفروع",
  site: "الموقع",
  whatsapp: "واتساب",
  facebook: "ماسنجر",
};
const finN = (v) => Number(v) || 0,
  finMoney = (v) => money2(finN(v));
function finPeriod() {
  if (FIN.mode === "day") return [FIN.day, FIN.day];
  if (FIN.mode === "month") {
    const [y, m] = FIN.month.split("-").map(Number);
    return [
      FIN.month + "-01",
      new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
    ];
  }
  return [FIN.from, FIN.to];
}
function vFinance() {
  FIN.analytic = false;
  return finView();
}
function vAnalytics() {
  FIN.analytic = true;
  return finView();
}
async function finView() {
  const h = $("#main");
  h.innerHTML = `<div class="row pghead"><h2 class="sp">${FIN.analytic ? "تحليل المبيعات" : "الحسابات والتفاصيل المالية"}</h2><button class="chip" id="finrefresh">تحديث</button></div><div class="card finfilters"><label>الفترة<select id="finmode"><option value="day">يوم محدد</option><option value="month">شهر كامل</option><option value="range">فترة محددة</option></select></label><div id="finperiod"></div><label>الفرع / المخزن<select id="finlocation">${wfOpts(myLocs(), FIN.location, "كل الأماكن المسموح بها")}</select></label><label>النشاط<select id="fincenter"><option value="all">كل النشاط</option><option value="branch">بيع الفرع المحلي</option><option value="online">الأونلاين</option><option value="warehouse">خدمة المخزن</option></select></label><label>قناة الأونلاين<select id="finsource"><option value="">كل قنوات الأونلاين</option><option value="site">الموقع</option><option value="whatsapp">واتساب</option><option value="facebook">ماسنجر</option></select></label><button class="btn" id="finload">عرض التفاصيل</button></div><div id="finbody" aria-live="polite"></div>`;
  $("#fincenter").value = FIN.center;
  $("#finsource").value = FIN.source;
  $("#finsource").disabled = FIN.center !== "online";
  $("#fincenter").onchange = (e) => {
    FIN.center = e.target.value;
    if (FIN.center !== "online") FIN.source = "";
    $("#finsource").value = FIN.source;
    $("#finsource").disabled = FIN.center !== "online";
  };
  $("#finsource").onchange = (e) => (FIN.source = e.target.value);
  $("#finmode").value = FIN.mode;
  $("#finmode").onchange = (e) => {
    FIN.mode = e.target.value;
    finDates();
  };
  $("#finlocation").onchange = (e) => (FIN.location = e.target.value);
  $("#finload").onclick = $("#finrefresh").onclick = finLoad;
  finDates();
  return finLoad();
}
function finDates() {
  const h = $("#finperiod");
  h.innerHTML =
    FIN.mode === "day"
      ? `<label>اليوم<input id="finday" type="date" value="${FIN.day}"></label>`
      : FIN.mode === "month"
        ? `<label>الشهر<input id="finmonth" type="month" value="${FIN.month}"></label>`
        : `<div class="row"><label>من<input id="finfrom" type="date" value="${FIN.from}"></label><label>إلى<input id="finto" type="date" value="${FIN.to}"></label></div>`;
  for (const k of ["day", "month", "from", "to"])
    if ($("#fin" + k))
      $("#fin" + k).onchange = (e) => (FIN[k] = e.target.value);
}
async function finLoad() {
  const seq = ++FIN.seq,
    h = $("#finbody"),
    who = S.me?.user_id;
  if (!h) return;
  h.textContent = "جاري حساب الفترة كاملة...";
  try {
    const [from, to] = finPeriod();
    if (!from || !to || from > to) throw new Error("راجع الفترة");
    const args = {
        p_from: from,
        p_to: to,
        p_location: FIN.location || null,
        p_center: FIN.center,
        p_source: FIN.center === "online" ? FIN.source || null : null,
      },
      d = await wfRpc("app_finance_period_v2", args);
    if (seq !== FIN.seq || !opsCurrent(who, h)) return;
    let profit = null;
    FIN.profitError = null;
    if (can("costs") || can("branch_fin")) {
      try {
        profit = await wfRpc("app_profit_period_v2", args);
      } catch (e) {
        FIN.profitError = e.message || "تعذر حساب الأرباح";
      }
    }
    if (seq !== FIN.seq || !opsCurrent(who, h)) return;
    FIN.profit = profit;
    FIN.data = d;
    FIN.page = 0;
    finDraw();
  } catch (e) {
    if (seq === FIN.seq && opsCurrent(who, h)) wfError(h, e);
  }
}
const finTile = (title, value, detail = "") =>
  `<section class="card finstat"><small>${esc(title)}</small><b>${value}</b>${detail ? `<p class="muted">${esc(detail)}</p>` : ""}</section>`;
function finDraw() {
  const h = $("#finbody"),
    d = FIN.data;
  if (!h || !d) return;
  const t = d.totals;
  h.innerHTML = `<p class="muted">من ${esc(d.from)} إلى ${esc(d.to)} · توقيت القاهرة · آخر حساب ${esc(wfAt(d.generated_at))}</p><div class="finstats">${finTile("المبيعات بعد الخصم", finMoney(t.sales), `${num(t.invoices)} فاتورة · يشمل الشحن`)}${finTile("المرتجعات", finMoney(t.returns), `${num(t.return_count)} مرتجع في الفترة`)}${finTile("صافي المبيعات بعد المرتجعات", finMoney(t.net_sales))}${finTile("المصروفات والمستحقات المحملة", finMoney(t.expenses))}${finTile("صافي المبيعات ناقص المصروفات", finMoney(t.sales_less_expenses), "قبل طرح تكلفة البضاعة والهدايا والهالك")}${finTile("صافي إيراد المنتجات", finMoney(t.merchandise_net), "بعد الخصم والمرتجعات، بدون الشحن")}${finTile("القطع المباعة / المرتجعة", num(t.sold_qty) + " / " + num(t.returned_qty))}${finTile("متوسط الفاتورة", finMoney(t.average_invoice))}</div><p class="fin-note">المبيعات تُسجل وقت البيع أو خروج الأونلاين مع الشحن. هذه الأرقام تعرض المبيعات المسجلة. التحصيل الفعلي يتابع مستقلًا في التحصيل والتقفيلة؛ طريقة السداد المكتوبة على الفاتورة لا تثبت استلام الفلوس. المسحوبات منتجات وليست مصروفًا نقديًا أو مبيعات. الفاتورة الملغاة مستبعدة من المبيعات وتظهر في سجل الإلغاء.</p>${Math.abs(finN(t.unallocated_merchandise)) > 0.005 ? `<p class="error">فرق تسوية تفاصيل المنتجات ${finMoney(t.unallocated_merchandise)}. توجد فواتير أو مرتجعات بدون تفاصيل أصناف كافية؛ راجع المصدر قبل اعتماد توزيع إيراد المنتجات.</p>` : ""}${Math.abs(finN(t.invoice_reconciliation)) > 0.005 ? `<p class="error">فرق تسوية الفواتير ${finMoney(t.invoice_reconciliation)} بين تفاصيل الأصناف والخصم والشحن والإجمالي المسجل. راجع الفواتير الأصلية.</p>` : ""}<div id="finexport"></div><div id="fintabs"></div><div id="fincontent"></div>`;
  if (FIN.profit) {
    const p = FIN.profit,
      t = p.totals;
    const box = document.createElement("section");
    box.className = "card";
    box.innerHTML = `<h3>الربح بعد تكلفة المنتجات</h3><p>${t.complete ? "مجمل الربح: " + finMoney(t.gross_profit) + " · النتيجة التشغيلية: " + finMoney(t.operating_profit) : "الربح النهائي غير مكتمل — استكمل تكلفة الأصناف والهدايا الناقصة"}</p><p>تكلفة المباع بعد المرتجعات: ${finMoney(t.cogs)} · الهدايا: ${finMoney(t.gift_cost)} · الهالك: ${finMoney(t.inventory_loss)} · تسويات خصم خارج الفواتير: ${finMoney(t.discount_adjustments)}.</p><p>${Number(t.unassigned_channel_costs) > 0 ? "توجد مصاريف أونلاين مشتركة لم توزع على القنوات بعد. " : ""}${num(t.unknown_rows)} بند تكلفة ناقص · ${num(t.estimated_rows)} بند بتكلفة تقديرية أو اعتماد تاريخي. النتيجة التشغيلية تخص الفترة والمصروفات المسجلة، ولا تمثل تحصيلًا نقديًا.</p><details><summary>تكلفة وربح المنتجات والفواتير</summary>${profitProductTable(p.products || [])}${profitItemsTable(p.items)}</details>`;
    $("#finexport").before(box);
    profitWire(box, () => {
      closeSheet();
      finLoad();
    });
  }
  exportMount($("#finexport"), () => [
    ...finSheets(d),
    ...(FIN.profit ? profitSheets(FIN.profit) : []),
  ]);
  $("#finexport [data-export]").append(
    document.createTextNode(" الفترة كاملة"),
  );
  if (FIN.analytic) return finAnalysis($("#fincontent"), d);
  const tabs = [
    ["summary", "ملخص وحركة اليوم"],
    ["sales", "الفواتير"],
    ["products", "المنتجات"],
    ["movements", "حركة المخزون"],
    ["pending", "طلبات تحت التجهيز"],
    ["days", "يوم بيوم"],
    ["expenses", "المصروفات"],
    ["returns", "المرتجعات"],
    ["withdrawals", "مسحوبات المنتجات"],
    ["voids", "الفواتير الملغاة"],
    ["dimensions", "الفروع والبائعون والمصادر"],
  ];
  subTabs(
    tabs,
    FIN.tab,
    (k) => {
      FIN.tab = k;
      FIN.page = 0;
      finContent();
    },
    $("#fintabs"),
  );
  finContent();
}
function finTable(headers, rows) {
  return `<div class="fin-table"><table><thead><tr>${headers.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function finPageRows(rows, render, host) {
  const pages = Math.max(1, Math.ceil(rows.length / 50));
  FIN.page = Math.min(FIN.page, pages - 1);
  host.innerHTML =
    render(rows.slice(FIN.page * 50, FIN.page * 50 + 50)) +
    `<div class="row"><button class="chip" id="finprev" ${FIN.page ? "" : "disabled"}>السابق</button><span>${num(rows.length)} سجل · صفحة ${num(FIN.page + 1)} / ${num(pages)} · التصدير يشمل الكل</span><button class="chip" id="finnext" ${FIN.page + 1 < pages ? "" : "disabled"}>التالي</button></div>`;
  $("#finprev").onclick = () => {
    FIN.page--;
    finContent();
  };
  $("#finnext").onclick = () => {
    FIN.page++;
    finContent();
  };
}
function finWireBills(h) {
  h.querySelectorAll("[data-finbill]").forEach(
    (b) => (b.onclick = () => openBill("sale", b.dataset.finbill)),
  );
  h.querySelectorAll("[data-finedit]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await need("names");
          await openSaleEdit(b.dataset.finedit, finLoad);
        } catch (e) {
          toast(e.message, true);
        }
      }),
  );
  h.querySelectorAll("[data-finday]").forEach(
    (b) =>
      (b.onclick = () => {
        FIN.mode = "day";
        FIN.day = b.dataset.finday;
        FIN.tab = "sales";
        FIN.analytic = false;
        finView();
      }),
  );
}
function finContent() {
  const d = FIN.data,
    h = $("#fincontent");
  if (!h) return;
  if (FIN.tab === "sales") {
    h.innerHTML = `<div class="row finfilters"><input id="finsearch" type="search" placeholder="اسم / تليفون عميل / رقم فاتورة / بائع" value="${esc(FIN.search)}"><select id="finchannel"><option value="">كل المصادر</option>${Object.entries(
      FIN_CHANNEL,
    )
      .map(
        ([k, v]) =>
          `<option value="${k}" ${FIN.channel === k ? "selected" : ""}>${v}</option>`,
      )
      .join(
        "",
      )}</select><select id="finseller"><option value="">كل البائعين</option>${[...new Map(d.sales.map((s) => [s.user_id || s.employee, s.employee || "غير مسجل"])).entries()].map(([id, name]) => `<option value="${esc(id)}" ${FIN.seller === id ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></div><button class="chip" id="finfiltered">تصدير الفواتير المطابقة للفلاتر</button><p id="finfiltertotal"></p><div id="finrows"></div>`;
    const draw = () => {
      const q = norm(FIN.search);
      const rows = d.sales.filter(
        (s) =>
          (!FIN.channel || s.source === FIN.channel) &&
          (!FIN.seller || (s.user_id || s.employee) === FIN.seller) &&
          (!q ||
            norm(
              [
                s.id,
                s.employee,
                s.customer_name,
                s.customer_phone,
                s.order_no,
              ].join(" "),
            ).includes(q)),
      );
      $("#finfiltertotal").textContent =
        num(rows.length) +
        " فاتورة مطابقة · " +
        money2(rows.reduce((n, s) => n + finN(s.total), 0));
      $("#finfiltered").onclick = () =>
        exportDialog(() => [finSheets({ ...d, sales: rows })[1]]);
      finPageRows(
        rows,
        (r) =>
          finTable(
            [
              "الفاتورة",
              "التاريخ",
              "الفرع",
              "البائع",
              "العميل",
              "المصدر",
              "قبل الخصم",
              "الخصم",
              "الشحن",
              "قيمة الفاتورة بعد الخصم",
              "التفاصيل",
            ],
            r.map((s) => [
              esc(s.id.slice(-6).toUpperCase()),
              esc(wfAt(s.created_at)),
              esc(locName(s.location_id)),
              esc(s.employee || "—"),
              esc(s.customer_name || "بدون عميل"),
              esc(FIN_CHANNEL[s.source] || s.source),
              finMoney(s.item_gross),
              finMoney(s.discount_amount),
              finMoney(s.shipping),
              finMoney(s.total),
              `<button class="chip" data-finbill="${esc(s.id)}">فتح</button>${(canAct("sale_edit")||canAct("sale_void")) ? `<button class="chip" data-finedit="${esc(s.id)}">تعديل / إلغاء</button>` : ""}`,
            ]),
          ),
        $("#finrows"),
      );
      finWireBills(h);
    };
    for (const k of ["search", "channel", "seller"]) {
      $("#fin" + k).oninput = (e) => {
        FIN[k] = e.target.value;
        FIN.page = 0;
        draw();
      };
    }
    draw();
    return;
  }
  if (FIN.tab === "movements") {
    finPageRows(
      d.movements,
      (r) =>
        finTable(
          [
            "الوقت",
            "النوع",
            "الصنف",
            "الحجم",
            "الفرع",
            "المسؤول",
            "الكمية",
            "البيان",
          ],
          r.map((x) => [
            esc(wfAt(x.created_at)),
            esc(logKind(x.kind)),
            esc(x.product_name),
            esc(x.size_label || ""),
            esc(locName(x.location_id)),
            esc(x.employee || ""),
            num(x.qty),
            esc(x.note || ""),
          ]),
        ),
      h,
    );
    return;
  }
  if (FIN.tab === "pending") {
    h.innerHTML =
      "<p>طلبات مسجلة في الفترة لم يكتمل خروجها؛ لا تدخل المبيعات المحققة.</p>" +
      finTable(
        ["الطلب", "تاريخ التسجيل", "المصدر", "العميل", "الإجمالي"],
        d.pending_orders.map((x) => [
          num(x.order_no),
          esc(wfAt(x.placed_at)),
          esc(FIN_CHANNEL[x.channel]),
          esc(x.name),
          finMoney(x.total),
        ]),
      );
    return;
  }
  if (FIN.tab === "products") {
    finPageRows(d.products, (r) => finProductTable(r), h);
    return;
  }
  if (FIN.tab === "days") {
    h.innerHTML = finTable(
      [
        "اليوم",
        "الفواتير",
        "المبيعات",
        "المرتجعات",
        "صافي المبيعات",
        "المصروفات",
        "التفاصيل",
      ],
      d.days.map((x) => [
        esc(x.day),
        num(x.bills),
        finMoney(x.sales),
        finMoney(x.returns),
        finMoney(x.net_sales),
        finMoney(x.expenses),
        `<button class="chip" data-finday="${x.day}">تفاصيل اليوم</button>`,
      ]),
    );
    return finWireBills(h);
  }
  if (FIN.tab === "dimensions") {
    h.innerHTML = ["branch", "channel", "seller", "payment"]
      .map(
        (kind) =>
          `<h3>${{ branch: "الفروع", channel: "مصادر البيع", seller: "البائعون", payment: "طرق السداد المكتوبة على الفواتير" }[kind]}</h3>` +
          finTable(
            ["البيان", "الفواتير", "المبيعات", "المرتجعات", "الصافي"],
            d.dimensions
              .filter((x) => x.kind === kind)
              .map((x) => [
                esc(finDimName(x, d)),
                num(x.bills),
                finMoney(x.sales),
                finMoney(x.refunds),
                finMoney(x.net),
              ]),
          ),
      )
      .join("");
    return;
  }
  if (FIN.tab === "expenses") {
    finPageRows(
      d.expenses,
      (r) =>
        finTable(
          ["اليوم", "الفرع", "المسؤول", "البيان", "المبلغ"],
          r.map((x) => [
            esc(x.expense_date),
            esc(locName(x.location_id)),
            esc(x.recorded_by || ""),
            esc(x.details || x.tag || x.kind),
            finMoney(x.amount),
          ]),
        ),
      h,
    );
    return;
  }
  if (FIN.tab === "withdrawals") {
    h.innerHTML =
      `<p>قيمة المسحوبات المسجلة ${finMoney(d.totals.product_withdrawals)}؛ قيمة منتجات مسحوبة وتظهر منفصلة عن المصروفات النقدية.</p>` +
      finTable(
        ["التاريخ", "الفرع", "صاحب السحب", "النوع", "البيان", "القيمة"],
        d.withdrawals.map((x) => [
          esc(x.wdate),
          esc(locName(x.location_id)),
          esc(x.person || ""),
          x.kind === "salary" ? "على المرتب" : "شخصي",
          esc(x.note || ""),
          finMoney(x.value),
        ]),
      );
    return;
  }
  if (FIN.tab === "returns" || FIN.tab === "voids") {
    const voided = FIN.tab === "voids";
    finPageRows(
      voided ? d.voids : d.returns,
      (r) =>
        finTable(
          ["التاريخ", "الفرع", "المسؤول", "المبلغ", "السبب", "الفاتورة"],
          r.map((x) => [
            esc(wfAt(voided ? x.voided_at : x.created_at)),
            esc(locName(x.location_id)),
            esc(x.employee || ""),
            finMoney(x.total),
            esc(x.void_reason || x.note || ""),
            `<button class="chip" data-finbill="${esc(voided ? x.id : x.sale_id)}">عرض الأصل</button>`,
          ]),
        ),
      h,
    );
    return finWireBills(h);
  }
  h.innerHTML = `<div class="row"><button class="btn" id="finallbills">كل فواتير الفترة</button><button class="chip" id="finanalyze">تحليل المبيعات</button></div><h3>سجل العمليات المالية في الفترة</h3><p class="muted">المصروفات تُرتب بتاريخها المحاسبي. عرض إلغاء فاتورة يحافظ على أصلها؛ قيمته لا تُخصم مرتين من المبيعات.</p><div id="finevents"></div>`;
  $("#finallbills").onclick = () => {
    FIN.tab = "sales";
    FIN.page = 0;
    finDraw();
  };
  $("#finanalyze").onclick = () => goPage("analytics");
  finPageRows(
    d.events,
    (r) =>
      finTable(
        ["التاريخ", "الحدث", "الفرع", "المسؤول", "القيمة", "المصدر"],
        r.map((x) => [
          esc(wfAt(x.at)),
          esc(x.title),
          esc(locName(x.location_id)),
          esc(x.actor || ""),
          finMoney(x.amount),
          ["sale", "void", "return"].includes(x.kind)
            ? `<button class="chip" data-finbill="${esc(x.kind === "return" ? d.returns.find((r) => r.id === x.ref)?.sale_id || "" : x.ref)}">فتح الفاتورة</button>`
            : "سجل المصروفات / المسحوبات",
        ]),
      ),
    $("#finevents"),
  );
  finWireBills(h);
}
function finDimName(x, d = FIN.data) {
  if (x.kind === "branch") return locName(x.key);
  if (x.kind === "channel") return FIN_CHANNEL[x.key] || x.key;
  if (x.kind === "payment") return PAY[x.key] || x.key;
  return (
    d?.sales.find((s) => (s.user_id || s.employee) === x.key)?.employee ||
    d?.returns.find((r) => (r.seller_id || r.seller) === x.key)?.seller ||
    x.key
  );
}
function finProductTable(rows) {
  return finTable(
    [
      "الكود",
      "المنتج",
      "الحجم",
      "مباع",
      "مرتجع",
      "صافي الكمية",
      "قبل الخصم",
      "بعد الخصم",
      "المسترد",
      "صافي إيراد المنتج",
    ],
    rows.map((x) => [
      esc(x.code),
      esc(x.name),
      esc(x.size_label || ""),
      num(x.sold_qty),
      num(x.returned_qty),
      num(x.net_qty),
      finMoney(x.gross),
      finMoney(x.sales_revenue),
      finMoney(x.refunds),
      finMoney(x.net_revenue),
    ]),
  );
}
function finAnalysis(h, d) {
  const t = d.totals,
    p = d.previous,
    net = finN(t.net_sales),
    prev = finN(p.net_sales),
    growth = prev > 0 ? ((net - prev) / prev) * 100 : null;
  const best = [...d.products].sort(
      (a, b) => finN(b.net_revenue) - finN(a.net_revenue),
    ),
    qty = [...d.products].sort((a, b) => finN(b.net_qty) - finN(a.net_qty));
  const positive = best.filter((x) => finN(x.net_revenue) > 0),
    top = positive.slice(0, 5),
    share =
      finN(t.merchandise_net) > 0
        ? (top.reduce((a, x) => a + finN(x.net_revenue), 0) /
            finN(t.merchandise_net)) *
          100
        : 0;
  const peak = [...d.days].sort(
    (a, b) => finN(b.net_sales) - finN(a.net_sales),
  )[0];
  const bars = (rows) => {
    const max = Math.max(1, ...rows.map((x) => finN(x.net)));
    return (
      rows
        .map(
          (x) =>
            `<div class="finbar"><span>${esc(finDimName(x, d))}</span><b>${finMoney(x.net)}</b><i style="width:${Math.max(0, Math.min(100, (finN(x.net) / max) * 100))}%"></i></div>`,
        )
        .join("") || "<p>لا توجد بيانات في الفترة.</p>"
    );
  };
  h.innerHTML = `<h3>مقارنة بفترة سابقة مساوية</h3><p>${esc(p.from)} إلى ${esc(p.to)}: صافي ${finMoney(prev)} · الفترة المختارة ${finMoney(net)} · ${growth === null ? "لا توجد قاعدة موجبة لحساب نسبة نمو" : (growth >= 0 ? "نمو " : "انخفاض ") + num(Math.abs(growth).toFixed(1)) + "%"}</p><div class="finstats">${finTile("الأعلى إيرادًا", esc(best[0]?.name || "—"), best[0] ? money2(best[0].net_revenue) : "")}${finTile("الأكثر كمية صافية", esc(qty[0]?.name || "—"), qty[0] ? num(qty[0].net_qty) + " قطعة" : "")}${finTile("أعلى يوم", esc(peak?.day || "—"), peak ? money2(peak.net_sales) : "")}${finTile("نصيب أعلى 5 منتجات", num(share.toFixed(1)) + "%", "من صافي إيراد المنتجات الموجب")}</div><h3>اتجاه المبيعات يومًا بيوم</h3><div class="findaybars">${d.days
    .map((x) => {
      const max = Math.max(1, ...d.days.map((x) => finN(x.net_sales)));
      return `<button class="fin-day" data-finday="${x.day}" title="${esc(x.day + " · " + money2(x.net_sales))}"><i style="height:${Math.max(0, (finN(x.net_sales) / max) * 100)}%"></i><small>${esc(x.day.slice(8))}</small></button>`;
    })
    .join(
      "",
    )}</div><h3>المبيعات حسب المصدر</h3>${bars(d.dimensions.filter((x) => x.kind === "channel"))}<h3>المبيعات حسب الفرع</h3>${bars(d.dimensions.filter((x) => x.kind === "branch"))}<h3>أداء البائعين</h3>${bars(d.dimensions.filter((x) => x.kind === "seller"))}<h3>تفاصيل المنتجات</h3>${finProductTable(best)}<details><summary>منتجات لها رصيد حالي ولم تبع في الفترة (${num(d.idle_products.length)})</summary><p>يشمل مراجعة مكونات العروض. الرصيد المعروض حالي، وليس رصيد بداية الفترة.</p>${finTable(
    ["الكود", "المنتج", "الحجم", "الرصيد الحالي"],
    d.idle_products.map((x) => [
      esc(x.code),
      esc(x.name),
      esc(x.size_label || ""),
      num(x.qty),
    ]),
  )}</details><p class="fin-note">التحليل يصف الأرقام المسجلة؛ اختلاف الفروع والبائعين لا يثبت وحده سبب الزيادة أو الانخفاض. لا تُعرض أرباح تقديرية دون تكلفة بضاعة معتمدة.</p>`;
  finWireBills(h);
}
function finSheets(d) {
  const t = d.totals;
  return [
    {
      name: "ملخص الفترة",
      rows: [
        ["البيان", "القيمة"],
        ["من", d.from],
        ["إلى", d.to],
        ["المبيعات", finN(t.sales)],
        ["المرتجعات", finN(t.returns)],
        ["صافي المبيعات", finN(t.net_sales)],
        ["المصروفات", finN(t.expenses)],
        [
          "صافي المبيعات ناقص المصروفات (دون تكلفة البضاعة)",
          finN(t.sales_less_expenses),
        ],
        ["مسحوبات منتجات (منفصلة)", finN(t.product_withdrawals)],
        ["عدد الفواتير", finN(t.invoices)],
      ],
    },
    {
      name: "الفواتير",
      rows: [
        [
          "الفاتورة",
          "التاريخ",
          "الفرع",
          "البائع",
          "العميل",
          "التليفون",
          "المصدر",
          "المنتجات قبل الخصم",
          "الخصم",
          "الشحن",
          "الإجمالي",
        ],
        ...d.sales.map((x) => [
          x.id,
          wfAt(x.created_at),
          locName(x.location_id),
          x.employee,
          x.customer_name,
          x.customer_phone,
          FIN_CHANNEL[x.source],
          finN(x.item_gross),
          finN(x.discount_amount),
          finN(x.shipping),
          finN(x.total),
        ]),
      ],
    },
    {
      name: "المنتجات",
      rows: [
        [
          "الكود",
          "المنتج",
          "الحجم",
          "مباع",
          "مرتجع",
          "صافي الكمية",
          "قبل الخصم",
          "بعد الخصم",
          "المسترد",
          "صافي إيراد المنتج",
        ],
        ...d.products.map((x) => [
          x.code,
          x.name,
          x.size_label,
          finN(x.sold_qty),
          finN(x.returned_qty),
          finN(x.net_qty),
          finN(x.gross),
          finN(x.sales_revenue),
          finN(x.refunds),
          finN(x.net_revenue),
        ]),
      ],
    },
    {
      name: "يوم بيوم",
      rows: [
        [
          "اليوم",
          "الفواتير",
          "المبيعات",
          "المرتجعات",
          "صافي المبيعات",
          "المصروفات",
        ],
        ...d.days.map((x) => [
          x.day,
          finN(x.bills),
          finN(x.sales),
          finN(x.returns),
          finN(x.net_sales),
          finN(x.expenses),
        ]),
      ],
    },
    ...[
      [
        "expenses",
        "المصروفات",
        ["اليوم", "الفرع", "المسؤول", "البيان", "المبلغ"],
        (x) => [
          x.expense_date,
          locName(x.location_id),
          x.recorded_by,
          x.details,
          finN(x.amount),
        ],
      ],
      [
        "returns",
        "المرتجعات",
        ["المرتجع", "الفاتورة", "التاريخ", "الفرع", "المبلغ", "السبب"],
        (x) => [
          x.id,
          x.sale_id,
          wfAt(x.created_at),
          locName(x.location_id),
          finN(x.total),
          x.note,
        ],
      ],
      [
        "withdrawals",
        "المسحوبات",
        ["التاريخ", "الفرع", "صاحب السحب", "النوع", "البيان", "قيمة المنتجات"],
        (x) => [
          x.wdate,
          locName(x.location_id),
          x.person,
          x.kind === "salary" ? "على المرتب" : "شخصي",
          x.note,
          finN(x.value),
        ],
      ],
      [
        "voids",
        "الملغاة",
        [
          "الفاتورة",
          "تاريخ البيع",
          "تاريخ الإلغاء",
          "الفرع",
          "البائع",
          "القيمة الأصلية",
          "السبب",
        ],
        (x) => [
          x.id,
          wfAt(x.created_at),
          wfAt(x.voided_at),
          locName(x.location_id),
          x.employee,
          finN(x.total),
          x.void_reason,
        ],
      ],
      [
        "events",
        "سجل الفترة",
        ["التاريخ", "الحدث", "الفرع", "المسؤول", "القيمة", "المرجع"],
        (x) => [
          wfAt(x.at),
          x.title,
          locName(x.location_id),
          x.actor,
          finN(x.amount),
          x.ref,
        ],
      ],
      [
        "movements",
        "حركة المخزون",
        [
          "التاريخ",
          "النوع",
          "الكود",
          "المنتج",
          "الحجم",
          "الفرع",
          "المسؤول",
          "الكمية",
          "البيان",
        ],
        (x) => [
          wfAt(x.created_at),
          logKind(x.kind),
          x.code,
          x.product_name,
          x.size_label,
          locName(x.location_id),
          x.employee,
          finN(x.qty),
          x.note,
        ],
      ],
      [
        "pending_orders",
        "طلبات تحت التجهيز",
        ["الطلب", "تاريخ التسجيل", "المصدر", "العميل", "التليفون", "الإجمالي"],
        (x) => [
          x.order_no,
          wfAt(x.placed_at),
          FIN_CHANNEL[x.channel],
          x.name,
          x.phone,
          finN(x.total),
        ],
      ],
    ].map(([key, name, headers, row]) => ({
      name,
      rows: [headers, ...d[key].map(row)],
    })),
    {
      name: "تحليل المصادر والفروع",
      rows: [
        ["النوع", "البيان", "الفواتير", "المبيعات", "المرتجعات", "الصافي"],
        ...d.dimensions.map((x) => [
          x.kind,
          finDimName(x, d),
          finN(x.bills),
          finN(x.sales),
          finN(x.refunds),
          finN(x.net),
        ]),
      ],
    },
  ];
}
