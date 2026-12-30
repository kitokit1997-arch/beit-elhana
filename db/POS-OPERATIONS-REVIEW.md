# Cashier operations release review

This change is prepared on `codex/pos-operations-upgrade`. Do not merge or apply to the live database before owner approval. The storefront and cashier share the same database.

## Resulting behavior

| Area | Behavior |
|---|---|
| Invoice cancellation | Cancels a posted invoice even when returns exist. Stores reason, actor and time; retains invoice, items, returns and movements. Reverses net stock once, including bundle parts and gifts. Excludes canceled sales from sales, payroll bonus, customer tier and branch reports. |
| Payroll | Monthly or daily base; daily base equals eligible attendance days × day rate. Separate sales percentage, bonuses, deductions, salary product withdrawals and cash advances. No additional absence charge for daily workers. Rates have effective months and existing approved salary snapshots remain unchanged. |
| Attendance | Existing manager add/edit/delete controls remain available for today or past dates. Adds a private audit trail and clears stale GPS coordinates after administrative edits. |
| Receipts | Seller name and fixed code, customer name/telephone/fixed code where recorded, and sales channel appear in HTML/print, PNG and WhatsApp content. |
| Sale source | Branch inventory selection remains independent from branch/WhatsApp/Facebook sales source. Online sales still deduct the chosen stock location. |
| Catalogue | A manager can add a POS-only product with size, code, category, price, image URL, description, supplier and optional opening balance. Existing public products retain visibility; private products cannot be ordered through the public order API. |
| Inventory | Supplier and branch filters can be combined. Supplier mapping identifies the product's associated suppliers, not physical stock ownership or purchase-batch costing. |
| Customer selection | Telephone, customer code or QR link lookup and camera scan are available before building the cart. Purchases continue to use the existing customer/loyalty identity. |
| Export | Per-list exports and a global export center; real .xlsx, print/save PDF, and PNG pages (ZIP for multiple pages). Exports are limited to the account's existing permissions. |

## Review and rollout

1. Compare current live function definitions with the reviewed baseline before applying the migration; rebase changes if another release has altered them.
2. Take a database backup and apply `2026-12-29-pos-operations.sql` to an isolated staging copy first. It requires the staff-pay schema already present on the reviewed installation (defined by `2026-12-30-1-pay.sql`). The filename dates are not the dependency order.
3. Run the regression SQL against the staging schema, then smoke-test cashier sale, QR customer lookup, PDF/PNG output, a daily salary and a cancellation with a partial return on an Android device.
4. After owner approval, apply the transactional database migration before deploying the matching cashier/storefront code. Then repeat the non-destructive smoke checks.

Cash advances record an amount already delivered; this feature does not initiate a payment or create a duplicate expense in the cash drawer. Old invoices receive seller codes from the stable employee record on read; new invoices snapshot the code when posted. Already approved payroll months are snapshots and must be explicitly reopened to incorporate later corrections.

No production invoice was canceled and no live database migration was applied during development.
