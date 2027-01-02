# Phase one: operational actions and confirmation-only fulfillment

Scope is permissions and approved quantities only. No inventory reservation, historical sale import,
new backdating workflow, purchase orders or chat is introduced in this release.

Separate creation, management, cancellation, tracking, stock correction, export and existing invoice
date-edit actions refine the original page permission levels. Managers keep full access. Seller and
warehouse jobs retain branch sales and unrelated existing duties, but lose general online creation,
transfer planning and legacy direct issuing. Assigned tasks remain readable; execution is a separate
permission and is limited to the assigned person. An unassigned Online Agent preset lets the owner
select the actual online operator; no employee identity or additional location access is guessed.
Product-cost visibility continues to use the existing Costs and Branch Accounts permissions.

The public confirmation endpoint accepts only a task, optional item identity, approved revision and
idempotency key. It derives full remaining quantities on the server. The older quantity-bearing RPC
is revoked from public callers and also rejects partial quantities internally. Task edits and
reassignments advance a revision; a worker must reopen and review changes before confirming.
Authorized planners can revise pending transfer counts with a reason and audit notification. Executed
counts retain their separate higher-privilege correction workflow. No physical deduction occurs
while planning or editing; actual confirmation still posts stock atomically once.

Job and custom-profile changes are audited privately. Existing public customer order access is
preserved while staff order reads are limited to their locations. Exports require an independent
action and a current server authorization check. This controls application export functions; readable
screen data can still be manually copied. Access refreshes on return and periodically, with fresh
server checks for all mutations even before the UI refreshes.

Validation: existing finance, sales and fulfillment regressions; isolated action/scope/stock/revision
and audit checks, including authenticated-role RLS checks; DOM source filters and quantity controls.
No production test transactions. Save pre/post-release private application backups, activate the
single migration, publish matching assets and verify the live deployment and retained stock/history.
