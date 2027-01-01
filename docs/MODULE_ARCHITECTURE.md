# Built-in module architecture

Desktop and Self-Hosted load the same built-in modules into the API process.
The backend and frontend registries determine which modules ship in a build.
The **Settings > Features** preference controls how an installed module
appears and which operations it enables.

Business Operations uses the `sales_orders` module ID. Core Inventory owns
physical stock and reservations. Business owns the commercial links and
updates Inventory through the same SQLite transaction. See the
[Business Operations contract](architecture/BUSINESS_V1_1.md).

## Composition and lifecycle

- `apps/api/modules.Module` defines ID, module version, required core contract version, default feature state, owned backup tables, migration, HTTP routes, backup validation/deletion/restore, and a Print Job deletion guard.
- `apps/api/appmodules.Default` lists installed backend modules. Desktop startup migrates core tables, then migrates all installed modules in one SQLite transaction before registering routes. A failure names the module, rolls back the entire module transaction, and prevents HTTP startup.
- `module_versions` records installed module versions. An older build rejects a database or backup that requires a newer module version. An existing database without the ledger is migrated in place; no Sales IDs or rows are copied.
- `apps/web/src/modules/index.jsx` lists installed frontend descriptors. A descriptor supplies routes and navigation and may supply a feature setting, dashboard content and Print Job card content. Navigation, dashboard and Print Job card contributions render only when the persisted feature key is true. Routes remain registered when a feature is hidden, preserving existing deep links and API behavior.
- `apps/web/src/modules/translations.js` merges module translations into the core locales before i18n initialization.

The [Sales module declaration](../apps/api/modules/sales/module.go) defines the
current module version and required Core contract. Business Operations defaults
to disabled. Disabling it hides its contributions and gates new Quick Sale and
fulfilment writes. Registered routes, saved records, snapshots and backups stay
available to the local or authenticated LAN operator. A build composed without
Sales requires a workspace without retained Sales tables.

## Sales boundaries

| Boundary | Contract and owner |
| --- | --- |
| Production data | Core owns Models, Print Jobs, printers, filaments, purchases and cost inputs. Sales reads Model IDs/names and Print Job IDs, Model links, printed units and cost inputs through the existing core GORM models. Sales item `model_id` and allocation `print_job_id` remain nullable SQLite references; item names are snapshotted. |
| Production costs | Core exposes `LoadProductionCostConfig` and `CalculateProductionPrintJobCostState`. Sales uses those functions for live profitability and completion, so it uses the same cost rules as the Print Job API. Core cost logic does not import Sales. |
| Deletion | Core takes SQLite's writer lock, then asks registered modules to check Print Job deletion inside that transaction. Sales rejects deletion when an allocation references the job. Allocation writes use the same lock. |
| Sales persistence | `apps/api/modules/sales/storage` owns channels, orders, items and allocations. The module migrates their existing table names and constraints, so old rows, UUIDs, lifecycle states and frozen snapshots remain stable. |
| Sales API | `apps/api/modules/sales/api` owns Sales DTOs; `apps/api/modules/sales/handlers` owns Sales validation, routes, allocation, completion, summary and profitability rules. Existing HTTP paths and JSON fields are unchanged. |
| Backup | The core snapshot remains a whole SQLite database. The module validates Sales source tables and relationships before replacement, deletes Sales rows before core rows, and restores Sales rows after core Model and Print Job rows, all inside the existing import transaction. |
| Frontend | `apps/web/src/modules/sales` owns pages, components, service, pricing helper, Business dashboard, feature setting and translations. Core App, Layout, Dashboard, Settings and i18n consume module contributions. |

Sales owns no production-cost formula. A completed order's allocation costs and profitability remain frozen. A cancelled order retains allocations but releases active capacity. Model deletion preserves the item name snapshot; Print Job deletion is rejected while referenced. These rules remain unchanged by module enablement.

## Existing databases and backups

- Startup applies additive, idempotent Sales `AutoMigrate` to the existing Sales tables and Business-owned tables. The migration and module-version record commit together. A failure rolls back both. Existing Sales rows and completed snapshots are covered by migration regression tests.
- See [SQLite recovery](SQLITE_RECOVERY.md#compatibility-and-upgrade-procedure)
  for the current ZIP schema, the module version recorded in each migration and
  supported older backups.
- Import validates module data before changing the target and restores core and module rows in one transaction. It rejects a source or target with Sales legacy tables when Sales is not installed, and rejects a source ledger requiring a newer or unavailable module. This prevents an import from silently discarding retained module data. An older build should be used only with its compatible database or a backup made before the module upgrade.
- Feature preferences for modules absent from the current build are retained when installed feature settings are updated.
For update and rollback steps, see [backup and recovery](SUPPORT.md).

## Adding a built-in module

### Module author checklist

- **Composition:** Give the backend module a stable, unique ID and a positive version. Add it to `apps/api/appmodules/default.go`. Add the matching frontend descriptor to `apps/web/src/modules/index.jsx` and its translations to `apps/web/src/modules/translations.js`. The ID is also the persisted feature preference key. Keep the backend and frontend installed module lists in sync for a desktop build.
- **Versioning and migration:** Declare the required core contract version. Bump the module version for a persisted schema or data migration. Make migrations additive and idempotent, run only through the transaction passed to `Migrate`, and preserve existing table names and IDs. If an older build cannot read the upgraded data, let the version check reject it; do not silently downgrade or delete rows.
- **Table ownership:** List every module-owned table in `BackupTables`, including child tables. No two modules may claim one table. If the module takes ownership of tables from a build that predates `module_versions`, add those names to `legacyModuleTables` in `apps/api/modules/registry.go` so a build without that module rejects databases and backups containing its retained data.
- **Routes and data flow:** Register module HTTP routes in `RegisterRoutes` and use `modules.WithRequestDB` for request context. Put handlers, DTOs and validation in the module. Keep core handlers and pages dependent on generic registry hooks. Use a narrow core function for shared calculations; keep the embedded API on loopback and its CORS allowlist restricted to Wails and development origins.
- **Feature state:** Set the initial preference with `EnabledByDefault`.
  Preserve stored values and registered routes when the feature is hidden.
  Document any writes that require the feature to be enabled.
- **Backup and cross-domain operations:** Implement `ValidateBackup`, `DeleteBackup`, and `RestoreBackup` for owned data, including references to core rows. Validation happens before target replacement; deletion and restoration run in the existing import transaction, with module rows restored after core rows. Add a registry guard for any core deletion that module data must prevent; check it under the same writer lock as the write.
- **Frontend contributions:** Put pages, components, API service, translations and module-only helpers under `apps/web/src/modules/<module>`. Define route, navigation, feature setting, dashboard or Print Job card contributions as needed. Core screens render generic contributions, with loading, empty and error states handled by each module component. Validate numeric form input and show readable errors.
- **Verification:** Cover first install, existing SQLite data, migration failure rollback, older backups, unavailable/newer module versions, enabled and disabled presentation, and a build composed without the module. Run focused Go and frontend checks. Update the deterministic Playwright scenario and tracked screenshot for each affected visible state. Check desktop packaging separately when packaging behavior changes.

Modules share the workspace SQLite database.
