import fs from "node:fs";
import { db } from "./load-schema.mjs";
try {
  await db.exec(
    "insert into locations(id,name,is_main) values('main','مخزن اختبار',true)",
  );
  await db.exec(
    fs.readFileSync(
      new URL(
        "../db/20261230142232_fulfillment_online_workflow.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    "insert into jobs(key,name,perms) values('legacy','صلاحية قديمة','{\"move_issue\":2}'),('explicit-off','إيقاف صريح','{\"move_issue\":2,\"dispatch_plan\":0}');insert into profiles(user_id,username,role,job,location_id,locs) values('77777777-7777-4777-8777-777777777777','legacy-worker','branch','legacy','main','{main}')",
  );
  await db.exec(
    fs.readFileSync(
      new URL(
        "../db/20261230214223_cashier_finance_workspace.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  console.log("Finance migration compiled.");
  await db.exec(
    fs.readFileSync(new URL("./fulfillment.sql", import.meta.url), "utf8"),
  );
  console.log(
    "Existing fulfillment regressions passed with the new migration.",
  );
  await db.exec(
    fs.readFileSync(new URL("./finance.sql", import.meta.url), "utf8"),
  );
  console.log("Finance database checks passed.");
} catch (e) {
  console.error(
    e.message,
    e.where || "",
    e.detail || "",
    e.position
      ? e.query?.slice(Number(e.position) - 120, Number(e.position) + 120)
      : "",
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
