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
  ])
    await db.exec(
      fs.readFileSync(new URL("../db/" + file, import.meta.url), "utf8"),
    );
  console.log("Cost and branch migrations compiled.");
  await db.exec(
    fs.readFileSync(new URL("./costs.sql", import.meta.url), "utf8"),
  );
  console.log("Cost and branch checks passed.");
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
