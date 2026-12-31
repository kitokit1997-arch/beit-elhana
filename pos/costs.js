/* Confidential product cost cards and inventory valuation. */
const CST = {
  data: null,
  q: "",
  category: "",
  supplier: "",
  status: "",
  copy: null,
};
const COST_UNITS = {
  unit: "وحدة / عبوة",
  g: "جرام",
  kg: "كيلو",
  ml: "ملليلتر",
  l: "لتر",
};
const COST_STATUS = {
  approved: "معتمدة",
  estimated: "تقديرية",
  incomplete: "ناقصة",
};
const COST_KIND = {
  contents: "الخامة / المحتوى",
  container: "العبوة",
  lid: "الغطاء والإغلاق",
  label: "الاستيكر والمطبوعات",
  packing: "تغليف المنتج",
  labor: "تعبئة وتجهيز",
  inbound: "نقل المشتريات",
  other: "بند إضافي",
};
const costFactor = (u) => (["kg", "l"].includes(u) ? 1000 : 1);
function costCalc(lines) {
  let n = 0;
  for (const l of lines) {
    if (l.price === "" || l.price == null) return null;
    const q = Number(l.qty),
      per = Number(l.purchase_qty),
      price = Number(l.price),
      loss = Number(l.loss_pct || 0);
    const family = (u) =>
      ["g", "kg"].includes(u)
        ? "mass"
        : ["ml", "l"].includes(u)
          ? "volume"
          : u === "unit"
            ? "count"
            : null;
    if (
      !family(l.qty_unit) ||
      family(l.qty_unit) !== family(l.purchase_unit) ||
      ![q, per, price, loss].every(Number.isFinite) ||
      !(q > 0 && per > 0 && price >= 0 && loss >= 0 && loss < 100)
    )
      return null;
    n +=
      (((q * costFactor(l.qty_unit)) / (per * costFactor(l.purchase_unit))) *
        price) /
      (1 - loss / 100);
  }
  return Math.round(n * 1e6) / 1e6;
}
function costProduct(p) {
  if (!p.bundle) return p.cost?.id ? p.cost : null;
  const parts = p.bundle_parts || [];
  let total = 0;
  for (const x of parts) {
    const part = CST.data.products.find((p) => p.id === x.product_id),
      c = part?.cost;
    if (c?.total == null) return { status: "incomplete", total: null };
    total += Number(c.total) * x.qty;
  }
  return {
    status: parts.length ? "estimated" : "incomplete",
    total: parts.length ? total : null,
    bundle: true,
  };
}
async function vCosts() {
  const h = $("#main");
  h.innerHTML = `<div class="row pghead"><h2 class="sp">تكاليف المنتجات والمخزون</h2><button class="chip" id="costrefresh">تحديث</button>${canEdit("costs") ? '<button class="chip" id="costmaterials">مكونات مشتركة</button><button class="chip" id="costimport">استيراد تكاليف</button><button class="btn" id="costreceive">توريد بتكلفة فعلية</button>' : ""}</div><p class="muted">بطاقة تكلفة لكل حجم وعبوة. اعتماد بطاقة جديدة لا يعيد تقييم الرصيد الحالي ولا يغيّر تكلفة المبيعات السابقة. التوريد بسعر غير مسجل يعتمد البطاقة كتقدير فقط، ويظهر ذلك في الأرباح.</p><div id="costfilters"></div><div id="costcatalog">جاري التحميل...</div>`;
  $("#costrefresh").onclick = vCosts;
  if ($("#costmaterials")) $("#costmaterials").onclick = () => costMaterials();
  if ($("#costimport")) $("#costimport").onclick = costImport;
  if ($("#costreceive")) $("#costreceive").onclick = costReceive;
  const list = $("#costcatalog");
  try {
    CST.data = await wfRpc("app_cost_catalog");
    if (!list.isConnected) return;
    costFilters();
    costDraw();
    exportMount(h, () => costSheets());
  } catch (e) {
    wfError(list, e);
  }
}
function costFiltered() {
  const q = norm(CST.q);
  return CST.data.products.filter((p) => {
    const c = costProduct(p);
    return (
      (!q || norm([p.code, p.name, p.size_label].join(" ")).includes(q)) &&
      (!CST.category || p.category === CST.category) &&
      (!CST.supplier ||
        p.cost?.supplier_id === CST.supplier ||
        CST.data.supplier_items.some(
          (i) => i.product_id === p.id && i.supplier_id === CST.supplier,
        )) &&
      (!CST.status ||
        (CST.status === "missing"
          ? !c || c.total == null
          : c?.status === CST.status))
    );
  });
}
function costFilters() {
  const h = $("#costfilters");
  h.innerHTML = `<div class="row finfilters"><input type="search" id="costq" placeholder="اسم المنتج أو كوده" value="${esc(CST.q)}"><select id="costcat"><option value="">كل الأقسام</option>${[...new Set(CST.data.products.map((p) => p.category).filter(Boolean))].map((x) => `<option ${x === CST.category ? "selected" : ""}>${esc(x)}</option>`).join("")}</select><select id="costsup">${wfOpts(CST.data.suppliers, CST.supplier, "كل الموردين")}</select><select id="coststatus"><option value="">كل المنتجات — تشمل الموقوفة والقديمة</option><option value="missing">ناقص / بدون تكلفة</option>${Object.entries(
    COST_STATUS,
  )
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join("")}</select></div>`;
  $("#coststatus").value = CST.status;
  for (const [id, key] of [
    ["costq", "q"],
    ["costcat", "category"],
    ["costsup", "supplier"],
    ["coststatus", "status"],
  ])
    $("#" + id).oninput = (e) => {
      CST[key] = e.target.value;
      costDraw();
    };
}
function costDraw() {
  const list = $("#costcatalog"),
    rows = costFiltered();
  list.innerHTML =
    `<p>${num(rows.length)} منتج · كل الأسعار تكلفة الوحدة النهائية</p>` +
    finTable(
      [
        "المنتج",
        "الحجم",
        "المورد",
        "سعر البيع",
        "تكلفة البطاقة",
        "فرق البيع والتكلفة",
        "الهامش من سعر البيع",
        "الحالة",
        "التفاصيل",
      ],
      rows.map((p) => {
        const c = costProduct(p),
          price = Number(p.price),
          cost = c?.total == null ? null : Number(c.total);
        return [
          `${esc(p.code)} · ${esc(p.name)}${p.active ? "" : " <small>(موقوف)</small>"}`,
          esc(p.size_label || ""),
          esc(
            CST.data.suppliers.find((s) => s.id === p.cost?.supplier_id)
              ?.name || "—",
          ),
          finMoney(price),
          cost == null ? "غير مكتملة" : finMoney(cost),
          cost == null ? "—" : finMoney(price - cost),
          cost == null || !(price > 0)
            ? "—"
            : num((((price - cost) / price) * 100).toFixed(1)) + "%",
          esc(COST_STATUS[c?.status] || "بدون تكلفة") +
            (p.bundle ? " · عرض بمكوناته" : ""),
          `<button class="chip" data-cost="${esc(p.id)}">${canEdit("costs") && !p.bundle ? "عرض / تعديل" : "عرض"}</button>`,
        ];
      }),
    );
  list
    .querySelectorAll("[data-cost]")
    .forEach((b) => (b.onclick = () => costCard(b.dataset.cost)));
}
function costSheets() {
  const rows = costFiltered();
  return [
    {
      name: "تكاليف المنتجات",
      rows: [
        [
          "الكود",
          "المنتج",
          "الحجم",
          "سعر البيع",
          "تكلفة الوحدة",
          "الحالة",
          "من تاريخ",
          "المورد",
        ],
        ...rows.map((p) => {
          const c = costProduct(p);
          return [
            p.code,
            p.name,
            p.size_label,
            Number(p.price),
            c?.total == null ? "" : Number(c.total),
            COST_STATUS[c?.status] || "ناقصة",
            p.cost?.effective_at,
            CST.data.suppliers.find((s) => s.id === p.cost?.supplier_id)
              ?.name || "",
          ];
        }),
      ],
    },
    {
      name: "تفاصيل مكونات التكلفة",
      rows: [
        [
          "كود المنتج",
          "البند",
          "اسم البند",
          "كمية مستخدمة",
          "وحدة الاستخدام",
          "كمية الشراء",
          "وحدة الشراء",
          "سعر كمية الشراء",
          "فاقد %",
        ],
        ...rows.flatMap((p) =>
          (p.cost?.lines || []).map((l) => [
            p.code,
            l.kind,
            l.name,
            Number(l.qty),
            l.qty_unit,
            Number(l.purchase_qty),
            l.purchase_unit,
            l.price == null ? "" : Number(l.price),
            Number(l.loss_pct || 0),
          ]),
        ),
      ],
    },
  ];
}
function costDefaultLine() {
  return {
    kind: "contents",
    name: "المحتوى",
    qty: 1,
    qty_unit: "unit",
    purchase_qty: 1,
    purchase_unit: "unit",
    price: "",
    loss_pct: 0,
  };
}
async function costCard(id) {
  const p = CST.data.products.find((p) => p.id === id);
  if (!p) return;
  if (p.bundle) {
    ppSheetOpen(
      "تكلفة العرض",
      `<h2>${esc(p.name)}</h2><p>تكلفة العرض من مكوناته الفعلية، حسب متوسط المخزون وقت البيع. البطاقة التالية للمعاينة بالتكاليف الحالية.</p>${finTable(
        ["المكون", "العدد", "تكلفة البطاقة"],
        (p.bundle_parts || []).map((x) => {
          const part = CST.data.products.find((p) => p.id === x.product_id);
          return [
            esc(part?.name || ""),
            num(x.qty),
            part?.cost?.total == null
              ? "ناقصة"
              : finMoney(Number(part.cost.total) * x.qty),
          ];
        }),
      )}<button class="btn ghost" data-x>رجوع</button>`,
    );
    return;
  }
  const editable = canEdit("costs"),
    d = {
      mode: p.cost?.mode || "recipe",
      status: p.cost?.status || "approved",
      supplier_id: p.cost?.supplier_id || "",
      effective_at: cairoDay(0),
      note: "",
      lines: structuredClone(p.cost?.lines || [costDefaultLine()]),
    };
  let req = uid();
  ppSheetOpen(
    "بطاقة تكلفة المنتج",
    `<h2>${esc(p.code)} · ${esc(p.name)} ${esc(p.size_label || "")}</h2><div class="pp-form"><label>المورد<select id="cpsup">${wfOpts(CST.data.suppliers, d.supplier_id, "بدون مورد محدد")}</select></label><label>الطريقة<select id="cpmode"><option value="recipe">خامة وتعبئة — بنود مفصلة</option><option value="ready">منتج جاهز من المورد — أضف فقط غير المشمول</option></select></label><label>حالة التكلفة<select id="cpstatus">${Object.entries(
      COST_STATUS,
    )
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join(
        "",
      )}</select></label><label>سارية من يوم<input id="cpday" type="date" value="${cairoDay(0)}"></label></div><p class="muted">الجرام والكيلو متوافقان، والملليلتر واللتر متوافقان. لا تحويل تلقائي بين الوزن والحجم. الفاقد الطبيعي يزيد كمية الخامة المطلوبة؛ الهالك غير الطبيعي يسجل كحركة مخزون منفصلة.</p><div id="cplines"></div>${editable ? '<button class="chip" id="cpadd">إضافة بند</button><button class="chip" id="cpcopy">نسخ البنود</button><button class="chip" id="cppaste">لصق بنود من بطاقة أخرى</button>' : ""}<label>بيان الاعتماد<textarea id="cpnote" maxlength="1000"></textarea></label><p id="cptotal"></p><div id="cpbalances"></div><button class="chip" id="cphistory">سجل التكاليف والتقييم</button>${editable ? ppButtons("حفظ إصدار جديد للتكلفة") : '<button class="btn ghost" data-x>إغلاق</button>'}`,
  );
  $("#cpmode").value = d.mode;
  $("#cpstatus").value = d.status;
  const host = $("#cplines");
  const total = () => {
    const v = costCalc(d.lines);
    $("#cptotal").textContent =
      "التكلفة السابقة: " +
      (p.cost?.total == null ? "غير مكتملة" : money2(p.cost.total)) +
      " · التكلفة الجديدة: " +
      (v == null ? "ناقصة — لن تُعامل بصفر" : money2(v));
  };
  const draw = () => {
    host.innerHTML = d.lines
      .map(
        (l, i) =>
          `<section class="cost-component"><div class="row"><b class="sp">بند ${num(i + 1)}</b>${editable ? `<button class="chip" data-del="${i}">حذف</button>` : ""}</div><div class="pp-form"><label>نوع التكلفة<select data-k="kind" data-i="${i}">${Object.entries(
            COST_KIND,
          )
            .map(
              ([k, v]) =>
                `<option value="${k}" ${l.kind === k ? "selected" : ""}>${v}</option>`,
            )
            .join(
              "",
            )}</select></label><label>مكون محفوظ<select data-material="${i}"><option value="">اختيار أو كتابة يدويًا</option>${CST.data.materials
            .filter((m) => m.active)
            .map((m) => `<option value="${m.id}">${esc(m.name)}</option>`)
            .join(
              "",
            )}</select></label><label>اسم البند<input data-k="name" data-i="${i}" value="${esc(l.name)}"></label><label>كمية الاستخدام<input data-k="qty" data-i="${i}" type="number" min="0.000001" step="any" value="${l.qty}"></label><label>وحدة الاستخدام<select data-k="qty_unit" data-i="${i}">${Object.entries(
            COST_UNITS,
          )
            .map(
              ([k, v]) =>
                `<option value="${k}" ${l.qty_unit === k ? "selected" : ""}>${v}</option>`,
            )
            .join(
              "",
            )}</select></label><label>كمية الشراء<input data-k="purchase_qty" data-i="${i}" type="number" min="0.000001" step="any" value="${l.purchase_qty}"></label><label>وحدة الشراء<select data-k="purchase_unit" data-i="${i}">${Object.entries(
            COST_UNITS,
          )
            .map(
              ([k, v]) =>
                `<option value="${k}" ${l.purchase_unit === k ? "selected" : ""}>${v}</option>`,
            )
            .join(
              "",
            )}</select></label><label>سعر كمية الشراء<input data-k="price" data-i="${i}" type="number" min="0" step="any" value="${l.price ?? ""}" placeholder="فارغ = تكلفة ناقصة"></label><label>فاقد طبيعي %<input data-k="loss_pct" data-i="${i}" type="number" min="0" max="99" step="0.01" value="${l.loss_pct || 0}"></label></div></section>`,
      )
      .join("");
    host.querySelectorAll("[data-k]").forEach((e) => {
      e.disabled = !editable;
      e.oninput = () => {
        d.lines[Number(e.dataset.i)][e.dataset.k] = e.value;
        req = uid();
        total();
      };
    });
    host.querySelectorAll("[data-del]").forEach(
      (b) =>
        (b.onclick = () => {
          d.lines.splice(Number(b.dataset.del), 1);
          req = uid();
          draw();
        }),
    );
    host.querySelectorAll("[data-material]").forEach((e) => {
      e.disabled = !editable;
      e.onchange = () => {
        const m = CST.data.materials.find((m) => m.id === e.value);
        if (!m) return;
        Object.assign(d.lines[Number(e.dataset.material)], {
          material_id: m.id,
          name: m.name,
          price: m.price,
          purchase_qty: m.purchase_qty,
          purchase_unit: m.unit,
          qty_unit: m.unit,
        });
        req = uid();
        draw();
      };
    });
    total();
  };
  draw();
  for (const [id, key] of [
    ["cpsup", "supplier_id"],
    ["cpmode", "mode"],
    ["cpstatus", "status"],
    ["cpday", "effective_at"],
    ["cpnote", "note"],
  ]) {
    $("#" + id).disabled = !editable;
    $("#" + id).oninput = (e) => {
      d[key] = e.target.value;
      req = uid();
    };
  }
  if (editable) {
    $("#cpadd").onclick = () => {
      d.lines.push(costDefaultLine());
      req = uid();
      draw();
    };
    $("#cpcopy").onclick = () => {
      CST.copy = structuredClone(d.lines);
      toast("اتنسخت البنود؛ افتح بطاقة المنتج الآخر والصق ثم راجع واحفظ");
    };
    $("#cppaste").onclick = () => {
      if (!CST.copy) return toast("انسخ بنود بطاقة أولًا", true);
      d.lines = structuredClone(CST.copy);
      req = uid();
      draw();
    };
    ppBusy($("#ppok"), async () => {
      await wfRpc("app_cost_save", {
        p_product: id,
        p: { ...d, effective_at: ppInstant(d.effective_at, "00:00") },
        p_request: req,
      });
      closeSheet();
      toast("اتحفظ إصدار التكلفة؛ رصيد المخزون والبيع القديم لم يعاد تقييمهما");
      await vCosts();
    });
  }
  const balances = CST.data.balances.filter((b) => b.product_id === id);
  $("#cpbalances").innerHTML =
    "<h3>تقييم الرصيد الحالي</h3>" +
    finTable(
      [
        "المكان",
        "العدد",
        "الكمية معلومة التكلفة",
        "قيمة الجزء المعلوم",
        "أساس الوحدة",
        "اعتماد",
      ],
      balances.map((b) => [
        esc(b.location_name),
        num(b.qty),
        num(b.known_qty),
        finMoney(b.value),
        b.unit_cost == null ? "ناقص" : finMoney(b.unit_cost),
        canDel("costs")
          ? `<button class="chip" data-opening="${esc(b.location_id)}">اعتماد / تسوية الرصيد</button>`
          : "—",
      ]),
    );
  $("#cpbalances")
    .querySelectorAll("[data-opening]")
    .forEach((b) => (b.onclick = () => costOpening(p, b.dataset.opening)));
  $("#cphistory").onclick = () => costHistory(p);
}
function costOpening(p, loc) {
  const b = CST.data.balances.find(
      (b) => b.location_id === loc && b.product_id === p.id,
    ),
    req = uid();
  ppSheetOpen(
    "اعتماد تكلفة الرصيد",
    `<h2>اعتماد رصيد ${esc(p.name)}</h2><p>${esc(b.location_name)} · الرصيد الحالي ${num(b.qty)}. التقييم يخص الرصيد الموجود الآن فقط؛ المبيعات السابقة تظل على أساسها المحفوظ. راجع فاتورة التوريد أو قيمة الرصيد الافتتاحي.</p><label>تكلفة الوحدة النهائية<input id="openingcost" type="number" min="0" step="any" value="${p.cost?.total ?? ""}"></label><label class="row"><input id="openingestimate" type="checkbox">القيمة تقديرية ولم تُراجع على مستند</label><label>السبب / مرجع الاعتماد<textarea id="openingreason"></textarea></label>${ppButtons("اعتماد قيمة الرصيد الحالي")}`,
  );
  ppBusy($("#ppok"), async () => {
    const raw = $("#openingcost").value;
    if (raw === "")
      throw new Error("أدخل تكلفة الوحدة؛ الصفر يحتاج اعتمادًا صريحًا");
    await wfRpc("app_cost_opening", {
      p_location: loc,
      p_product: p.id,
      p_unit_cost: Number(raw),
      p_estimated: $("#openingestimate").checked,
      p_reason: $("#openingreason").value,
      p_request: req,
    });
    closeSheet();
    toast("اتسجل تقييم الرصيد بسجل مستقل");
    vCosts();
  });
}
async function costHistory(p) {
  ppSheetOpen(
    "سجل التكلفة",
    `<h2>سجل ${esc(p.name)}</h2><div id="costhistory">جاري التحميل...</div><button class="btn ghost" data-x>إغلاق</button>`,
  );
  const h = $("#costhistory");
  try {
    const d = await wfRpc("app_cost_history", { p_product: p.id });
    if (!h.isConnected) return;
    h.innerHTML =
      finTable(
        ["سريان التكلفة", "الحالة", "الوحدة", "المعتمد", "البيان"],
        d.versions.map((v) => [
          esc(wfAt(v.effective_at)),
          esc(COST_STATUS[v.status]),
          v.total == null ? "ناقصة" : finMoney(v.total),
          esc(v.actor),
          esc(v.note || ""),
        ]),
      ) +
      "<h3>اعتمادات الرصيد</h3>" +
      finTable(
        ["الوقت", "العملية", "المسؤول", "السبب"],
        d.audit.map((a) => [
          esc(wfAt(a.created_at)),
          esc(a.action),
          esc(a.actor_name),
          esc(a.reason || ""),
        ]),
      );
    exportMount(h, () => [
      {
        name: "تاريخ التكلفة",
        rows: [
          ["السريان", "الحالة", "التكلفة", "المسؤول", "البيان"],
          ...d.versions.map((v) => [
            wfAt(v.effective_at),
            COST_STATUS[v.status],
            v.total,
            v.actor,
            v.note,
          ]),
        ],
      },
    ]);
  } catch (e) {
    wfError(h, e);
  }
}
async function costMaterials(edit = null) {
  ppSheetOpen(
    "مكونات التكلفة المشتركة",
    `<h2>مكونات مشتركة للعبوات والاستيكر والخامات</h2><p>اختيار المكون ينسخ سعره في البطاقة. تعديل سعره هنا لا يغيّر البطاقات المعتمدة أو المبيعات القديمة تلقائيًا.</p><div id="costmateriallist">${finTable(
      ["المكون", "الوحدة", "كمية الشراء", "السعر", ""],
      CST.data.materials.map((m) => [
        esc(m.name),
        esc(COST_UNITS[m.unit]),
        num(m.purchase_qty),
        finMoney(m.price),
        `<button class="chip" data-material="${m.id}">تعديل</button>`,
      ]),
    )}</div><h3>إضافة مكون</h3><label>الاسم<input id="matname"></label><label>المورد<select id="matsup">${wfOpts(CST.data.suppliers, null, "بدون مورد")}</select></label><label>الوحدة<select id="matunit">${Object.entries(
      COST_UNITS,
    )
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join(
        "",
      )}</select></label><label>كمية الشراء<input id="matqty" type="number" min="0.000001" value="1" step="any"></label><label>سعر الكمية<input id="matprice" type="number" min="0" step="any"></label>${ppButtons("حفظ المكون")}`,
  );
  document
    .querySelectorAll("[data-material]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          costMaterials(
            CST.data.materials.find((m) => m.id === b.dataset.material),
          )),
    );
  if (edit) {
    $("#matname").value = edit.name;
    $("#matsup").value = edit.supplier_id || "";
    $("#matunit").value = edit.unit;
    $("#matqty").value = edit.purchase_qty;
    $("#matprice").value = edit.price;
  }
  ppBusy($("#ppok"), async () => {
    if ($("#matprice").value === "") throw new Error("أدخل السعر");
    await wfRpc("app_cost_material_save", {
      p: {
        id: edit?.id,
        name: $("#matname").value,
        supplier_id: $("#matsup").value,
        unit: $("#matunit").value,
        purchase_qty: Number($("#matqty").value),
        price: Number($("#matprice").value),
      },
    });
    closeSheet();
    await vCosts();
    costMaterials();
  });
}
function costReceive(){
 const lines=new Map(),prices=new Map(),weights=new Map(),shares=new Map(),st={lines,q:'',cat:''},req=uid();let context={expenses:[],people:[]},previewSig='';
 ppSheetOpen('استلام شحنة مورد بتكلفتها',`<h2>استلام شحنة المورد</h2><p>أدخل سعر شراء المنتج المستلم قبل نقل هذه الشحنة. النقل يتوزع مرة واحدة داخل قيمة المخزون. وقت الموظف في الاستلام يذهب لخدمة المخزن.</p><div class="pp-form"><label>المخزن<select id="crloc">${wfOpts(openLocs(),S.loc)}</select></label><label>المورد<select id="crsupplier">${wfOpts(CST.data.suppliers,null,'بدون مورد')}</select></label><label>تكلفة نقل الشحنة<input id="crfreight" type="number" min="0" step="0.01" value="0"></label><label>توزيع النقل<select id="crmethod"><option value="value">بنسبة قيمة المشتريات</option><option value="quantity">حسب عدد القطع المتقاربة</option><option value="weight">حسب وزن الوحدات بالكجم</option><option value="manual">توزيع يدوي</option></select></label></div><label>ربط بمصروف نقل مسجل سابقًا<select id="crexpense"><option value="">لم يسجل سابقًا</option></select></label><label>الموظف الذي استلم الشحنة — لتسجيل وقته<select id="crreceiver"><option value="">بدون تكليف وقت الآن</option></select></label><div id="crchosen"></div><div id="crcatalog"></div><label>ملاحظات / مرجع فاتورة المورد<textarea id="crnote"></textarea></label><button class="chip" id="crpreview">معاينة توزيع التكلفة</button><div id="crpreviewbox"></div>${ppButtons('تأكيد الاستلام والتكلفة')}`);
 const draw=()=>{$('#crchosen').innerHTML=[...lines].map(([id,q])=>{const p=CST.data.products.find(p=>p.id===id);return `<div class="row cost-receive-line"><span class="sp">${esc(p.name)} ${esc(p.size_label||'')}</span><label>الكمية<input type="number" min="1" data-crqty="${id}" value="${q}"></label><label>شراء الوحدة قبل نقل الشحنة<input type="number" min="0" step="any" data-crcost="${id}" value="${prices.get(id)??''}"></label><label ${$('#crmethod').value!=='weight'?'hidden':''}>وزن الوحدة كجم<input type="number" min="0.000001" step="any" data-crweight="${id}" value="${weights.get(id)??''}"></label><label ${$('#crmethod').value!=='manual'?'hidden':''}>نصيب النقل<input type="number" min="0" step="0.01" data-crshare="${id}" value="${shares.get(id)??''}"></label><button class="chip" data-crdel="${id}">حذف</button></div>`}).join('');for(const [attr,map]of[['crqty',lines],['crcost',prices],['crweight',weights],['crshare',shares]])$('#crchosen').querySelectorAll('[data-'+attr+']').forEach(e=>e.oninput=()=>{map.set(e.dataset[attr],attr==='crqty'?Number(e.value):e.value);previewSig=''});$('#crchosen').querySelectorAll('[data-crdel]').forEach(b=>b.onclick=()=>{lines.delete(b.dataset.crdel);previewSig='';draw()})};
 prodList($('#crcatalog'),{st,pool:()=>CST.data.products.filter(p=>p.active&&!p.bundle),showQty:false,stickyTop:false,onPick:p=>{lines.set(p.id,(lines.get(p.id)||0)+1);if(!prices.has(p.id))prices.set(p.id,'');previewSig='';draw()}});
 const payload=()=>{if(!lines.size)throw new Error('اختر أصناف التوريد');return [...lines].map(([product_id,qty])=>{const raw=prices.get(product_id);if(raw==null||raw===''||!Number.isInteger(qty)||qty<=0)throw new Error('كل صنف يحتاج كمية وسعر شراء فعلي');return{product_id,qty,unit_cost:Number(raw),unit_weight:weights.get(product_id)==null||weights.get(product_id)===''?null:Number(weights.get(product_id)),freight_share:shares.get(product_id)==null||shares.get(product_id)===''?null:Number(shares.get(product_id))}})};
 const signature=items=>JSON.stringify([items,$('#crfreight').value,$('#crmethod').value]);
 const preview=async()=>{const items=payload(),sig=signature(items),rows=await wfRpc('app_cost_freight_preview',{p_lines:items,p_freight:Number($('#crfreight').value),p_method:$('#crmethod').value});if(!$('#crpreviewbox'))return;$('#crpreviewbox').innerHTML=finTable(['المنتج','العدد','شراء الوحدة','نصيب النقل','الوحدة بعد النقل'],rows.map(x=>[esc(S.byId.get(x.product_id)?.name||x.product_id),num(x.qty),finMoney(x.purchase_unit_cost),finMoney(x.freight_share),finMoney(x.unit_cost)]))+`<p>إجمالي الشحنة بعد النقل: ${finMoney(rows.reduce((n,x)=>n+Number(x.unit_cost)*Number(x.qty),0))}</p>`;if(sig===signature(payload()))previewSig=sig;return rows};
 $('#crpreview').onclick=async()=>{try{await preview()}catch(e){toast(e.message,true)}};$('#crmethod').onchange=()=>{previewSig='';draw()};$('#crfreight').oninput=()=>{previewSig=''};
 const loadContext=async()=>{const el=$('#crexpense'),receiver=$('#crreceiver'),loc=$('#crloc').value;try{const d=await wfRpc('app_cost_receipt_context',{p_location:loc});if(!el.isConnected||$('#crloc').value!==loc)return;context=d;el.innerHTML='<option value="">لم يسجل سابقًا</option>'+d.expenses.map(e=>`<option value="${e.id}">${esc(e.details||'مصروف')} · ${money2(e.amount)} · ${esc(e.expense_date)}</option>`).join('');receiver.innerHTML='<option value="">بدون تكليف وقت الآن</option>'+wfOpts(d.people,S.me.user_id);receiver.value=d.people.some(p=>p.id===S.me.user_id)?S.me.user_id:''}catch(e){if(el.isConnected)toast(e.message,true)}};$('#crloc').onchange=()=>{previewSig='';loadContext()};$('#crexpense').onchange=()=>{const e=context.expenses.find(e=>e.id===$('#crexpense').value);if(e){$('#crfreight').value=e.amount;previewSig=''}};loadContext();
 ppBusy($('#ppok'),async()=>{const items=payload();if(previewSig!==signature(items)){await preview();throw new Error('راجع توزيع التكلفة الظاهر ثم اضغط تأكيد الاستلام مرة أخرى')}const result=await wfRpc('app_cost_receive_v3',{p_location:$('#crloc').value,p_supplier:$('#crsupplier').value||null,p_lines:items,p_freight:Number($('#crfreight').value),p_method:$('#crmethod').value,p_note:$('#crnote').value,p_request:req,p_freight_expense:$('#crexpense').value||null,p_receiver:$('#crreceiver').value||null});closeSheet();toast('اتسجلت الشحنة والتكلفة'+(result.work_task_id?' وتكليف وقت الاستلام':''));await wfRefreshStock();if(S.view==='costs')vCosts();else render()});
}

