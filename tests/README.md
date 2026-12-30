# Operations regression checks

`npm ci && npm test` runs the DOM and receipt regression suite and generates a synthetic OOXML workbook in the OS temporary directory. The tests load the actual cashier scripts without connecting to Supabase. Telephone numbers and formula-like text remain strings in Excel.

`POS_SCHEMA_SNAPSHOT=/private/path/schema.json npm run test:db` starts an isolated, in-memory PostgreSQL instance through PGlite, loads the schema-only snapshot, applies the migration, runs the synthetic fixtures in a rolled-back transaction, and reapplies the migration to check repeatability. It never connects to a live database. The snapshot is intentionally excluded from Git. The snapshot format contains arrays `tables`, `sequences`, `constraints`, `functions`, `views`, `triggers`, and `indexes`, collected from PostgreSQL catalogs with read-only queries. Supabase Auth is represented by a local test identity function; no real accounts are loaded. The external WhatsApp notification trigger is disabled in the local harness.

Covered database behavior:

- Partial, full and previously canceled returns; original invoices and returns retained.
- Repeat cancellation and repeat sale requests; no double stock movement.
- Bundle components and gifts; discounted return allocation and loyalty reversal.
- Cancellation excluded from day reports, staff reports and sales bonuses.
- Daily wages from unique attendance days, monthly wages, manual attendance edits and deletion, audit history.
- Advances deducted once; manager-controlled bonus rates; unauthorized sellers rejected.
- POS-only products, opening balances, supplier mappings and public catalogue exclusion.

Browser print-to-PDF and camera QR scanning still require a device smoke test after the reviewed database migration is applied to a staging environment. The automated DOM suite checks the corresponding controls and receipt content, rather than a physical printer or camera.
