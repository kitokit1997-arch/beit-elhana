/* Daily activity, actual minutes and approved payroll-cost attribution. */
const WORK_ACTIVITY = {
  retail: "بيع وعمل داخل الفرع",
  receiving: "استلام شحنة مورد — خدمة المخزن",
  transfer: "تجهيز وصرف لفرع",
  online: "تجهيز أونلاين",
  general: "عمل عام — خدمة المخزن",
};
const WORK_STATE = {
  queued: "مكلف بها",
  running: "المؤقت يعمل",
  done: "تم التنفيذ",
  canceled: "ملغاة",
};
const WK = {
  from: cairoDay(0),
  to: cairoDay(0),
  person: "",
  data: null,
  seq: 0,
};
async function vWork() {
  const h = $("#main");
  h.innerHTML = `<div class="row pghead"><h2 class="sp">مهام العمل وتوزيع تكلفة الوقت</h2><button class="btn" id="wknew">${canEdit("work") ? "تكليف / تسجيل مهمة" : "تسجيل مهمة قمت بها"}</button>${canDel("work") ? '<button class="chip" id="wkconfig">ساعات وأيام الأجر</button><button class="chip" id="wkapprove">مراجعة واعتماد يوم</button>' : ""}</div><p class="fin-note">التكليف لا يحمّل مصروفًا. سجل وقت التنفيذ الفعلي، ثم يُعتمد توزيع أجر اليوم. استلام الموردين يتحمل على خدمة المخزن، ولا يدخل تكلفة البضاعة. السلف وتسويات الدفع لا تقلل تكلفة الأجر المستحق.</p><div class="card finfilters"><label>من<input id="wkfrom" type="date" value="${WK.from}"></label><label>إلى<input id="wkto" type="date" value="${WK.to}"></label><label>الموظف<select id="wkperson"><option value="">${canEdit("work") ? "كل الموظفين المسموح بهم" : "مهامي"}</option></select></label><button class="btn" id="wkload">عرض</button></div><div id="wkbody">جاري التحميل...</div>`;
  $("#wknew").onclick = () => workTaskDialog();
  if ($("#wkconfig")) {
    $("#wkconfig").onclick = () => workConfigDialog();
    $("#wkapprove").onclick = workApproveDialog;
  }
  $("#wkload").onclick = () => {
    WK.from = $("#wkfrom").value;
    WK.to = $("#wkto").value;
    WK.person = $("#wkperson").value;
    workLoad();
  };
  return workLoad();
}
async function workLoad() {
  const h = $("#wkbody"),
    who = S.me.user_id,
    seq = ++WK.seq;
  try {
    const d = await wfRpc("app_work_report", {
      p_from: WK.from,
      p_to: WK.to,
      p_user: WK.person || null,
    });
    if (!opsCurrent(who, h) || seq !== WK.seq) return;
    WK.data = d;
    $("#wkperson").innerHTML =
      `<option value="">${canEdit("work") ? "كل الموظفين المسموح بهم" : "مهامي"}</option>` +
      wfOpts(d.people, WK.person);
    $("#wkperson").value = WK.person;
    const minutes = d.tasks
        .filter((t) => t.state === "done")
        .reduce((n, t) => n + Number(t.minutes || 0), 0),
      rec = d.month_reconciliation;
    h.innerHTML = `<div class="finstats">${finTile("وقت تنفيذ مسجل", num(minutes) + " دقيقة")}${finTile("مهام قيد التنفيذ", num(d.tasks.filter((t) => t.state === "running").length))}${d.can_cost ? finTile("أجر أيام معتمدة في الفترة", finMoney(d.days.filter((x) => x.status === "approved").reduce((n, x) => n + Number(x.cost_total), 0))) : ""}</div>${rec ? `<section class="card"><h3>مراجعة أجر الشهر للموظف المختار</h3><p>الأجر المستحق في كشف الشهر ${rec.earned == null ? "لم يضبط بعد" : finMoney(rec.earned)} · المحمل يوميًا ${finMoney(rec.allocated)}${rec.earned != null ? " · الفرق الذي يحتاج مراجعة " + finMoney(Number(rec.earned) - Number(rec.allocated)) : ""}</p><p class="muted">الفرق ليس تكلفة صفرًا؛ راجع الأيام والإجازات والبونص والخصومات قبل الاعتماد النهائي لنتيجة النشاط.</p></section>` : ""}<h3>المهام اليومية</h3>${finTable(
      [
        "اليوم",
        "الموظف",
        "المهمة",
        "نوع العمل",
        "التحميل",
        "الحالة",
        "الدقائق",
        "تنفيذ",
      ],
      d.tasks.map((t) => [
        esc(t.work_day),
        esc(t.employee),
        esc(t.label),
        esc(WORK_ACTIVITY[t.activity]),
        t.activity === "online"
          ? "الأونلاين · " + esc(WF_CHANNEL[t.source_channel] || "عام")
          : t.activity === "receiving" || t.activity === "general"
            ? "خدمة المخزن"
            : esc(locName(t.target_location || t.source_location)),
        esc(WORK_STATE[t.state]),
        t.minutes ? num(t.minutes) : "—",
        (t.assigned_to === S.me.user_id || canEdit("work")) &&
        t.state !== "canceled"
          ? `${t.state === "queued" ? `<button class="chip" data-wkstart="${t.id}">بدء المؤقت</button>` : ""}<button class="chip" data-wkfinish="${t.id}">${t.state === "done" ? "تصحيح الوقت" : "إنهاء / تسجيل المدة"}</button><button class="chip" data-wkcancel="${t.id}">إلغاء</button>`
          : "",
      ]),
    )}<h3>الأيام المعتمدة وسجل إعادة الفتح</h3>${finTable(
      [
        "اليوم",
        "الموظف",
        "دقائق اليوم",
        "الموزعة",
        "الحالة",
        ...(d.can_cost
          ? ["أجر وقت العمل", "بونص المبيعات", "الإجمالي", "غير موزع"]
          : []),
        "",
      ],
      d.days.map((day) => [
        esc(day.day),
        esc(day.employee),
        num(day.budget_minutes),
        num(day.logged_minutes),
        day.status === "approved" ? "معتمد" : "مفتوح للمراجعة",
        ...(d.can_cost
          ? [
              finMoney(day.base_cost),
              finMoney(day.commission),
              finMoney(day.cost_total),
              finMoney(day.unallocated),
            ]
          : []),
        day.status === "approved" && canDel("work")
          ? `<button class="chip" data-wkreopen="${day.id}">إعادة فتح</button>`
          : "",
      ]),
    )}<details><summary>سجل الاعتماد والتعديلات</summary>${finTable(
      ["الوقت", "العملية", "المسؤول", "السبب"],
      d.audit.map((a) => [
        esc(wfAt(a.at)),
        esc(a.action),
        esc(a.actor_name),
        esc(a.reason || ""),
      ]),
    )}</details>`;
    h.querySelectorAll("[data-wkstart]").forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            await wfRpc("app_work_start", { p_task: b.dataset.wkstart });
            workLoad();
          } catch (e) {
            toast(e.message, true);
          }
        }),
    );
    h.querySelectorAll("[data-wkfinish]").forEach(
      (b) =>
        (b.onclick = () =>
          workFinishDialog(d.tasks.find((t) => t.id === b.dataset.wkfinish))),
    );
    h.querySelectorAll("[data-wkcancel]").forEach(
      (b) =>
        (b.onclick = () =>
          workReason("إلغاء المهمة", "app_work_cancel", {
            p_task: b.dataset.wkcancel,
          })),
    );
    h.querySelectorAll("[data-wkreopen]").forEach(
      (b) =>
        (b.onclick = () => {
          const day = d.days.find((x) => x.id === b.dataset.wkreopen);
          workReason("إعادة فتح توزيع اليوم", "app_work_reopen", {
            p_user: day.user_id,
            p_day: day.day,
          });
        }),
    );
    exportMount(h, () => workSheets(d));
  } catch (e) {
    if (opsCurrent(who, h)) wfError(h, e);
  }
}
async function workTaskDialog(seed = {}) {
  let d = WK.data;
  if (!d)
    d = await wfRpc("app_work_report", {
      p_from: cairoDay(0),
      p_to: cairoDay(0),
      p_user: null,
    });
  const req = uid(),
    people = d.people || [];
  ppSheetOpen(
    "تكليف عمل وتسجيل وقت",
    `<h2>مهمة عمل</h2><label>الموظف<select id="wtperson">${wfOpts(people, seed.assigned_to || S.me.user_id)}</select></label><div class="pp-form"><label>اليوم<input id="wtday" type="date" value="${seed.work_day || cairoDay(0)}"></label><label>نوع العمل<select id="wtactivity">${Object.entries(
      WORK_ACTIVITY,
    )
      .map(([k, t]) => `<option value="${k}">${t}</option>`)
      .join(
        "",
      )}</select></label><label>مكان العمل / المصدر<select id="wtloc">${wfOpts(myLocs(), seed.source_location || S.loc)}</select></label><label>الفرع المستفيد — للصرف<select id="wttarget">${wfOpts(myLocs(), seed.target_location || "", "اختر الفرع المستفيد")}</select></label><label>قناة الأونلاين<select id="wtchannel"><option value="">أونلاين عام</option>${["site", "whatsapp", "facebook"].map((k) => `<option value="${k}">${WF_CHANNEL[k]}</option>`).join("")}</select></label><label>المورد — لاستلام شحنة<select id="wtsupplier">${wfOpts(d.suppliers || S.inventorySups?.suppliers || [], seed.supplier_id || "", "بدون مورد")}</select></label></div><label>وصف المهمة<input id="wtlabel" value="${esc(seed.label || "")}"></label><label>ملاحظات / رقم شحنة المورد<textarea id="wtnote"></textarea></label>${seed.fulfillment_task_id ? '<p class="muted">المهمة مرتبطة بتكليف صرف؛ الجهة المستفيدة والموظف يؤخذان من التكليف نفسه.</p>' : ""}<p class="muted">يصل تكليف للموظف، ولا يتحمل أي أجر قبل تسجيل التنفيذ ومراجعة اليوم.</p>${ppButtons("حفظ المهمة")}`,
  );
  $("#wtactivity").value = seed.activity || "retail";
  $("#wtchannel").value = seed.source_channel || "";
  if (!canEdit("work")) $("#wtperson").disabled = true;
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_work_task_save", {
      p: {
        id: seed.id,
        assigned_to: $("#wtperson").value,
        work_day: $("#wtday").value,
        activity: $("#wtactivity").value,
        source_location: $("#wtloc").value,
        target_location:
          $("#wtactivity").value === "transfer" ? $("#wttarget").value : null,
        source_channel:
          $("#wtactivity").value === "online" ? $("#wtchannel").value : null,
        supplier_id: $("#wtsupplier").value,
        fulfillment_task_id: seed.fulfillment_task_id || null,
        receipt_id: seed.receipt_id || null,
        label: $("#wtlabel").value,
        note: $("#wtnote").value,
      },
      p_request: req,
    });
    closeSheet();
    toast("اتسجل تكليف العمل");
    if (S.view === "work") workLoad();
  });
}
function workFinishDialog(t) {
  const req = uid();
  ppSheetOpen(
    "تسجيل التنفيذ الفعلي",
    `<h2>${esc(t.label)}</h2><p>${esc(t.employee || "")} · ${esc(t.work_day)} · ${esc(WORK_ACTIVITY[t.activity])}</p>${t.state === "running" ? `<p>المؤقت بدأ ${esc(wfAt(t.started_at))}. اترك المدة فارغة ليحسب الوقت حتى التأكيد.</p>` : ""}<label>الوقت الفعلي بالدقائق<input id="wfminutes" type="number" min="1" max="1440" value="${t.state === "done" ? t.minutes : ""}" placeholder="${t.state === "running" ? "تلقائي من المؤقت" : "مثال: 60"}"></label><label>ماذا تم؟ / سبب تصحيح المدة<textarea id="wffinishnote">${esc(t.state === "done" ? t.note || "" : "")}</textarea></label><p class="muted">سجل الوقت الذي خصصته لهذه المهمة فقط. نفس الدقيقة لا تُحسب لمهمتين. الاعتماد المالي يتم بعد مراجعة اليوم.</p>${ppButtons("تأكيد الوقت الفعلي")}`,
  );
  ppBusy($("#ppok"), async () => {
    const raw = $("#wfminutes").value;
    await wfRpc("app_work_finish", {
      p_task: t.id,
      p_minutes: raw === "" ? null : Number(raw),
      p_started: null,
      p_ended: null,
      p_note: $("#wffinishnote").value,
      p_request: req,
    });
    closeSheet();
    workLoad();
  });
}
function workReason(title, rpc, args) {
  ppSheetOpen(
    title,
    `<h2>${esc(title)}</h2><label>السبب<textarea id="wkreason"></textarea></label>${ppButtons("تأكيد")}`,
  );
  ppBusy($("#ppok"), async () => {
    await wfRpc(rpc, { ...args, p_reason: $("#wkreason").value });
    closeSheet();
    workLoad();
  });
}
async function workConfigDialog() {
  const d =
    WK.data ||
    (await wfRpc("app_work_report", {
      p_from: WK.from,
      p_to: WK.to,
      p_user: null,
    }));
  ppSheetOpen(
    "مرجع تكلفة وقت الموظف",
    `<h2>ساعات العمل وأيام الأجر</h2><p>مرجع مالي واضح لتحويل الأجر إلى تكلفة وقت. لا يغيّر أصل المرتب أو الحضور.</p><label>الموظف<select id="wcuser">${wfOpts(d.people, WK.person || S.me.user_id)}</select></label><label>ساري من<input id="wcdate" type="date" value="${WK.to}"></label><label>ساعات يوم العمل المعتمد<input id="wchours" type="number" min="0.1" max="24" step="0.1" value="8"></label><label>أيام الأجر المعتمدة للشهر — للموظف الشهري<input id="wcdays" type="number" min="1" max="31" step="0.01" placeholder="حسب جدول العمل المعتمد"></label><label>مرجع الإعداد / السبب<textarea id="wcnote"></textarea></label><p class="muted">اليومي يستخدم أجر يومه من كشف المرتب. الشهري يستخدم الأساسي ÷ أيام الأجر المعتمدة. البونص والخصومات المؤرخة تؤخذ من كشف الموظف، والسلف لا تخصم من تكلفة عمله.</p>${ppButtons("حفظ مرجع الوقت")}`,
  );
  ppBusy($("#ppok"), async () => {
    if (!$("#wcdays").value) throw new Error("حدد أيام الأجر المعتمدة");
    await wfRpc("app_work_config", {
      p_user: $("#wcuser").value,
      p_starts: $("#wcdate").value,
      p_minutes: Math.round(Number($("#wchours").value) * 60),
      p_paid_days: Number($("#wcdays").value),
      p_note: $("#wcnote").value,
    });
    closeSheet();
    workLoad();
  });
}
async function workApproveDialog() {
  const d =
      WK.data ||
      (await wfRpc("app_work_report", {
        p_from: WK.from,
        p_to: WK.to,
        p_user: null,
      })),
    req = uid();
  ppSheetOpen(
    "مراجعة واعتماد تكلفة يوم",
    `<h2>اعتماد توزيع الأجر اليومي</h2><label>الموظف<select id="wauser">${wfOpts(d.people, WK.person || S.me.user_id)}</select></label><label>يوم العمل<input id="waday" type="date" value="${WK.to}" max="${cairoDay(0)}"></label><button class="chip" id="waquote">مراجعة مرجع الأجر والدقائق</button><div id="waquotebox"></div><label>وقت اليوم المعتمد بالدقائق — اتركه فارغًا لاستخدام المرجع<input id="wabudget" type="number" min="1" max="1440"></label><label>سبب الاعتماد / مرجع المراجعة<textarea id="wareason"></textarea></label><p class="muted">الحضور مطلوب. الوقت غير الموزع يحتفظ بتكلفته في خدمة المخزن ويظل ظاهرًا للمراجعة. العمولة المرتبطة بمبيعات فرع أو قناة تُحمل مباشرة عليها. مجموع التحميلات لا يتجاوز الأجر المستحق في كشف الشهر.</p>${ppButtons("اعتماد التوزيع الفعلي")}`,
  );
  $("#waquote").onclick = async () => {
    const h = $("#waquotebox");
    try {
      const day = $("#waday").value,
        r = await wfRpc("app_work_report", {
          p_from: day,
          p_to: day,
          p_user: $("#wauser").value,
        }),
        q = r.quote;
      if (!h.isConnected) return;
      h.innerHTML = q?.configured
        ? `<p>تكلفة وقت اليوم ${finMoney(q.base_cost)} · المرجع ${num(q.day_minutes)} دقيقة<br>الدقائق المنفذة ${num(r.tasks.filter((t) => t.state === "done").reduce((n, t) => n + Number(t.minutes || 0), 0))} · الأجر المستحق للشهر ${finMoney(q.month_earned)}</p>`
        : `<p class="error">${esc(q?.reason || "المرجع غير مكتمل")}</p>`;
    } catch (e) {
      if (h.isConnected) wfError(h, e);
    }
  };
  ppBusy($("#ppok"), async () => {
    await wfRpc("app_work_approve", {
      p_user: $("#wauser").value,
      p_day: $("#waday").value,
      p_reason: $("#wareason").value,
      p_request: req,
      p_budget_minutes:
        $("#wabudget").value === "" ? null : Number($("#wabudget").value),
    });
    closeSheet();
    toast("اتحمل الأجر مرة واحدة على جهات العمل");
    workLoad();
  });
}
function workSheets(d) {
  return [
    {
      name: "تنفيذ المهام",
      rows: [
        [
          "اليوم",
          "الموظف",
          "المهمة",
          "النشاط",
          "المصدر",
          "المستفيد",
          "القناة",
          "الحالة",
          "الدقائق",
          "بدء",
          "انتهاء",
          "البيان",
        ],
        ...d.tasks.map((t) => [
          t.work_day,
          t.employee,
          t.label,
          WORK_ACTIVITY[t.activity],
          locName(t.source_location),
          t.target_location ? locName(t.target_location) : "",
          t.source_channel,
          WORK_STATE[t.state],
          t.minutes,
          t.started_at,
          t.ended_at,
          t.note,
        ]),
      ],
    },
    {
      name: "تحميل الأجر اليومي",
      rows: [
        [
          "اليوم",
          "الموظف",
          "حالة الاعتماد",
          "دقائق اليوم",
          "المسجلة",
          ...(d.can_cost
            ? ["أجر وقت العمل", "عمولة البيع", "الإجمالي", "غير موزع"]
            : []),
        ],
        ...d.days.map((x) => [
          x.day,
          x.employee,
          x.status,
          x.budget_minutes,
          x.logged_minutes,
          ...(d.can_cost
            ? [
                Number(x.base_cost),
                Number(x.commission),
                Number(x.cost_total),
                Number(x.unallocated),
              ]
            : []),
        ]),
      ],
    },
  ];
}
