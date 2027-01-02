/* Scoped action permissions and confirmation-only warehouse UI. */
const AP = { epoch: 0, pending: false };
function accessReset() {
  AP.epoch++;
  AP.pending = false;
}
async function accessRefresh() {
  if (!S.me || document.hidden || AP.pending || saleBusy || SS.saving) return;
  const me = S.me,
    epoch = AP.epoch;
  AP.pending = true;
  try {
    const { data, error } = await sb.rpc("app_my_capabilities");
    if (error || S.me !== me || epoch !== AP.epoch) return;
    if (!data || !data.role) {
      clearLocal();
      renderLogin("الحساب موقوف أو صلاحياته اتغيرت؛ سجل الدخول مرة أخرى");
      return;
    }
    const stable = (x) =>
      JSON.stringify(
        Object.entries(x || {}).sort(([a], [b]) => a.localeCompare(b)),
      );
    if (
      data.role !== me.role ||
      stable(data.perms) !== stable(me.perms) ||
      JSON.stringify([...(data.locs || [])].sort()) !==
        JSON.stringify([...(me.locs || [])].sort()) ||
      data.location_id !== me.location_id
    ) {
      clearLocal();
      await boot();
      toast("تم تحديث صلاحيات حسابك؛ راجع الشاشة قبل متابعة العمل");
    }
  } catch (e) {
  } finally {
    if (epoch === AP.epoch) AP.pending = false;
  }
}
setInterval(accessRefresh, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) accessRefresh();
});
window.addEventListener("focus", accessRefresh);
async function accessAudit() {
  try {
    const data = await ppRpc("app_permission_log");
    ppSheetOpen(
      "سجل الصلاحيات",
      `<h2>سجل تعديل الوظائف والصلاحيات</h2>${finTable(
        ["الوقت", "المسؤول", "النوع", "المرجع", "التغيير", "السبب"],
        data.map((x) => [
          esc(wfAt(x.at)),
          esc(x.actor_name),
          esc(x.subject_type === "job" ? "وظيفة" : "موظف"),
          esc(x.subject_name || x.subject_key),
          esc(
            Object.keys(PERM_T)
              .filter(
                (k) =>
                  Number(
                    (x.before_data?.perms || x.before_data || {})[k] || 0,
                  ) !==
                  Number((x.after_data?.perms || x.after_data || {})[k] || 0),
              )
              .map(
                (k) =>
                  PERM_T[k] +
                  ": " +
                  Number(
                    (x.before_data?.perms || x.before_data || {})[k] || 0,
                  ) +
                  " ← " +
                  Number((x.after_data?.perms || x.after_data || {})[k] || 0),
              )
              .join("، ") || "بيانات الوظيفة أو الفروع",
          ),
          esc(x.reason),
        ]),
      )}<button class="btn ghost" data-x>إغلاق</button>`,
    );
  } catch (e) {
    toast(e.message, true);
  }
}
function accessEditQuantities(t) {
  const req = uid();
  ppSheetOpen(
    "تعديل كميات التكليف",
    `<h2>الكميات المعتمدة لتكليف #${num(t.task_no)}</h2><p>التعديل يحدّث الطلب دون خصم مخزون، ويشعر المنفذ بالمراجعة. المنصرف بالفعل له تصحيح مستقل.</p>${t.items.map((i) => `<label>${wfLineName(i)} · صُرف ${num(i.dispatched_qty)}<input type="number" min="${Math.max(1, i.dispatched_qty + 1)}" max="999999" data-planqty="${i.id}" value="${i.requested_qty}" ${i.dispatched_qty === i.requested_qty ? "disabled" : ""}></label>`).join("")}<label>سبب التعديل<textarea id="accessqtyreason"></textarea></label>${ppButtons("حفظ وإشعار المنفذ")}`,
  );
  ppBusy($("#ppok"), async () => {
    const items = [
      ...document.querySelectorAll("[data-planqty]:not(:disabled)"),
    ].map((e) => ({ item_id: e.dataset.planqty, qty: Number(e.value) }));
    await wfRpc("app_fulfillment_quantities", {
      p_task: t.id,
      p_items: items,
      p_revision: t.revision,
      p_reason: $("#accessqtyreason").value,
      p_request: req,
    });
    closeSheet();
    toast("اتعدلت الكميات؛ يلزم مراجعتها قبل التنفيذ");
    await wfOpenTask(t.id);
  });
}
