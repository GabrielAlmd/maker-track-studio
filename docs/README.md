# Maker Track Studio documentation

## Use the app

- [Install Desktop](../apps/desktop/README-DISTRIBUTION.md) or [download the stable release](https://github.com/GabrielAlmd/maker-track-studio/releases/latest).
- [Record your first print](FIRST_PRINT.md), then [plan production runs](PRODUCTION_LIFECYCLE.md) or [import slicer estimates](SLICER_IMPORT.md).
- [Reconcile stock](INVENTORY_LEDGER.md#physical-stock-reconciliation) and [review reports or export data](REPORT_EXPORT.md).
- [Prepare a budget](BUSINESS_BUDGETS.md), [issue a proposal and manage the order](BUSINESS_PROPOSALS.md), or [record a Quick Sale](BUSINESS_QUICK_SALE.md).
- [Import spreadsheets](DATA_MIGRATION.md) or [back up, restore and get support](SUPPORT.md).

## Contribute

Start with [local setup and the project map](DEVELOPMENT.md) and the [contribution guide](../CONTRIBUTING.md).

| Working on | Reference |
| --- | --- |
| Production, Inventory or costing | [Shared contracts](architecture/CANONICAL_CONTRACTS_V1_1.md) and [regression examples](architecture/REGRESSION_GATES_V1_1.md) |
| Business Operations | [Business contracts](architecture/BUSINESS_V1_1.md), [module ownership](MODULE_ARCHITECTURE.md) and [legacy Sales](SALES_AND_ORDERS.md) |
| UI or onboarding | [Shared UI](architecture/SHARED_UI_CATALOGUE.md), [visual foundation](architecture/VISUAL_FOUNDATION.md), [Help Center](architecture/HELP_CENTER.md) and [setup guidance](development/setup-guidance.md) |
| Settings | [Settings sections and persistence](SETTINGS_ARCHITECTURE.md) |
| Packaging or release | [Desktop builds](../apps/desktop/README.md), [CI](CI.md) and [branching and releases](development/branching-and-releases.md) |

## Operate an installation

- [Deploy Self-Hosted on a trusted LAN](SELF_HOSTED.md) and [configure LAN access and TLS](LAN_SECURITY.md).
- [Recover SQLite, check backup compatibility or roll back](SQLITE_RECOVERY.md).
- [Find and interpret application logs](DIAGNOSTICS.md) or [check Desktop update behavior](architecture/DESKTOP_UPDATES.md).

[Release notes and qualification](ROADMAP.md#release-records) · [Screenshot catalogue](screenshots/README.md)
