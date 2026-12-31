# Approved operations workspace release

Scope: assigned-worker invoice access; explicit collections and carrier observations; correct drawer
ownership and electronic destinations; unknown historical collections; current stock value at sales
prices and recorded weighted cost; priced receipts with exact freight allocations; branch-linked
transport; printed-material catalogue, dimensions, private artwork, quantity/value movements,
packing consumption and threshold notifications; actual daily task time, payroll cost snapshots,
warehouse receiving service and auditable allocations; branch versus online cost centers; effective
branch contracts, overhead allocation and operating results; responsive ten-section navigation and
permission-aware dashboard. Preserve all existing data and historical cost snapshots.

Supplier freight is capitalized once. Receiving employee time is a warehouse-service operating
cost, never capitalized. Print labels incorporated in finished product cost are not expensed again;
order inserts and wastage can be separate expenses. Record a cash collection only with its actual
date, account and recipient; neither shipping nor delivery implies payment. Do not backfill guessed
collections or costs. Approve daily wage allocations from actual activity and preserve unassigned
amounts. Shared distributions replace their source cost rather than duplicating it.

Implementation must include isolated database regressions, DOM checks, scoped read-only production
checks, pre-change private logical backup, matching code/schema publication, then a retained
post-change archive. All external activations and private Library backups are explicitly authorized
in the conversation. No production test sales or stock/print movements.

## Validation and activation

Run `npm test` and `POS_SCHEMA_SNAPSHOT=/private/path/to/original-schema.json npm run test:workspace`.
The schema is a private pre-operations schema definition with no customer rows and is intentionally
not committed. The workspace regression replays all deployed migrations and this release in an
isolated PGlite database, then rolls back synthetic business transactions. It covers assigned worker
access, revenue versus collection, account-holder cash, fees/refunds/voids and retained cancellation,
cash versus electronic expenses, freight conservation, physical valuation, print consumption and
threshold alerts, day wages, receiving service, allocations, branch/source filters and private helpers.
DOM checks exercise receipts, intake, costs, role filtering, ten-section navigation, employee and
printed-material forms, exports and actual expense payment metadata. These are functional checks;
no visual browser or production test sale is implied.

Activate the four new migrations in timestamp order, then publish the matching POS assets. Confirm
production readiness, exact commit and public alias; compare deployed assets to reviewed bytes.
Take pre-release and post-release private application backups including schema, business tables,
source and SHA-256 manifests. Exclude Auth credentials, bearer/integration secrets, queues and
Storage binaries. Backups are logical application snapshots, not full Supabase PITR/Auth/Storage.
Do not replace production data with test fixtures or reapply earlier migrations.

## Required business setup

Existing costs and history remain intact. Printing opening quantities, artwork, dimensions and reorder
thresholds must come from an actual count; no amounts are inferred. Set actual drawer/account owners
and electronic destinations. Used accounts keep their historical method and owner; deactivate and
create a new account on handover. Historical online invoices remain unconfirmed until real collection
is entered. Daily labor needs payroll rate, paid days and hours, actual attendance/time and approval.
Receiving time stays warehouse service. Unassigned time remains visible. Accrued branch charges do
not assert cash payment; actual paid expenses record their method separately. Link existing freight,
wage or shared expense sources rather than entering the same cost twice. Profit depends on entered
costs and charges; this release is an operational management system, not statutory general ledger,
accounts payable, tax or bank reconciliation software.
