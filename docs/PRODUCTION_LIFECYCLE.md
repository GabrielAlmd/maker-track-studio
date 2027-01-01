# Production lifecycle (INV-03)

1. In **Print Jobs > Plan production**, add a run for each physical plate.
   Enter its models and quantities, or [import slicer estimates](SLICER_IMPORT.md).
2. Save the plan. Reopen it and start the run on the printer you use.
3. Record actual time, labor, measured material and the accepted and rejected
   pieces. Complete, fail or cancel the run.
4. Add a new run for a physical reprint. Check accepted pieces and measured
   consumption in [Inventory](INVENTORY_LEDGER.md).

This workflow is available in both distributions with Business Operations
disabled. **Add Print Job** creates a legacy record with unverified output.
Use a [physical count](INVENTORY_LEDGER.md#physical-stock-reconciliation)
to establish the current stock balance.

## States and quantities

- `planned → in_progress | cancelled`
- `in_progress → completed | failed | cancelled`
- Terminal executions cannot reopen, change quantities/materials or be deleted.
  Their source IDs remain available for Inventory and commercial references.
- Every item has positive planned units, with attempted at most planned and
  accepted + rejected at most attempted. Terminal counts must reconcile exactly.
- Failed/cancelled runs accept zero units. Their measured material remains
  consumed. Estimated grams never represent recorded physical consumption.
- Material weights are finite, positive and at most 1e9 grams. Included waste
  stays part of the total; the existing financial waste factor is cost-only.
- Completing a verified catalog item credits its accepted pieces to Inventory.
  See [finished goods](INVENTORY_LEDGER.md#finished-goods) for source tracing,
  reservations, dispatch and stock reconciliation.

Terminal runs retain their original output and source IDs. Use a new run to
record a reprint and a physical count to reconcile a shelf discrepancy.

## API contract

`POST /v2/production/jobs`, `GET /v2/production/jobs/:id`, and
`PUT /v2/production/jobs/:id` expose an aggregate. Writes contain:

```json
{
  "operation_id": "UUID generated once for this save attempt",
  "expected_revision": 0,
  "printer_id": "existing printer UUID",
  "print_date": "2026-11-17T00:00:00Z",
  "runs": [{
    "status": "planned",
    "labor_hours": 0,
    "print_time_minutes": null,
    "items": [{"planned": 2, "attempted": 0, "accepted": 0, "rejected": 0}],
    "materials": []
  }]
}
```

New runs/items/materials omit IDs; Go generates UUIDs. Subsequent writes send
the returned stable IDs and latest job revision. Responses contain job ID,
revision, run/item/material IDs and the operation ID. The same operation and
payload returns the exact committed response, including after backup restore.
Reusing the operation with changed content or a stale revision returns 409.
Omitting an existing run/item/material, supplying another parent's ID, or
changing terminal execution data also returns 409 without partial writes.
All reads/checks/writes and the replay record share SQLite's writer transaction.

Runs contain at most 100 items and 100 material rows, jobs at most 100 runs.
Counts and durations are bounded at 1e9, labor at 1e6 hours. Planned runs may
contain estimated material only and no actual time/labor. Blank duration is
unknown, distinct from measured zero. A job's printer is fixed after creation.
Recorded material cannot be erased or reduced after execution starts.

The current single-model API remains supported for legacy records. Reads of
new jobs expose `workflow_version: 2`, `legacy_write_supported: false`, revision,
no singular model ID and an accepted-unit total in the legacy count projection.
Their legacy job/material mutations are rejected. Core UI opens the run editor;
legacy Sales allocation cannot use their null singular model. #23 owns the
run-item allocation adapter and mixed-model financial attribution. Existing
commercial snapshots and legacy cost behavior remain unchanged.

In **Print Jobs**, select a model in **Filters** or search by its Catalogue
name to find legacy jobs and Production v2 runs linked to that model. A mixed
plate appears once in the results for each of its linked models. **Models**
uses the same links for the **Print Jobs** count and usage filters, including
planned and terminal runs. See the [Catalogue model usage contract](architecture/CANONICAL_CONTRACTS_V1_1.md#catalogue-model-usage-and-print-job-history).

## Migration, backups and rollback

Startup and older-backup restore create one synthetic `legacy_unverified`
run and item for each historical job. The original job and material IDs, reported
quantities and material links are preserved. Accepted output and opening stock
require verification.

Backup restore validates production relationships and restores runs, items,
material links and retry receipts in one transaction. The `core_production`
marker in `module_versions` lets older builds detect an incompatible workspace
independently of Business module composition.

See [SQLite recovery](SQLITE_RECOVERY.md#compatibility-and-upgrade-procedure)
for the schema history and [backup and recovery](SUPPORT.md) for rollback steps.

## Slicer estimates (INV-10)

See [supported slicer imports](SLICER_IMPORT.md) for editable plate/model and
material estimates. Runs now expose nullable `estimated_time_minutes`, separate
from actual time. Backup schema 19 adds this nullable column without changing
historical values or IDs; older backups restore it as unknown.
