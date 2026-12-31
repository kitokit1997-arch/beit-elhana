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

# Fulfillment and online workflow

`POS_SCHEMA_SNAPSHOT=/private/path/current-schema.json npm run test:fulfillment`
loads a schema snapshot containing the first operations release, seeds synthetic locations,
then applies `db/20261230142232_fulfillment_online_workflow.sql` locally. It tests:

- Plans and manual/website intake never move stock or recognize sales.
- Assignment-only access for an active worker with no global warehouse permissions.
- Per-line dispatch, whole-task dispatch, immediate destination receipt, actor/time audit and retries.
- Quantity corrections preserve the original plan and move only the difference; shortages roll back the batch.
- Online prices, old POS-only products, gifts, discount, shipping and secondary phone.
- One invoice at dispatch, attributed to the intake employee; delivery creates no second invoice or stock move.
- Online loyalty on delivery, invoice void reversal, private customer code on receipts.
- Website auto-assignment, coordinator confirmation, retries and hidden product exclusion.
- Shipped cancellation requires physical return confirmation and the cancellation permissions.
- Source-specific financial totals, bonus excluding shipping, private helper/table grants and RLS.
- Targeted in-app notifications without access to global notifications, and tracking URL validation.

The DOM suite also loads the real fulfillment module and checks worker/coordinator permission branches,
remaining-quantity inputs, confirmation dialogs, website approval, the online intake form, all 27 governorates,
source filters, tracking links and export rows. No real orders are created by either test suite.

# Catalogue workflows and financial workspace

`POS_SCHEMA_SNAPSHOT=/private/path/pre-fulfillment-schema.json npm run test:finance`
replays both previous migrations, seeds a legacy issue job and an explicitly disabled job,
then applies the financial/workflow migration in isolated PostgreSQL. It reruns the full
fulfillment suite against the new functions, then verifies Cairo day/month boundaries,
returns from older sales, canceled invoices and returns, branch access, exactly reconciled
product allocations including fractional cents, shipping exclusion, separately reported
product withdrawals, complete calendar months and more than 1,000 invoices. It also checks
online customer lookup permissions and stale-price checkout rollback. No real business data
is used. The DOM suite covers preservation of the sales basket and checkout customer details,
percentage discounts, searchable/priced transfer products, active Open Day destinations,
daily/monthly controls, accounting drill-down, exports and sales-analysis presentation.
