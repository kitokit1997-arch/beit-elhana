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
  console.log("Fulfillment migration compiled.");
  await db.exec(
      fs.readFileSync(new URL("./fulfillment.sql", import.meta.url), "utf8"),
    );
  console.log("Fulfillment database checks passed.");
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
