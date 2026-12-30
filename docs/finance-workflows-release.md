# Cashier catalogue workflows and financial workspace

The issue tab again opens an inline from/to transfer form with a searchable, priced catalogue,
quantities, assignee and notes. Historical vouchers remain visible, alongside task follow-up.
A one-time migration restores creation rights for jobs/custom profiles that had legacy issue
rights and no explicit new dispatch setting. Explicit zeros and location scope are retained.
No new rights are inferred on subsequent requests; administrators can edit them normally.

WhatsApp/Messenger selection retains the existing sales basket. Checkout asks for customer,
address, governorate, extra phone, warehouse, assignee, shipping, discount, payment label and
gifts selected from the pictured catalogue. It retains customer details across basket edits,
looks up existing customers by exact phone/code and validates the displayed total on the server.
Order intake still posts no stock or revenue. Existing assigned dispatch, immediate transfer
receipt, correction audit, tracking and one invoice at carrier handoff remain unchanged.

Accounting now provides a chosen day, calendar month or bounded range, with one database
snapshot supplying totals and all invoice/product/return/expense/withdrawal/void details.
Current-period returns are included even if the original sale was earlier. Dates use Cairo
calendar boundaries. Product revenues allocate actual discounted merchandise amounts to cents;
shipping is separate. Missing item detail or inconsistent invoice headers produce visible
reconciliation warnings. Stock movement and pending-order tabs provide further context.
Exports include all period rows; the invoice tab also offers filtered invoice export.

Analysis includes equal-length preceding-period comparison, daily trend, products by revenue
and quantity, source/branch/seller comparisons, and current stock with no sales in the period
(including checking bundle components). Canceled invoices do not inflate sales. Analyzed
history is the currently posted history; original canceled documents remain in the audit tab.

The user chose to exclude collection/carrier receivables for this release. No cash collection
or bank balance is inferred from sales. No profit is claimed without purchase costs; the
sales-minus-recorded-expenses indicator is explicitly labeled as an operating measure.
This is operational accounting/reporting, not a double-entry general ledger, purchasing,
supplier-payables, tax filing or a complete profit-and-loss system.

Validation: isolated PostgreSQL regression suites and DOM tests. Deployment requires a fresh
private logical business/schema backup, applying the timestamped migration and publishing the
matching UI. Verify live RPC totals against independent scoped sums and check deployed assets.
No production test sale or transfer is required to verify these read-only financial reports.
