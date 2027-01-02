import fs from "node:fs";
import { db } from "./load-schema.mjs";
try {
  await db.exec(
    "insert into locations(id,name,is_main) values('main','مخزن اختبار',true)",
  );
  for (const file of [
    "20261230142232_fulfillment_online_workflow.sql",
    "20261230214223_cashier_finance_workspace.sql",
    "20261230235913_inventory_costs_branch_profit.sql",
    "20261231125055_online_collections_cash_control.sql",
    "20261231125308_receipt_freight_print_inventory.sql",
    "20261231125614_daily_work_cost_centers.sql",
    "20261231154019_cost_center_reporting_workspace.sql",
    "20270102162611_sales_stock_validation.sql",
  ])
    await db.exec(
      fs.readFileSync(new URL("../db/" + file, import.meta.url), "utf8"),
    );
  await db.exec(
    fs.readFileSync(
      new URL("./operations-workspace.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    fs.readFileSync(new URL("./sales-stock.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    'insert into jobs(key,name,all_locs,perms) values(\'gm\',\'مدير\',true,\'{"sell":3,"ord":3,"rep":3,"dispatch_plan":3}\'),(\'sales_rep\',\'مندوب مبيعات\',false,\'{"sell":2,"ord":2,"stock":1,"dispatch_plan":2}\'),(\'warehouse\',\'أمين مخزن\',false,\'{"sell":2,"ord":2,"move_issue":2,"stock":1,"dispatch_plan":2}\')',
  );
  await db.exec("create policy orders_read on orders for select to authenticated using(customer_id=auth.uid() or my_perm('ord')>=1)");
  await db.exec(
    fs.readFileSync(
      new URL(
        "../db/20270102193437_operational_action_permissions.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  console.log("Access migration compiled.");
  await db.exec(
    fs.readFileSync(new URL("./access.sql", import.meta.url), "utf8"),
  );
  console.log(
    "PASS: permission hardening, action-level guards, scoped reads, fixed-quantity confirmation, stale revisions, retry safety and audit.",
  );
} catch (e) {
  console.error(e.message, e.where || "", e.detail || "");
  process.exitCode = 1;
} finally {
  await db.close();
}
