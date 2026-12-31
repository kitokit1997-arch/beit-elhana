/* Permission-aware workspace. Daily operations are separated from finance and setup. */
const WS = { seq: 0, data: null };
function workspaceMenu() {
  const groups = navGroups();
  ppSheetOpen(
    "أقسام بيت الهنا",
    `<h2>أقسام النظام</h2><div class="workspace-menu">${groups.map((g) => `<button class="workspace-menu-item" data-wsgroup="${g.k}"><span class="nic">${ic[g.icon] || ic.box}</span><span><b>${esc(g.t)}</b><small>${g.pages.map((p) => esc(PAGE_SHORT[p] || PAGE_T[p])).join(" · ")}</small></span></button>`).join("")}</div><button class="btn ghost" data-x>إغلاق</button>`,
  );
  $("#sh")
    .querySelectorAll("[data-wsgroup]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          const g = groups.find((g) => g.k === b.dataset.wsgroup);
          closeSheet();
          goPage(g.pages[0]);
        }),
    );
}
const workspaceLink = (page, label, extra = "") =>
  pageOk(page)
    ? `<button class="chip" data-wspage="${page}" ${extra}>${label}</button>`
    : "";
function workspaceWire(h) {
  h.querySelectorAll("[data-wspage]").forEach(
    (b) =>
      (b.onclick = () => {
        const p = b.dataset.wspage;
        if (p === "valuation" && b.dataset.location) {
          VAL.location = b.dataset.location;
          VAL.mode = valuationCanCost() ? "both" : "sale";
        }
        goPage(p);
      }),
  );
}
async function vHome() {
  const h = $("#main"),
    who = S.me.user_id,
    seq = ++WS.seq;
  h.innerHTML =
    '<div class="row pghead"><h2 class="sp">الرئيسية</h2><button class="chip" id="wsrefresh">تحديث</button></div><div id="wsbody">جاري تجميع ملخص اليوم...</div>';
  $("#wsrefresh").onclick = vHome;
  const body = $("#wsbody");
  try {
    const d = await wfRpc("app_workspace_home", {});
    if (!opsCurrent(who, body) || seq !== WS.seq) return;
    WS.data = d;
    const f = d.finance,
      c = d.cash,
      cl = d.collections;
    body.innerHTML = `<p class="muted">${esc(ppDay(d.day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))} · توقيت القاهرة</p><div class="workspace-quick">${workspaceLink("sell", "فاتورة / طلب جديد")}${workspaceLink("move", "استلام شحنة مورد")}${workspaceLink("dispatch_plan", "صرف لفرع")}${workspaceLink("collect", "متابعة التحصيل")}${workspaceLink("work", "مهام ووقت العمل")}</div>${f || c || cl ? `<div class="finstats">${f ? finTile("صافي مبيعات اليوم", finMoney(f.net_sales), "المبيعات المسجلة بعد المرتجعات") : c ? finTile("مبيعاتك اليوم", finMoney(c.sales)) : ""}${c ? finTile("التحصيل الفعلي اليوم", finMoney(c.collected), "نقدي وتحويلات، وفق نطاق صلاحيتك") : ""}${cl ? finTile("متبقي تأكيد طلبات الأونلاين", finMoney(cl.remaining), "يشمل طلبات سابقة وطلبات لم تخرج بعد") : ""}${d.profit ? finTile("نتيجة التشغيل اليوم", d.profit.complete ? finMoney(d.profit.operating_profit) : "التكلفة غير مكتملة", d.profit.complete ? "وفق المصروفات والتكاليف المسجلة" : "استكمل أسس التكلفة قبل اعتماد الربح") : ""}</div>` : ""}<div class="workspace-grid"><section class="card"><div class="row"><h3 class="sp">التجهيز والصرف</h3>${workspaceLink("tasks", "متابعة التكليفات")}</div>${
      d.tasks.length
        ? d.tasks
            .slice(0, 6)
            .map(
              (t) =>
                `<article class="workspace-task"><span><b>تكليف #${num(t.task_no)} · ${t.kind === "order" ? "طلب " + esc(WF_CHANNEL[t.order?.channel] || "أونلاين") : "صرف إلى " + esc(t.to_name)}</b><small>${esc(t.assignee || "لم يسند بعد")} · ${esc(WF_STATE[t.state])}</small></span><button class="chip" data-wstask="${t.id}">تفاصيل</button></article>`,
            )
            .join("")
        : '<p class="muted">لا توجد تكليفات مفتوحة ضمن صلاحيتك.</p>'
    }</section><section class="card"><div class="row"><h3 class="sp">متابعة العمل</h3>${workspaceLink("work", "المهام")}</div>${
      d.work_tasks.length
        ? d.work_tasks
            .slice(0, 6)
            .map(
              (t) =>
                `<article class="workspace-task"><span><b>${esc(t.label)}</b><small>${esc(t.employee)} · ${esc(WORK_STATE[t.state])}</small></span></article>`,
            )
            .join("")
        : '<p class="muted">لا توجد مهام وقت مفتوحة.</p>'
    }${Number(d.unallocated_wages) > 0 ? `<p class="fin-note">أجر غير موزع يحتاج مراجعة: ${finMoney(d.unallocated_wages)}</p>` : ""}</section><section class="card"><div class="row"><h3 class="sp">المطبوعات وإعادة الطباعة</h3>${workspaceLink("prints", "المطبوعات")}</div>${
      d.print_alerts.length
        ? d.print_alerts
            .slice(0, 6)
            .map(
              (i) =>
                `<article class="workspace-task"><span><b>${esc(i.name)}</b><small>${esc(locName(i.location_id))} · الموجود ${num(i.qty)} · الحد ${num(i.reorder_qty)}</small></span><span class="tag out">${Number(i.qty) === 0 ? "نفد الرصيد" : "اطبع قريبًا"}</span></article>`,
            )
            .join("")
        : '<p class="muted">لا توجد تنبيهات مطبوعات ضمن صلاحيتك.</p>'
    }</section><section class="card"><h3>وصول سريع للحسابات والمخزون</h3><div class="workspace-shortcuts">${workspaceLink("valuation", "قيمة الرصيد: بيع وتكلفة")}${workspaceLink("branch_fin", "ملف كل فرع")}${workspaceLink("costs", "بطاقات تكلفة المنتجات")}${workspaceLink("reports", "التقارير والتصدير")}${workspaceLink("close", "التقفيلة والدرج")}${workspaceLink("me", "حضوري وصفحتي")}</div></section></div>`;
    workspaceWire(body);
    body
      .querySelectorAll("[data-wstask]")
      .forEach((b) => (b.onclick = () => wfOpenTask(b.dataset.wstask)));
  } catch (e) {
    if (opsCurrent(who, body)) wfError(body, e);
  }
}
async function vInvoices() {
  await vClose();
  const title = $("#main .pghead h2");
  if (title && S.view === "invoices")
    title.textContent = "الفواتير ومبيعات الموظف";
}
function vReports() {
  const h = $("#main"),
    tiles = [
      [
        "rep",
        "الحسابات اليومية والشهرية",
        "فواتير وأصناف ومرتجعات ومصاريف، بفترة محددة.",
      ],
      [
        "analytics",
        "تحليل المبيعات والمنتجات",
        "مقارنات واتجاهات وقنوات البيع ومجمل ربح المنتجات.",
      ],
      [
        "branch_fin",
        "جدوى الفروع والأوبن داي",
        "البيع المحلي والتكلفة والمصاريف المحملة.",
      ],
      [
        "online_rep",
        "تقارير الأونلاين",
        "الموقع وواتساب وماسنجر وخروج الطلبات.",
      ],
      [
        "collect",
        "التحصيل الفعلي",
        "الطلبات غير المؤكدة، والتحصيل والرد والحسابات الفعلية.",
      ],
      [
        "valuation",
        "تقييم المخزون",
        "رصيد حالي بالقيمة البيعية والتكلفة حسب الصلاحية.",
      ],
      ["work", "تقرير الموظف والعمل", "تنفيذ المهام والدقائق وتحميل الأجر."],
      ["prints", "تقرير المطبوعات", "الأرصدة والمقاسات والاستهلاك والتنبيهات."],
    ].filter((x) => pageOk(x[0]));
  h.innerHTML = `<div class="row pghead"><h2>التقارير والتحليل</h2></div><p class="fin-note">التصدير من داخل كل تقرير: Excel أو PDF أو صورة. الفلاتر والفترة ونطاق الصلاحية يحددون البيانات المصدرة.</p><div class="workspace-report-grid">${tiles.map(([p, t, desc]) => `<button class="workspace-report" data-wspage="${p}"><b>${t}</b><small>${desc}</small></button>`).join("")}</div>`;
  workspaceWire(h);
}
