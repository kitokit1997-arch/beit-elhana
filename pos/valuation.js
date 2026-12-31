/* Physical stock at current sales prices and captured inventory cost, excluding virtual bundles. */
const VAL = {
  location: "",
  supplier: "",
  category: "",
  mode: "sale",
  q: "",
  group: true,
  data: null,
  seq: 0,
};
const valuationCanCost = () => can("costs") || can("branch_fin");
async function vValuation() {
  const h = $("#main");
  if (!valuationCanCost()) VAL.mode = "sale";
  h.innerHTML = `<div class="row pghead"><h2 class="sp">تقييم المخزون الحالي</h2><button class="chip" id="valrefresh">تحديث</button></div><p class="fin-note">القيمة البيعية المحتملة ليست مبيعات محققة. تكلفة الرصيد من سجل المخزون الفعلي، والتكلفة الناقصة لا تعتبر صفرًا. العروض المجمعة لا تكرر رصيد مكوناتها.</p><div class="card finfilters"><label>المكان<select id="valloc">${wfOpts(myLocs(), VAL.location, "كل الأماكن")}</select></label><label>المورد<select id="valsup">${wfOpts(S.inventorySups?.suppliers || [], VAL.supplier, "كل الموردين")}</select></label><label>العرض<select id="valmode"><option value="sale">القيمة بسعر البيع</option>${valuationCanCost() ? '<option value="cost">القيمة بسعر التكلفة</option><option value="both">التكلفة والبيع معًا</option>' : ""}</select></label><button class="btn" id="valload">عرض الرصيد</button></div><div class="row"><input type="search" id="valq" placeholder="اسم الصنف أو كوده" value="${esc(VAL.q)}"><select id="valcat"><option value="">كل الأقسام</option></select><label class="row"><input id="valgroup" type="checkbox" ${VAL.group ? "checked" : ""}>تجميع الصنف عبر الأماكن</label></div><div id="valbody">جاري التحميل...</div>`;
  $("#valmode").value = VAL.mode;
  $("#valload").onclick = $("#valrefresh").onclick = () => {
    VAL.location = $("#valloc").value;
    VAL.supplier = $("#valsup").value;
    VAL.mode = $("#valmode").value;
    valuationLoad();
  };
  $("#valq").oninput = (e) => {
    VAL.q = e.target.value;
    valuationDraw();
  };
  $("#valgroup").onchange = (e) => {
    VAL.group = e.target.checked;
    valuationDraw();
  };
  $("#valcat").onchange = (e) => {
    VAL.category = e.target.value;
    valuationDraw();
  };
  return valuationLoad();
}
async function valuationLoad() {
  const h = $("#valbody"),
    who = S.me.user_id,
    seq = ++VAL.seq;
  try {
    const d = await wfRpc("app_inventory_value", {
      p_location: VAL.location || null,
      p_supplier: VAL.supplier || null,
      p_category: null,
      p_mode: VAL.mode,
    });
    if (!opsCurrent(who, h) || seq !== VAL.seq) return;
    VAL.data = d;
    $("#valcat").innerHTML =
      '<option value="">كل الأقسام</option>' +
      [...new Set(d.rows.map((p) => p.category).filter(Boolean))]
        .sort()
        .map((x) => `<option>${esc(x)}</option>`)
        .join("");
    $("#valcat").value = VAL.category;
    valuationDraw();
  } catch (e) {
    if (opsCurrent(who, h)) wfError(h, e);
  }
}
function valuationRows() {
  const rows = (VAL.data?.rows || []).filter(
    (p) =>
      (!VAL.category || p.category === VAL.category) &&
      (!VAL.q ||
        norm([p.code, p.name, p.size_label].join(" ")).includes(norm(VAL.q))),
  );
  if (!VAL.group) return rows;
  const m = new Map();
  for (const p of rows) {
    const x = m.get(p.product_id);
    if (!x) m.set(p.product_id, { ...p, location_name: "كل الأماكن المختارة" });
    else
      for (const k of [
        "qty",
        "sale_value",
        "known_qty",
        "estimated_qty",
        "cost_value",
        "unknown_qty",
        "known_potential_margin",
      ])
        if (p[k] != null) x[k] = Number(x[k] || 0) + Number(p[k]);
  }
  return [...m.values()].map((p) => ({
    ...p,
    known_unit_cost:
      Number(p.known_qty) > 0
        ? Number(p.cost_value) / Number(p.known_qty)
        : null,
  }));
}
function valuationDraw() {
  const h = $("#valbody");
  if (!h || !VAL.data) return;
  const rows = valuationRows(),
    cost = VAL.mode !== "sale",
    sale = VAL.mode !== "cost",
    sum = (k) => rows.reduce((n, p) => n + Number(p[k] || 0), 0),
    unknown = sum("unknown_qty");
  h.innerHTML = `<div class="finstats">${finTile("عدد القطع الحالية", num(sum("qty")))}${sale ? finTile("القيمة البيعية المحتملة", finMoney(sum("sale_value"))) : ""}${cost ? finTile("قيمة الجزء المعلوم بالتكلفة", finMoney(sum("cost_value")), "لا تشمل تكلفة الكميات غير المقيمة") + finTile("كمية غير مقيمة", num(unknown)) + finTile("كمية بأساس تقديري", num(sum("estimated_qty"))) + finTile("مجمل الربح المحتمل", unknown > 0 ? "غير مكتمل" : finMoney(sum("sale_value") - sum("cost_value")), "قبل الخصومات والهدايا والشحن والمصروفات") : ""}</div>${finTable(
    [
      "الكود",
      "المنتج والحجم",
      ...(VAL.group ? [] : ["المكان"]),
      "الرصيد",
      ...(sale ? ["سعر البيع", "القيمة البيعية"] : []),
      ...(cost
        ? [
            "تكلفة الوحدة للجزء المعلوم",
            "قيمة التكلفة المعلومة",
            "غير مقيم",
            "تقديري",
          ]
        : []),
    ],
    rows.map((p) => [
      esc(p.code),
      esc(p.name + " " + (p.size_label || "")),
      ...(VAL.group ? [] : [esc(p.location_name)]),
      num(p.qty),
      ...(sale ? [finMoney(p.price), finMoney(p.sale_value)] : []),
      ...(cost
        ? [
            p.known_unit_cost == null
              ? "غير مسجلة"
              : finMoney(p.known_unit_cost),
            finMoney(p.cost_value),
            num(p.unknown_qty),
            num(p.estimated_qty),
          ]
        : []),
    ]),
  )}<p class="muted">رصيد حالي وقت التحديث ${esc(wfAt(VAL.data.generated_at))}، وليس رصيد نهاية فترة سابقة.</p>`;
  exportMount(h, () => valuationSheets(rows));
}
function valuationSheets(rows) {
  return [
    {
      name: "تقييم المخزون",
      rows: [
        [
          "الكود",
          "المنتج",
          "الحجم",
          "المكان",
          "الرصيد",
          "سعر البيع",
          "القيمة البيعية",
          ...(VAL.mode !== "sale"
            ? [
                "تكلفة الوحدة المعلومة",
                "قيمة التكلفة المعلومة",
                "كمية غير مقيمة",
                "كمية تقديرية",
              ]
            : []),
        ],
        ...rows.map((p) => [
          p.code,
          p.name,
          p.size_label,
          p.location_name,
          Number(p.qty),
          Number(p.price),
          Number(p.sale_value),
          ...(VAL.mode !== "sale"
            ? [
                p.known_unit_cost == null ? null : Number(p.known_unit_cost),
                Number(p.cost_value),
                Number(p.unknown_qty),
                Number(p.estimated_qty),
              ]
            : []),
        ]),
      ],
    },
  ];
}
