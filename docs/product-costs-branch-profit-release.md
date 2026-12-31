# Product costing and branch operating results

Product costs now have a private workspace, filtered by supplier, category and status, including
old and stopped SKUs. Each variant has an append-only effective cost card: purchased finished
product or a recipe containing contents, container, lid, label, packaging, labor, inbound freight,
normal yield loss and custom components. Mass, volume and count units are validated; unknown
cost is distinct from an actual zero price. Shared materials can be edited and copied into cards;
existing card snapshots do not change. Copying cards and importing component rows from Excel/CSV
are supported, with a preview, server validation, atomic batches and idempotent requests.

Inventory uses a per-location moving weighted value ledger. Existing quantities start unvalued,
without changing physical stock. Authorized managers explicitly approve opening quantity/value;
priced receipts supply actual finished-unit costs. Ordinary receipts can use an effective approved
card only as an explicitly estimated basis. Unknown fractions stay unknown. Sales and gifts capture
the basis when stock leaves; subsequent card edits never recost old sales. Transfers carry value to
the destination when dispatched, including audited corrections. Partial order cancellation restores
the captured basis; online revenue still occurs only when fully handed to shipping. Refunds use the
original sale basis. Bundles use the stored physical component recipe. Historical invoice/gift costs
can be approved explicitly only when missing; the reason and actor are retained, and this basis is
labeled as historical/estimated rather than replacing known actual costs or current inventory.

Branch contracts support fixed rent, commission or both, with effective periods and an explicit
commission base. Rent can be daily, calendar-month prorated, or allocated over a fixed event period.
Charges support dated expenses, transport linked to dispatch tasks, additional event commissions,
and actual settlements replacing contractual amounts for the same category/dates. Linked original
expenses are excluded once to prevent duplication. A transport trip or a shared overhead expense
can be split manually among locations. A shared recorded source expense is replaced by the whole
allocation, and canceling that allocation restores its original posting. Shares cannot be individually
canceled. External sales-discount settlements are separate from invoice discounts already counted.
Gifts and inventory writeoffs are costed from movements and should not be entered again as charges.

Branch offers support dated target products, minimum quantities, percentage/amount cuts or a physical
gift, and branch/WhatsApp/Messenger channels. The existing maximum-financial-discount rule is retained;
monetary discounts do not stack. Sales/orders retain accepted offer snapshots, including dispatch after
expiry. Campaign invoice items require cancellation and reissue to change eligibility. Reports include
current-period campaign refunds, and equal-length whole-branch comparisons are descriptive, not causal.

Financial reports expose product gross margin and branch operating results only to cost/branch-account
viewers with reporting access. Product gross margin excludes gifts, external discount settlements and
branch expenses. The operating result includes these recorded costs, shipping revenue/cost, and known
inventory losses. Missing bases withhold a final result, while estimated/historical rows remain labeled.
Exports include branch summaries, detailed product/invoice costs, refunds and gifts. Ordinary reports
retain invoices, sales channels, products and daily/monthly detail. Clearing a session clears private
cost/profit state; private tables and helper functions have no anonymous/authenticated direct access.

This release does not infer cash collection, carrier receivables, taxes, supplier balances or unrecorded
costs. It is not a double-entry general ledger. Personal/salary product withdrawals retain their separate
classification. Actual costs, opening inventory values, branch contracts and expenses must be entered
from the business records before relying on complete operating results.

## Validation and activation

- `npm test`: DOM flows, customer identity, sources, priced catalogue, costs/material editing,
  unit compatibility, unknown values, a real XLSX round trip preserving leading-zero codes,
  offer cart invalidation, overhead allocation and branch agreement forms.
- `POS_SCHEMA_SNAPSHOT=... npm run test:finance`: existing fulfillment regressions plus complete
  period totals, source/seller filters, historical refunds, scope and reconciliation.
- `POS_SCHEMA_SNAPSHOT=... npm run test:costs`: isolated PostgreSQL migration replay and business
  checks for cost versions, conversions, receipt averages, sale/gift snapshots, returns/void,
  transfer values/corrections, partial online cancellation, bundles, incomplete/historical bases,
  atomic import, rent proration, settlements, source expense deduplication, shared allocations,
  promotion totals/eligibility, online offer snapshots, refund reports and permissions.

Apply `20261230214223_cashier_finance_workspace.sql` before
`20261230235913_inventory_costs_branch_profit.sql`. Preserve a fresh private logical backup of the
public application schema/data and current production source first. Backup exclusions: Auth credentials,
Storage binaries, temporary customer login/QR tokens, telemetry, and WhatsApp integration secrets/outbox.
Verify record/quantity preservation and authenticated read-only reports after migration, then publish
matching UI assets. Do not create production test sales or inventory movements to smoke-test this release.
