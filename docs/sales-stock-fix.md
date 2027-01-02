# Sales stock validation release

A zero balance, unknown balance or exhausted basket capacity disables every add button and product
pick in branch, WhatsApp and Facebook sales. Barcode/keyboard, card and both basket step controls
share one availability rule. Physical demand combines direct items, bundle components, manual gifts
and the selected automatic campaign gift, including campaigns becoming eligible on the next unit.
Explicitly recorded zero sale prices remain valid; missing/inactive/invalid prices are rejected in
both the frontend and core sale RPC, including legacy callers.

The branch selector and online fulfillment warehouse are synchronized. Changing warehouse retains
the draft for review, with refreshed local availability; no silent removal of items occurs. Stock,
active products, bundle mappings and eligible campaign configuration refresh every 15 seconds while
the sales page is active, on focus/return and manually. Full preflight runs before registration.
Failed refresh blocks additions and new submissions. Session and request sequencing reject stale
responses; invoice/order retries preserve their original idempotency key and retrieve prior success
without revalidating today's stock. Online registration checks aggregate physical demand on the
server while preserving the agreed flow: no reservation/deduction before actual warehouse dispatch.
Existing pending orders and public storefront behavior are preserved.

Validation: DOM checks for branch/online zero stock, maximum quantity, gifts, bundles, missing versus
explicit-zero prices, keyboard picks and stock-change rendering; isolated replay of all database
migrations plus operational regressions; physical demand, zero price, no-reservation and request
retry tests. Production checks are read-only. Take fresh private application backups before activation
and after publication, preserving actual costs, balances and sales. No production test transactions.