const COST_IMPORT_HEADERS = [
  "كود المنتج",
  "البند",
  "اسم البند",
  "كمية مستخدمة",
  "وحدة الاستخدام",
  "كمية الشراء",
  "وحدة الشراء",
  "سعر كمية الشراء",
  "فاقد %",
];
async function costReadWorkbook(file) {
  if (file.size > 15 * 1024 * 1024)
    throw new Error("الملف أكبر من 15 ميجابايت؛ قسمه إلى ملفات أصغر");
  if (/\.csv$/i.test(file.name)) {
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const rows = [];
    let row = [],
      cell = "",
      quote = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quote && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quote = !quote;
      } else if (!quote && (c === "," || c === ";" || c === "\n")) {
        row.push(cell.replace(/\r$/, ""));
        cell = "";
        if (c === "\n") {
          rows.push(row);
          row = [];
        }
      } else cell += c;
    }
    row.push(cell.replace(/\r$/, ""));
    if (row.some((x) => x !== "")) rows.push(row);
    if (quote) throw new Error("علامات الاقتباس في CSV غير مكتملة");
    return rows;
  }
  if (!/\.xlsx$/i.test(file.name))
    throw new Error("اختر ملف Excel .xlsx أو CSV");
  const bytes = new Uint8Array(await file.arrayBuffer()),
    v = new DataView(bytes.buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error("ملف Excel غير صالح");
  const count = v.getUint16(end + 10, true);
  let pos = v.getUint32(end + 16, true),
    total = 0;
  const entries = new Map();
  if (count > 500) throw new Error("ملف Excel معقد جدًا؛ استخدم قالب التكاليف");
  for (let i = 0; i < count; i++) {
    if (pos + 46 > bytes.length || v.getUint32(pos, true) !== 0x02014b50)
      throw new Error("فهرس Excel غير صالح");
    const method = v.getUint16(pos + 10, true),
      size = v.getUint32(pos + 20, true),
      unpacked = v.getUint32(pos + 24, true),
      nl = v.getUint16(pos + 28, true),
      extra = v.getUint16(pos + 30, true),
      comment = v.getUint16(pos + 32, true),
      offset = v.getUint32(pos + 42, true);
    const name = new TextDecoder().decode(bytes.slice(pos + 46, pos + 46 + nl));
    total += unpacked;
    if (total > 40 * 1024 * 1024 || unpacked > 20 * 1024 * 1024)
      throw new Error("حجم محتوى Excel كبير جدًا");
    entries.set(name, { method, size, offset });
    pos += 46 + nl + extra + comment;
  }
  const read = async (name) => {
    const e = entries.get(name);
    if (!e) return "";
    const o = e.offset;
    if (o + 30 > bytes.length || v.getUint32(o, true) !== 0x04034b50)
      throw new Error("محتوى Excel غير صالح");
    const start =
      o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true);
    if (start + e.size > bytes.length) throw new Error("ملف Excel ناقص");
    let b = bytes.slice(start, start + e.size);
    if (e.method === 8) {
      try {
        b = new Uint8Array(
          await new Response(
            new Blob([b])
              .stream()
              .pipeThrough(new DecompressionStream("deflate-raw")),
          ).arrayBuffer(),
        );
      } catch (e) {
        throw new Error(
          "المتصفح لا يدعم ضغط هذا الملف؛ احفظه CSV أو استخدم القالب المصدّر",
        );
      }
    } else if (e.method !== 0) throw new Error("ضغط Excel غير مدعوم");
    if (b.length > 20 * 1024 * 1024) throw new Error("محتوى Excel كبير جدًا");
    return new TextDecoder().decode(b);
  };
  const xml = (text) => {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("ملف XML غير مدعوم");
    const d = new DOMParser().parseFromString(text, "application/xml");
    if (d.querySelector("parsererror"))
      throw new Error("XML غير صالح في Excel");
    return d;
  };
  const shared = await read("xl/sharedStrings.xml");
  const strings = shared
    ? [...xml(shared).getElementsByTagName("si")].map((e) =>
        [...e.getElementsByTagName("t")].map((t) => t.textContent).join(""),
      )
    : [];
  let sheet = "xl/worksheets/sheet1.xml";
  const wb = await read("xl/workbook.xml"),
    rels = await read("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const first = xml(wb).getElementsByTagName("sheet")[0],
      rid = first?.getAttribute("r:id");
    const link = [...xml(rels).getElementsByTagName("Relationship")].find(
      (e) => e.getAttribute("Id") === rid,
    );
    if (link) {
      let target = link.getAttribute("Target");
      if (
        link.getAttribute("TargetMode") === "External" ||
        !target ||
        target.includes("..") ||
        /^https?:/i.test(target)
      )
        throw new Error("رابط خارجي غير مسموح في Excel");
      sheet = target.startsWith("/") ? target.slice(1) : "xl/" + target;
    }
  }
  const text = await read(sheet);
  if (!text) throw new Error("لم أجد ورقة البيانات الأولى");
  const doc = xml(text),
    rows = [];
  for (const r of doc.getElementsByTagName("row")) {
    const row = [];
    for (const c of r.getElementsByTagName("c")) {
      if (c.getElementsByTagName("f").length)
        throw new Error(
          "حوّل المعادلات إلى قيم قبل الاستيراد، حتى لا نعتمد نتائج قديمة",
        );
      const ref = c.getAttribute("r") || "A1",
        letters = ref.replace(/[0-9]/g, "");
      let ci = 0;
      for (const ch of letters) ci = ci * 26 + ch.charCodeAt(0) - 64;
      ci--;
      const type = c.getAttribute("t"),
        raw = c.getElementsByTagName("v")[0]?.textContent || "";
      row[ci] =
        type === "s"
          ? strings[Number(raw)] || ""
          : type === "inlineStr"
            ? [...c.getElementsByTagName("t")]
                .map((t) => t.textContent)
                .join("")
            : raw;
    }
    rows.push(row);
  }
  return rows;
}
async function costImport() {
  let proposed = [];
  const req = uid();
  ppSheetOpen(
    "استيراد تكاليف المنتجات",
    `<h2>استيراد Excel / CSV</h2><p>صف لكل بند تكلفة، ويمكن تكرار كود المنتج لبنوده المختلفة. الوحدات المقبولة: unit وg وkg وml وl. السعر الفارغ يُسجل كتكلفة ناقصة. التعديل ينشئ إصدارًا جديدًا ولا يغيّر تقييم الرصيد الحالي تلقائيًا.</p><button class="chip" id="costtemplate">تنزيل قالب Excel</button><input id="costfile" type="file" accept=".xlsx,.csv"><div id="costpreview"></div>${ppButtons("اعتماد المنتجات المعروضة")}`,
  );
  $("#costtemplate").onclick = () =>
    exDownload(
      exWorkbook([
        {
          name: "تفاصيل مكونات التكلفة",
          rows: [
            COST_IMPORT_HEADERS,
            ...costFiltered()
              .filter((p) => !p.bundle)
              .flatMap((p) =>
                (p.cost?.lines || [costDefaultLine()]).map((l) => [
                  p.code,
                  l.kind,
                  l.name,
                  l.qty,
                  l.qty_unit,
                  l.purchase_qty,
                  l.purchase_unit,
                  l.price ?? "",
                  l.loss_pct || 0,
                ]),
              ),
          ],
        },
      ]),
      "beit-elhana-cost-template.xlsx",
    );
  $("#ppok").disabled = true;
  $("#costfile").onchange = async (e) => {
    proposed = [];
    $("#ppok").disabled = true;
    const h = $("#costpreview");
    try {
      const file = e.target.files[0];
      if (!file) return;
      h.textContent = "جاري مراجعة الملف...";
      const rows = await costReadWorkbook(file);
      const header = rows.shift() || [];
      const indexes = COST_IMPORT_HEADERS.map((x) => header.indexOf(x));
      if (indexes.some((i) => i < 0))
        throw new Error(
          "عناوين الأعمدة لا تطابق القالب؛ نزّل قالب التكاليف أولًا",
        );
      const map = new Map();
      if (rows.length > 10000)
        throw new Error("الملف أكثر من 10000 بند؛ قسمه إلى ملفات");
      for (let n = 0; n < rows.length; n++) {
        const cells = indexes.map((i) => rows[n][i] ?? "");
        if (cells.every((x) => String(x).trim() === "")) continue;
        let code = String(cells[0]).trim();
        const p =
          CST.data.products.find((p) => p.code === code) ||
          CST.data.products.find(
            (p) =>
              /^\d+$/.test(p.code) &&
              /^\d+$/.test(code) &&
              Number(p.code) === Number(code),
          );
        if (!p || p.bundle)
          throw new Error(
            "كود غير موجود أو عرض في الصف " + (n + 2) + ": " + code,
          );
        code = p.code;
        const row = map.get(code) || {
          code,
          mode: p.cost?.mode || "recipe",
          status: "approved",
          supplier_id: p.cost?.supplier_id || null,
          note: "استيراد ملف تكلفة",
          lines: [],
        };
        row.lines.push({
          kind: String(cells[1] || "other"),
          name: String(cells[2]),
          qty: Number(lat(cells[3])),
          qty_unit: String(cells[4]),
          purchase_qty: Number(lat(cells[5])),
          purchase_unit: String(cells[6]),
          price: cells[7] === "" ? null : Number(lat(cells[7])),
          loss_pct: Number(lat(cells[8] || 0)),
        });
        map.set(code, row);
      }
      proposed = [...map.values()];
      if (!proposed.length) throw new Error("لا توجد صفوف بيانات");
      h.innerHTML =
        "<p>راجع القيم قبل الاعتماد. كل الملف يُحفظ معًا أو يُرفض معًا.</p>" +
        finTable(
          ["الكود", "المنتج", "عدد البنود", "التكلفة الجديدة", "الحالة"],
          proposed.map((r) => {
            const total = costCalc(r.lines);
            return [
              esc(r.code),
              esc(CST.data.products.find((p) => p.code === r.code)?.name || ""),
              num(r.lines.length),
              total == null ? "ناقصة" : finMoney(total),
              total == null ? "تحتاج استكمال" : "جاهزة للمراجعة",
            ];
          }),
        );
      $("#ppok").disabled = false;
    } catch (err) {
      h.textContent = err.message;
    }
  };
  ppBusy($("#ppok"), async () => {
    if (!proposed.length) throw new Error("اختر ملفًا وراجع المعاينة");
    const n = await wfRpc("app_cost_bulk", {
      p_rows: proposed,
      p_request: req,
    });
    closeSheet();
    toast("اتسجلت تكاليف " + num(n) + " منتج");
    vCosts();
  });
}
