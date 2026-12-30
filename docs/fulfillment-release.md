# Assigned stock fulfillment and unified online orders

Recording a transfer or an online order now creates a task for a chosen active employee. Stock moves only when that employee confirms an item or the remaining list. Transfer quantities immediately enter the destination balance. Later corrections move the difference and retain the original plan, execution history, reason, actor and timestamp.

WhatsApp and Messenger intake share the online window with website orders. The form records customer name, governorate, address, primary/optional phone, catalogue prices, discounts, gifts, shipping and the assigned worker. Tracking carrier, code and HTTP(S) link are available for both online shipments and transfers. Manual entry is provided; this change does not connect to WhatsApp or Messenger APIs.

A completed online dispatch records one financial invoice at the moment of warehouse handoff to the carrier. Customer delivery changes status and awards loyalty once. The intake employee receives manual online sales attribution; the warehouse worker remains separately recorded. Website revenue remains separate from staff sales bonuses. Reports distinguish order registration dates from sale/dispatch dates and return dates, with site/WhatsApp/Messenger subtotals and Excel/PDF/PNG exports.

## Permissions

| Operation                                                                           | Permission                                                                |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Read / create or assign transfer plans                                              | `dispatch_plan` level 1 / 2 and source location scope                     |
| Correct dispatched transfer quantities / set website warehouse and default assignee | `dispatch_plan` level 3                                                   |
| Online intake, approval, assignment, delivery status                                | `ord` level 2 and source location scope                                   |
| Execute stock dispatch                                                              | Active employee assigned to that task; no global warehouse grant required |
| Cancel pending online order                                                         | `ord` level 2                                                             |
| Cancel dispatched online order after physically receiving goods back                | `ord` level 3, and `rep` level 3 if booked                                |
| Online financial report                                                             | `online_rep` or `rep` level 1, scoped by location                         |

Managers inherit permissions. Existing non-manager jobs are not silently elevated. The default warehouse starts at `main`, without an assumed employee; select the actual warehouse and worker in **تكليفات الصرف → إعداد التجهيز**. Existing pending website orders can be assigned from their detail dialog. Old `out_for_delivery` records without an invoice can be explicitly assigned to finish the new dispatch confirmation. Historical delivered invoices are retained and not backdated.

## Validation and rollout

The database and DOM checks run against isolated PostgreSQL/PGlite schema copies and synthetic data, never against production business rows. Recheck the production head and schema, capture a fresh private business/schema backup, apply this migration, then merge/deploy the reviewed UI. Verify the receipt, a tiny transfer and a staged online shipment using explicitly designated test records. PDF saving and physical camera/printing behavior need device verification.

The legacy immediate-issue endpoint and online use of `app_sell_pay_v7` reject stale sessions and direct users to the task workflow. Normal branch sales and goods receipts retain their previous endpoints. A dispatched shipment cannot silently restore stock through the normal order-cancel button; physical return confirmation is required. Reversing a migration after real dispatches is unsafe; preserve the new ledger and use a forward fix. No production database migration or main-branch merge is included in this review branch.
