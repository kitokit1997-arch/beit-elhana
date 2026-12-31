/* Separate printed-material inventory with versioned private artwork. */
const PRINT_KIND = {
  label: "استيكر منتج",
  thankyou: "كارت شكر",
  recipe: "كارت وصفة",
  flyer: "فلاير",
  other: "مطبوع آخر",
};
const PRINT_MOVE = {
  opening: "رصيد افتتاحي",
  receive: "استلام من المطبعة",
  use: "استخدام فعلي",
  waste: "هالك",
  transfer: "تحويل لمكان",
  count: "جرد وتصحيح",
  prepare: "تجهيز عبوات",
  pack: "مطبوعات طلب أونلاين",
};
const PR = { location: null, q: "", kind: "", low: false, data: null, seq: 0 };
async function vPrints() {
  if (PR.location === null) PR.location = S.loc;
  const h = $("#main");
  h.innerHTML = `<div class="row pghead"><h2 class="sp">المطبوعات والاستيكرات</h2>${canEdit("prints") ? '<button class="chip" id="prnew">إضافة مطبوع</button><button class="btn" id="prreceive">استلام طلب طباعة</button><button class="chip" id="prprepare">تجهيز عبوات</button>' : ""}</div><p class="fin-note">الرصيد بالقطعة الفعلية، مهما كانت وحدة طلب الطباعة شيت أو رول. الاستيكر يُصرف عند لصقه وتجهيز العبوات، والكروت عند استخدامها. تكلفة مكونات المنتج لا تُحمّل كمصروف مرة ثانية.</p><div class="card finfilters"><label>المكان<select id="prloc">${wfOpts(myLocs(), PR.location, "كل الأماكن")}</select></label><label>النوع<select id="prkind"><option value="">كل المطبوعات</option>${Object.entries(
    PRINT_KIND,
  )
    .map(([k, t]) => `<option value="${k}">${t}</option>`)
    .join(
      "",
    )}</select></label><input id="prq" type="search" placeholder="اسم المطبوع أو كوده" value="${esc(PR.q)}"><label class="row"><input id="prlow" type="checkbox" ${PR.low ? "checked" : ""}>تحتاج طباعة فقط</label><button class="chip" id="prload">تحديث</button></div><div id="prbody">جاري التحميل...</div>`;
  $("#prkind").value = PR.kind;
  $("#prload").onclick = () => {
    PR.location = $("#prloc").value;
    printLoad();
  };
  $("#prloc").onchange = $("#prload").onclick;
  $("#prkind").onchange = (e) => {
    PR.kind = e.target.value;
    printDraw();
  };
  $("#prq").oninput = (e) => {
    PR.q = e.target.value;
    printDraw();
  };
  $("#prlow").onchange = (e) => {
    PR.low = e.target.checked;
    printDraw();
  };
  if ($("#prnew")) {
    $("#prnew").onclick = () => printItemDialog();
    $("#prreceive").onclick = () => printOperationDialog("receive");
    $("#prprepare").onclick = printPrepareDialog;
  }
  return printLoad();
}
async function printLoad() {
  const h = $("#prbody"),
    who = S.me.user_id,
    seq = ++PR.seq;
  try {
    const d = await wfRpc("app_print_catalog", {
      p_location: PR.location || null,
    });
    if (!opsCurrent(who, h) || seq !== PR.seq) return;
    PR.data = d;
    printDraw();
  } catch (e) {
    if (opsCurrent(who, h)) wfError(h, e);
  }
}
function printRows() {
  const d = PR.data;
  if (!d) return [];
  return d.items
    .filter(
      (i) =>
        (!PR.kind || i.kind === PR.kind) &&
        (!PR.q || norm(i.name + " " + i.code).includes(norm(PR.q))),
    )
    .flatMap((i) => {
      const stocks = d.stock.filter((s) => s.item_id === i.id);
      return (
        stocks.length
          ? stocks
          : [
              {
                location_id: PR.location || "",
                item_id: i.id,
                qty: null,
                known_qty: 0,
                value: 0,
              },
            ]
      ).map((s) => ({
        ...i,
        ...s,
        low: s.qty != null && Number(s.qty) <= Number(i.reorder_qty),
      }));
    })
    .filter((i) => !PR.low || i.low);
}
function printDraw() {
  const h = $("#prbody"),
    d = PR.data;
  if (!h || !d) return;
  const rows = printRows(),
    sum = (k) => rows.reduce((n, r) => n + Number(r[k] || 0), 0);
  h.innerHTML = `<div class="finstats">${finTile("القطع المسجلة", num(sum("qty")))}${finTile("أرصدة تحتاج طباعة", num(rows.filter((r) => r.low).length))}${d.can_cost ? finTile("قيمة الجزء المعلوم", finMoney(sum("value")), "تكلفة مخزون المطبوعات مستقلة عن المنتجات") : ""}</div>${finTable(
    [
      "الكود / المطبوع",
      "النوع والمقاس",
      "المكان",
      "الرصيد",
      "حد الطباعة",
      "الحالة",
      ...(d.can_cost ? ["تكلفة الرصيد المعلومة"] : []),
      "إدارة",
    ],
    rows.map((r) => [
      `${esc(r.code)} · ${esc(r.name)}`,
      `${esc(PRINT_KIND[r.kind])}<br>${r.width_mm && r.height_mm ? num(r.width_mm) + " × " + num(r.height_mm) + " مم" : "المقاس غير مسجل"}`,
      esc(locName(r.location_id) || "غير محدد"),
      r.qty == null ? "لم يسجل افتتاحي" : num(r.qty),
      num(r.reorder_qty),
      r.qty == null
        ? "غير مسجل"
        : !r.active
          ? "موقوف"
          : Number(r.qty) === 0
            ? '<span class="tag out">نفد الرصيد</span>'
            : r.low
              ? '<span class="tag out">اطبع قريبًا</span>'
              : '<span class="tag in">متاح</span>',
      ...(d.can_cost
        ? [
            finMoney(r.value) +
              (Number(r.known_qty) < Number(r.qty)
                ? '<small class="error">يشمل كمية غير مقيمة</small>'
                : ""),
          ]
        : []),
      `<button class="chip" data-prdetail="${r.id}">التفاصيل / التصاميم</button>${canEdit("prints") ? `<button class="chip" data-pruse="${r.id}">حركة</button><button class="chip" data-predit="${r.id}">تعديل</button>` : ""}${canDel("prints") && r.qty == null ? `<button class="chip" data-propen="${r.id}">افتتاحي</button>` : ""}`,
    ]),
  )}<details><summary>حركة المطبوعات والاستهلاك</summary>${finTable(
    ["الوقت", "النوع", "من", "إلى", "المسجل", "المعالجة", "البيان"],
    d.operations.map((o) => [
      esc(wfAt(o.event_at)),
      esc(PRINT_MOVE[o.kind]),
      esc(locName(o.from_location)),
      o.to_location ? esc(locName(o.to_location)) : "—",
      esc(o.actor),
      o.cost_treatment === "embedded"
        ? "ضمن تكلفة المنتج / رصيد"
        : "مصروف استهلاك",
      esc(o.note),
    ]),
  )}</details>`;
  h.querySelectorAll("[data-prdetail]").forEach(
    (b) => (b.onclick = () => printDetails(b.dataset.prdetail)),
  );
  h.querySelectorAll("[data-pruse]").forEach(
    (b) => (b.onclick = () => printOperationDialog("use", b.dataset.pruse)),
  );
  h.querySelectorAll("[data-predit]").forEach(
    (b) =>
      (b.onclick = () =>
        printItemDialog(d.items.find((i) => i.id === b.dataset.predit))),
  );
  h.querySelectorAll("[data-propen]").forEach(
    (b) =>
      (b.onclick = () => printOperationDialog("opening", b.dataset.propen)),
  );
  exportMount(h, () => printSheets(rows, d));
}
function printSheets(rows, d) {
  return [
    {
      name: "رصيد المطبوعات",
      rows: [
        [
          "الكود",
          "الاسم",
          "النوع",
          "عرض مم",
          "ارتفاع مم",
          "الخامة",
          "التشطيب",
          "المكان",
          "الرصيد",
          "حد الطباعة",
          ...(d.can_cost ? ["تكلفة معلومة", "كمية معلومة"] : []),
        ],
        ...rows.map((r) => [
          r.code,
          r.name,
          PRINT_KIND[r.kind],
          r.width_mm,
          r.height_mm,
          r.material,
          r.finish,
          locName(r.location_id),
          r.qty,
          Number(r.reorder_qty),
          ...(d.can_cost ? [Number(r.value), Number(r.known_qty)] : []),
        ]),
      ],
    },
    {
      name: "حركة المطبوعات",
      rows: [
        ["الوقت", "النوع", "من", "إلى", "المسجل", "البيان"],
        ...d.operations.map((o) => [
          o.event_at,
          PRINT_MOVE[o.kind],
          locName(o.from_location),
          o.to_location ? locName(o.to_location) : "",
          o.actor,
          o.note,
        ]),
      ],
    },
  ];
}
function printItemDialog(item = {}) {
  const d = PR.data,
    links = new Map(
      (d.links || [])
        .filter((l) => l.item_id === item.id)
        .map((l) => [l.product_id, Number(l.qty)]),
    ),
    rule = (d.rules || []).find((r) => r.item_id === item.id);
  ppSheetOpen(
    "بطاقة مطبوع",
    `<h2>${item.id ? "تعديل مطبوع" : "إضافة مطبوع"}</h2><div class="pp-form"><label>الاسم<input id="piname" value="${esc(item.name || "")}"></label><label>الكود الثابت<input id="picode" value="${esc(item.code || "")}" dir="ltr"></label><label>النوع<select id="pikind">${Object.entries(
      PRINT_KIND,
    )
      .map(([k, t]) => `<option value="${k}">${t}</option>`)
      .join(
        "",
      )}</select></label><label>المطبعة / المورد<select id="pisup">${wfOpts(S.inventorySups?.suppliers || [], item.supplier_id, "بدون مورد")}</select></label><label>العرض بالملليمتر<input id="piwidth" type="number" min="0.1" step="0.1" value="${item.width_mm || ""}"></label><label>الارتفاع بالملليمتر<input id="piheight" type="number" min="0.1" step="0.1" value="${item.height_mm || ""}"></label><label>الشكل<input id="pishape" value="${esc(item.shape || "")}" placeholder="مستطيل / دائري"></label><label>الخامة<input id="pimaterial" value="${esc(item.material || "")}"></label><label>التشطيب<input id="pifinish" value="${esc(item.finish || "")}"></label><label>حد إعادة الطباعة بالقطعة<input id="pimin" type="number" min="0" value="${item.reorder_qty || 0}"></label><label>عدد القطع في طلب الطباعة المرجعي<input id="pibuyqty" type="number" min="1" value="${item.purchase_qty || 1}"></label><label>تكلفة طلب الطباعة المرجعي<input id="pibuyprice" type="number" min="0" step="0.01" value="${item.purchase_price ?? 0}"></label></div><label class="row"><input type="checkbox" id="piactive" ${item.active !== false ? "checked" : ""}>المطبوع فعال</label><details><summary>ربط المطبوع بالمنتجات — استهلاك تجهيز العبوات</summary><div id="pilinks"></div><div id="pipool"></div></details><label class="row"><input type="checkbox" id="pirule" ${rule?.active ? "checked" : ""}>اقتراح هذا المطبوع عند تجهيز طلب أونلاين</label><label>العدد المقترح لكل طلب<input id="piruleqty" type="number" min="1" value="${rule?.qty || 1}"></label><label>ملاحظات<textarea id="pinote">${esc(item.note || "")}</textarea></label><label>سبب الإضافة / التعديل<textarea id="pireason"></textarea></label>${ppButtons("حفظ بطاقة المطبوع")}`,
  );
  $("#pikind").value = item.kind || "label";
  const draw = () => {
    $("#pilinks").innerHTML = [...links]
      .map(
        ([id, q]) =>
          `<div class="row"><span class="sp">${esc(S.byId.get(id)?.name || id)}</span><label>قطع المطبوع لكل عبوة<input data-pilqty="${id}" type="number" min="1" value="${q}"></label><button class="chip" data-pildel="${id}">حذف</button></div>`,
      )
      .join("");
    $("#pilinks")
      .querySelectorAll("[data-pilqty]")
      .forEach(
        (e) =>
          (e.onchange = () => links.set(e.dataset.pilqty, Number(e.value))),
      );
    $("#pilinks")
      .querySelectorAll("[data-pildel]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            links.delete(b.dataset.pildel);
            draw();
          }),
      );
  };
  prodList($("#pipool"), {
    st: { q: "", cat: "" },
    pool: () => S.prods,
    showQty: false,
    stickyTop: false,
    onPick: (p) => {
      links.set(p.id, (links.get(p.id) || 0) + 1);
      draw();
    },
  });
  draw();
  ppBusy($("#ppok"), async () => {
    const p = {
      id: item.id,
      name: $("#piname").value,
      code: $("#picode").value,
      kind: $("#pikind").value,
      supplier_id: $("#pisup").value,
      width_mm: $("#piwidth").value,
      height_mm: $("#piheight").value,
      shape: $("#pishape").value,
      material: $("#pimaterial").value,
      finish: $("#pifinish").value,
      reorder_qty: Number($("#pimin").value),
      purchase_qty: Number($("#pibuyqty").value),
      purchase_price: Number($("#pibuyprice").value),
      active: $("#piactive").checked,
      note: $("#pinote").value,
    };
    await wfRpc("app_print_item_save", {
      p,
      p_links: [...links].map(([product_id, qty]) => ({ product_id, qty })),
      p_rule: {
        active: $("#pirule").checked,
        qty: Number($("#piruleqty").value),
      },
      p_reason: $("#pireason").value,
    });
    closeSheet();
    await printLoad();
  });
}
function printOperationDialog(kind = "use", itemId) {
  const d = PR.data,
    req = uid(),
    lines = new Map(),
    prices = new Map(),
    pool = d.items.filter((i) => i.active);
  if (itemId) {
    const i = pool.find((i) => i.id === itemId);
    lines.set(itemId, 1);
    prices.set(
      itemId,
      i && Number(i.purchase_price) > 0
        ? Number(i.purchase_price) / Number(i.purchase_qty)
        : "",
    );
  }
  ppSheetOpen(
    "حركة مطبوعات",
    `<h2>استلام / استخدام / تحويل / جرد</h2><div class="pp-form"><label>نوع الحركة<select id="pokind">${Object.entries(
      PRINT_MOVE,
    )
      .filter(
        ([k]) =>
          !["prepare", "pack"].includes(k) &&
          (canDel("prints") || !["opening", "count"].includes(k)),
      )
      .map(([k, t]) => `<option value="${k}">${t}</option>`)
      .join(
        "",
      )}</select></label><label>المكان / من<select id="poloc">${wfOpts(myLocs(), PR.location || S.loc)}</select></label><label>إلى — للتحويل فقط<select id="poto">${wfOpts(myLocs(), "", "اختر المكان المستلم")}</select></label><label>معالجة الاستخدام<select id="potreatment"><option value="embedded">محتسب ضمن تكلفة المنتج — دون تكرار مصروف</option><option value="expense">مصروف استهلاك مستقل</option></select></label><label>جهة تحميل الاستهلاك<select id="pocenter"><option value="branch">الفرع</option><option value="online">الأونلاين</option><option value="warehouse">خدمة المخزن</option></select></label></div><p class="muted">الافتتاحي والجرد: الكمية هي الرصيد الفعلي النهائي. باقي الحركات: الكمية هي عدد القطع المستلمة أو المستخدمة أو المحولة. الهالك والجرد يعالجان تكلفة الفرق تلقائيًا؛ الاستلام ليس مصروف تشغيل.</p><input id="posearch" type="search" placeholder="ابحث عن مطبوع لإضافته"><div id="popool"></div><div id="polines"></div><label>البيان / مرجع الطباعة أو الاستخدام<textarea id="ponote"></textarea></label>${ppButtons("تأكيد الحركة الفعلية")}`,
  );
  $("#pokind").value = kind;
  const draw = () => {
    $("#polines").innerHTML = [...lines]
      .map(([id, q]) => {
        const i = d.items.find((i) => i.id === id);
        return `<div class="row pr-opline"><span class="sp">${esc(i.name)}</span><label>القطع<input type="number" min="0" data-poqty="${id}" value="${q}"></label><label>تكلفة القطعة للاستلام / الزيادة<input type="number" min="0" step="any" data-poprice="${id}" value="${prices.get(id) ?? ""}"></label><button class="chip" data-podel="${id}">حذف</button></div>`;
      })
      .join("");
    $("#polines")
      .querySelectorAll("[data-poqty]")
      .forEach(
        (e) => (e.onchange = () => lines.set(e.dataset.poqty, Number(e.value))),
      );
    $("#polines")
      .querySelectorAll("[data-poprice]")
      .forEach(
        (e) => (e.oninput = () => prices.set(e.dataset.poprice, e.value)),
      );
    $("#polines")
      .querySelectorAll("[data-podel]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            lines.delete(b.dataset.podel);
            draw();
          }),
      );
  };
  const search = () => {
    $("#popool").innerHTML = pool
      .filter((i) =>
        norm(i.name + " " + i.code).includes(norm($("#posearch").value)),
      )
      .slice(0, 20)
      .map(
        (i) =>
          `<button class="chip" data-popick="${i.id}">${esc(i.code)} · ${esc(i.name)}</button>`,
      )
      .join("");
    $("#popool")
      .querySelectorAll("[data-popick]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            const id = b.dataset.popick,
              i = pool.find((i) => i.id === id);
            lines.set(id, (lines.get(id) || 0) + 1);
            if (!prices.has(id))
              prices.set(
                id,
                Number(i.purchase_price) > 0
                  ? Number(i.purchase_price) / Number(i.purchase_qty)
                  : "",
              );
            draw();
          }),
      );
  };
  $("#posearch").oninput = search;
  search();
  draw();
  ppBusy($("#ppok"), async () => {
    const k = $("#pokind").value;
    if (!lines.size) throw new Error("اختر مطبوعًا");
    await wfRpc("app_print_operation", {
      p: {
        kind: k,
        from_location: $("#poloc").value,
        to_location: k === "transfer" ? $("#poto").value : null,
        cost_treatment: $("#potreatment").value,
        cost_center: $("#pocenter").value,
        note: $("#ponote").value,
      },
      p_lines: [...lines].map(([item_id, qty]) => ({
        item_id,
        qty,
        unit_cost:
          prices.get(item_id) === "" || prices.get(item_id) == null
            ? null
            : Number(prices.get(item_id)),
      })),
      p_request: req,
    });
    closeSheet();
    toast("اتسجلت حركة المطبوعات");
    printLoad();
  });
}
function printPrepareDialog() {
  const selected = new Set(),
    req = uid();
  ppSheetOpen(
    "تجهيز عبوات",
    `<h2>استهلاك الاستيكر عند تجهيز العبوات</h2><label>المكان<select id="pploc">${wfOpts(myLocs(), PR.location || S.loc)}</select></label><div id="ppproduct"></div><label>عدد العبوات التي تم تجهيزها<input id="ppqty" type="number" min="1" value="1"></label><label>مرجع دفعة التجهيز / البيان<textarea id="ppnote"></textarea></label><p class="muted">يستهلك المطبوعات المرتبطة ببطاقة المنتج فقط. لا ينشئ مخزون منتجات جديدًا، ولا يكرر تكلفة الاستيكر ضمن المصروفات.</p>${ppButtons("تأكيد تجهيز العبوات فعليًا")}`,
  );
  branchProductPicker($("#ppproduct"), selected, { single: true });
  ppBusy($("#ppok"), async () => {
    if (!selected.size) throw new Error("اختر المنتج");
    await wfRpc("app_print_operation", {
      p: {
        kind: "prepare",
        from_location: $("#pploc").value,
        product_id: [...selected][0],
        product_qty: Number($("#ppqty").value),
        note: $("#ppnote").value,
      },
      p_lines: [],
      p_request: req,
    });
    closeSheet();
    printLoad();
  });
}
function printDetails(id) {
  const d = PR.data,
    i = d.items.find((i) => i.id === id),
    designs = d.designs.filter((x) => x.item_id === id),
    ops = d.operations.filter((o) =>
      (o.lines || []).some((x) => x.item_id === id),
    );
  ppSheetOpen(
    "تفاصيل المطبوع",
    `<h2>${esc(i.name)} · ${esc(i.code)}</h2><p>${esc(PRINT_KIND[i.kind])} · ${i.width_mm && i.height_mm ? num(i.width_mm) + " × " + num(i.height_mm) + " مم" : "المقاس غير مسجل"}<br>${esc([i.shape, i.material, i.finish].filter(Boolean).join(" · "))}</p><h3>التصاميم — إصدارات محفوظة</h3>${designs.map((x) => `<div class="row"><span class="sp">${esc(wfAt(x.created_at))} · ${esc(x.note || "تصميم")}</span><button class="chip" data-prfile="${esc(x.path)}">عرض الملف</button></div>`).join("") || '<p class="muted">لا يوجد ملف تصميم محفوظ.</p>'}${canEdit("prints") ? '<label>رفع تصميم جديد — صورة أو PDF، حتى 10 ميجابايت<input id="prfile" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label><label>وصف الإصدار<input id="prfilenote"></label><button class="btn" id="prupload">حفظ إصدار التصميم</button>' : ""}<h3>الحركة المرتبطة</h3>${finTable(
      ["الوقت", "النوع", "البيان"],
      ops.map((o) => [
        esc(wfAt(o.event_at)),
        esc(PRINT_MOVE[o.kind]),
        esc(o.note),
      ]),
    )}<button class="btn ghost" data-x>إغلاق</button>`,
  );
  $("#sh")
    .querySelectorAll("[data-prfile]")
    .forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            const { data, error } = await sb.storage
              .from("pos-print-artworks")
              .createSignedUrl(b.dataset.prfile, 60);
            if (error) throw error;
            window.open(data.signedUrl, "_blank", "noopener,noreferrer");
          } catch (e) {
            toast(e.message, true);
          }
        }),
    );
  if ($("#prupload"))
    ppBusy($("#prupload"), async () => {
      const f = $("#prfile").files[0];
      if (
        !f ||
        f.size > 10485760 ||
        !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(
          f.type,
        )
      )
        throw new Error("اختر صورة أو PDF حتى 10 ميجابايت");
      const ext = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
          "application/pdf": "pdf",
        }[f.type],
        path = i.id + "/" + uid() + "." + ext;
      const { error } = await sb.storage
        .from("pos-print-artworks")
        .upload(path, f, { upsert: false, contentType: f.type });
      if (error) throw error;
      await wfRpc("app_print_artwork", {
        p_item: i.id,
        p_path: path,
        p_mime: f.type,
        p_note: $("#prfilenote").value,
      });
      closeSheet();
      toast("اتحفظ إصدار التصميم الخاص");
      await printLoad();
      printDetails(id);
    });
}
async function printPackDialog(task) {
  const d = await wfRpc("app_print_pack_choices", { p_task: task.id });
  if (d.packed) return toast("مطبوعات الطلب اتسجل صرفها بالفعل");
  const req = uid();
  ppSheetOpen(
    "مطبوعات الطلب",
    `<h2>المطبوعات التي وُضعت داخل الطلب</h2><p>طلب #${num(task.order?.number || task.task_no)} · تأكيد الاستخدام يخصم المطبوعات الآن، ويحمّل تكلفتها على الأونلاين مرة واحدة.</p>${d.items.map((i) => `<label>${esc(i.name)} · المتاح ${num(i.available)}<input type="number" min="0" max="${Number(i.available)}" data-packprint="${i.id}" value="${i.default_qty || 0}"></label>`).join("")}<label>ملاحظات<textarea id="packprintnote">مطبوعات تجهيز الطلب</textarea></label>${ppButtons("تأكيد وضع المطبوعات فعليًا")}`,
  );
  ppBusy($("#ppok"), async () => {
    const lines = [...$("#sh").querySelectorAll("[data-packprint]")]
      .filter((e) => Number(e.value) > 0)
      .map((e) => ({ item_id: e.dataset.packprint, qty: Number(e.value) }));
    if (!lines.length)
      throw new Error("حدد المطبوعات المستخدمة، أو أغلق بدون تسجيل");
    await wfRpc("app_print_operation", {
      p: { kind: "pack", task_id: task.id, note: $("#packprintnote").value },
      p_lines: lines,
      p_request: req,
    });
    closeSheet();
    toast("اتسجل استهلاك مطبوعات الطلب");
    wfOpenTask(task.id);
  });
}
