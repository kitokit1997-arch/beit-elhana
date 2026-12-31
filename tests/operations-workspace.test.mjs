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
  ])
    await db.exec(
      fs.readFileSync(new URL("../db/" + file, import.meta.url), "utf8"),
    );
  console.log("Workspace migrations compiled.");
  if (fs.existsSync(new URL("./operations-workspace.sql", import.meta.url)))
    await db.exec(
      fs.readFileSync(
        new URL("./operations-workspace.sql", import.meta.url),
        "utf8",
      ),
    );
  console.log("Workspace checks passed.");
} catch (e) {
  console.error(
    e.message,
    e.where || "",
    e.detail || "",
    e.position
      ? e.query?.slice(Number(e.position) - 150, Number(e.position) + 150)
      : "",
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
