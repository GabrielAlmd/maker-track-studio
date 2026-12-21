# Shared UI component catalogue and UX standards

Use this guide when changing a screen or interaction in the interface shared
by Desktop and Self-Hosted. The [canonical architecture and costing
contracts](CANONICAL_CONTRACTS_V1_1.md) govern data ownership, authoritative
calculations and recovery. The examples below describe existing entry points
and fixtures. The interaction standards also guide future changes to screens
that have yet to adopt them.

Use the [approved visual foundation](VISUAL_FOUNDATION.md) for spacing, typography, semantic tokens, icons and visual data patterns.

## Component ownership and reuse

Start with the closest screen and its tests. Reuse a component as it is when
the interaction matches. Add a small variant when the semantics and keyboard
behavior match and only presentation, labels or the data adapter differ. Keep
a wrapper in the owning domain when it supplies entity labels, eligibility,
validation or provenance. Create a separate component when the user's task or
state transitions differ. Describe that difference and the consumers in the PR.
Core components and services are available to optional modules. Business-specific
fields, commands and rules stay in Business.

| Owner and component | When to use it | Existing example |
| --- | --- | --- |
| Shared UI · [PageHeader](../../apps/web/src/components/ui/PageHeader.jsx), [KpiCard](../../apps/web/src/components/ui/KpiCard.jsx) | Use the header for the title, description and page actions. Use KPI cards for summary values and related drill-down links. | Inventory and Dashboard |
| Shared UI · [SectionHeader](../../apps/web/src/components/ui/SectionHeader.jsx) | Use the shared section heading with optional supporting text, action and divider. Set the heading level for the page hierarchy. | Dashboard and Order Activity |
| Shared UI · [ComparisonBar](../../apps/web/src/components/ui/ComparisonBar.jsx) | Compare a non-negative component with a positive total in the same unit. Keep the formatted amount and, when defined, the localized share visible. The track is decorative. | Dashboard production costs and recorded expenses |
| Shared UI · [RecordedProgress](../../apps/web/src/components/ui/RecordedProgress.jsx) | Show recorded progress with an accessible scope and adjacent exact values. Supply a positive denominator for the same record. | Accepted units in the Business order summary and production plan |
| Shared UI · [DomainIcons](../../apps/web/src/components/ui/DomainIcons.jsx) | Use the FDM printer for equipment and the filament spool for filament. Use Lucide ClipboardList for job records. | Navigation, Printers, Filaments and Print Jobs |
| Shared UI · [ListToolbar](../../apps/web/src/components/ui/ListToolbar.jsx), [BulkActions](../../apps/web/src/components/ui/BulkActions.jsx) | Reuse search, sort, pagination and selection controls when their list contract matches. Keep resource-specific filters and cursor handling with the page. | Models actions and Print Jobs filters |
| Shared UI · [PageState](../../apps/web/src/components/ui/PageState.jsx) | Reuse `LoadingState`, `TableSkeleton`, `InlineError`, `EmptyState`, `StatusBadge` and `MetricValue` for consistent state and value presentation. | Print Jobs and Inventory |
| Shared UI · [Modal](../../apps/web/src/components/ui/Modal.jsx), [HelpTooltip](../../apps/web/src/components/ui/HelpTooltip.jsx), [CostDetailModal](../../apps/web/src/components/ui/CostDetailModal.jsx) | Use `Modal` for a focused dialog and `HelpTooltip` for supplementary help. `CostDetailModal` is an existing Print Job cost presentation with its own dialog markup. Use the shared shell for new dialogs and verify focus after changes to existing ones. | Print Job editor, New Order profit help and Print Job cost detail |
| Shared UI · [SearchableSelect](../../apps/web/src/components/ui/SearchableSelect.jsx), [FormSelect](../../apps/web/src/components/ui/FormSelect.jsx), [useOptionPages](../../apps/web/src/components/ui/useOptionPages.js) | Use the controlled combobox for searchable options. `FormSelect` adapts the combobox and its catalogue wrappers to React Hook Form while passing ref, blur and validation state. Supply a stable `loadOptions` when using server search and cursor paging. | Model materials editor, Production planner, Purchases and Business entity fields |
| Core Catalogue · [ModelSelect](../../apps/web/src/components/ModelSelect.jsx), [FilamentSelect](../../apps/web/src/components/FilamentSelect.jsx) | Reuse stable entity IDs, catalogue labels and ordering. `FilamentSelect` hides archived options from new selections by default and retains the currently selected archived value for existing records. | Print Jobs editor and filters, and the Purchases filament selector |
| Core Catalogue · [ModelMaterials](../../apps/web/src/components/ModelMaterials.jsx) | Use the editor and details to record and display reusable per-piece requirements and reviewed slicer input. | Model creation, material suggestions and Model details |
| Core Production · [MaterialEstimateDetails](../../apps/web/src/components/MaterialEstimateDetails.jsx) | Show the estimate's sources, mapping, stock context and unknown waste. Use `MaterialEstimateConflict` to explain which rows were kept and offer replacement when the workflow allows it. | Print Job editor, standalone Production and imported plate review |
| Shared UI · [CostExplanation](../../apps/web/src/components/ui/CostExplanation.jsx) | Native keyboard-accessible disclosure for read-only provenance, captured configuration and exact backend component cents. Format absent information explicitly. Keep the primary totals in the existing workflow and use detail for source inputs and reconciliation. | Print Job cards, recorded runs, budgets, Quick Sale, internal proposal and order finance |
| Core Production · [productionCostRows](../../apps/web/src/components/productionCostRows.js) | Share the component labels and order. Format the provided cents or legacy euro projection with the existing formatter. The caller supplies its own estimate, actual, aggregate and history context. | Dashboard and Print Job cost detail |
| Core Purchases and Catalogue · [PurchaseDetailsFields](../../apps/web/src/components/PurchaseDetailsFields.jsx), [purchase validation](../../apps/web/src/utils/purchaseDetails.js) | Reuse the EUR and kg controls and the localized positive-value validators. The caller supplies the field name, unit basis and workflow-specific bounds. | Purchase batch, purchase edit and filament average EUR/kg |
| Shared UI · [FormFeedback](../../apps/web/src/components/ui/FormFeedback.jsx) | Use `FieldError` for an associated field message and `FormError` for a failed command. Supply translated user-facing text. | Production, Purchases and Business estimates |
| Core Inventory · [StockWarnings](../../apps/web/src/components/StockWarnings.jsx) | Show inventory-derived warnings and link to the ledger context. Use the existing [inventory service](../../apps/web/src/services/inventoryService.js) and warning rules. | Dashboard warnings and the Print Job editor's `StockWarningList` |
| Business · [BusinessFields](../../apps/web/src/modules/sales/components/BusinessFields.jsx) | Use `Field` for Business inputs and fixed options, and `EntityField` for labelled searchable form fields. The module supplies its field labels, validation and relationship rules. | Budget and Proposal editors, Quick Sale |

## Layout, forms and feedback

- Use the [shared theme and layout tokens](../../apps/web/src/index.css) for
  surfaces, borders, spacing, action hierarchy and focus. Use one primary
  action per task and an adjacent secondary cancel or back action. Keep action
  labels specific to the operation. Use links for navigation and buttons for
  commands. Wrap actions and stack fields in narrow windows while keeping the
  primary action and validation messages reachable.
- Group fields by workflow step. Use a visible label and show the expected
  unit and required or optional status where needed. Follow the existing
  React Hook Form and Yup pattern. Validate ranges and units at input and
  retain backend validation as the authority. Associate inline errors with
  their fields via `aria-invalid` and `aria-describedby`. Move focus to the
  invalid field or error summary on a failed submit.
- Prefer a native select for a short, fixed enum. Use the shared combobox for
  entity search. Search text is transient. Commit a stable ID on selection,
  keep clear separate from a required value, and render an existing selection
  when a result page omits it. For paged selectors, handle loading, no results,
  failure and retry. Keep the selected ID and label available across page and
  query changes. Cancel stale requests on query change or close.
- Use a table skeleton or labelled loading state while fetching. Distinguish
  no records from no matches. Offer the relevant create action for an empty
  collection, clear filters for no matches and retry for a failed request.
  Retain the displayed data and form input during recoverable failures where
  safe. Use actionable inline errors and the existing toast channel for
  concise command feedback. Disable duplicate submissions while pending and
  confirm destructive actions with the record name, impact and explicit control.
- Keep focus visible and logical. Check labels, combobox expansion and active
  option announcements, keyboard selection and Escape dismissal, Tab order,
  modal focus containment and restoration to the opener. Escape inside an
  expanded selector closes the popup first. Convey statuses and errors with
  text as well as colour. Verify help with keyboard focus as well as pointer
  hover.

## Localization, units and amounts

Use the EN and PT-PT [translation resources](../../apps/web/src/i18n/resources)
for visible text, accessible names, confirmations and state descriptions. Use
translation interpolation and pluralization for sentences. Check labels,
translated commands and overflow in both themes and locales. Keep user-entered
names and references as entered.

Use the existing [formatters](../../apps/web/src/utils/formatters.js) and the
active app locale (`en-IE` number conventions for English and `pt-PT` for
Portuguese). Use `formatCurrencyFromCents` for API cents,
`formatCurrency` for Euro values, `formatWeight` for grams and
`formatDuration` for minutes. Inventory displays ledger milligrams as grams
through its localized number formatter. Convert from the source unit once at
the display boundary. Use `formatNumber`, `formatPercentage` and
`formatDate` where appropriate. Use the relevant translated fallback for
unavailable values and display confirmed zero as a value. Match the precision
and unit basis to the contract. Label per-piece, run and order values, and
distinguish estimates, reference costs, actuals and accepted terms. Render
authoritative backend monetary results with their stated basis and version.

## Handoffs, overrides and drafts

- Load applicable catalogue and workflow context by stable ID and revision.
  Carry its provenance and units into the consuming form. Prefill applicable
  empty fields or refresh derived values when their inputs change. Retain
  compatible manual entries, mappings and explicit zeros. Explain any
  incompatible selections and let the user remap, reset or retain them
  when valid. Mark dependent quotes stale and require explicit application of
  refreshed price suggestions.
- Keep the owning workflow and contextual return path clear. When provided by
  the workflow, link to relevant records using their IDs and revisions. For
  example, an Order History link opens the exact issued proposal revision,
  and its Production section shows linked runs. Check stock through Inventory,
  record fulfilment through the existing command, and read financial effects
  and historical snapshots through Finance and Reports. Preserve standalone
  Production and Quick Sale with their existing shorter paths and keep Business
  optional. Keep navigation parameters limited to non-sensitive context.
- Treat close, Cancel, Escape, backdrop and route navigation consistently for a
  dirty form. Offer a way to keep editing before discarding changes. Retain
  input after save failures and revision conflicts. On conflict, offer a
  reviewed reload or discard. Retry an uncertain commit with the same
  operation identity and payload when the command supports idempotency.
  If recovery is available, use the canonical workspace/entity/revision scope,
  offer explicit restore and discard, and clear the draft after a confirmed
  save or explicit discard. A draft or estimate has no stock or financial effect.

The workflow draft controls use the shared Modal, existing editor validation,
and the application's Hash Router. They cover standalone and order-linked
Production, batch purchases, budgets, proposals, Quick Sale, and standalone
allocation editors. Legacy Print Job forms and order forms that combine
details and allocations keep unsaved edits in the current window and warn
before losing them. Desktop
also guards the native window close action.

Choose **Keep a local draft** to opt in for one editor. A profile keeps one
draft for each new-editor workflow or existing record, scoped to the current
SQLite workspace, entity or order line, form version and base revision.
The stored draft has its own UUID. The latest stored edits expire after seven
days. The app removes expired or incompatible records at its next storage
check and explains why. Restore and discard are deliberate actions. A revision
change offers a merge only when the inputs remain compatible. Changed row
collections and production dependencies are checked conservatively. If fields
overlap, the user can inspect the retained inputs and decide what to re-enter.

Drafts use browser or WebView site storage. Use a private device profile and
keep credentials, payment details and personal information out of drafts.
The app stores editor inputs after opt-in, including incomplete
values needed for recovery. It never stores uploaded files or preview tokens
as independent draft fields. Purchase links containing credentials, query
parameters or fragments prevent local persistence. Stored settings and
commercial terms stay available in the same profile until the draft expires
or the user removes the copy. Clearing site data removes all drafts for that
app origin.

A draft write only updates device storage. Business saves use the existing
validated commands. An exact retry uses the original operation identifier
when supported, including batch purchases. Batch receipts contain the
operation ID, request fingerprint and purchase IDs. They are written with
the purchases and stock movements, and are included in SQLite backups. A
backup from before receipts existed can still be restored.

Portable backups exclude draft contents and the active workspace identifier.
Restoring a backup rotates that identifier in the same transaction as data
replacement. A fresh workspace starts with its own identifier. The browser
that starts a successful restore removes its previous local copies. Other
profiles cannot attach those copies to the replaced workspace, and their copies
expire locally. A scope precondition under the workspace lock blocks a stale
editor even when IDs and revisions are identical after replacement.

## Visual review and regression baseline

Use the [Playwright scenarios](../../apps/web/visual/catalog.screenshots.spec.js),
their [synthetic API fixtures](../../apps/web/visual/catalog-fixtures.js), and the
[tracked images and update instructions](../screenshots/README.md). Compare
equivalent steps across Core and Business as well as within the changed screen.

| Review area | Representative scenario slugs |
| --- | --- |
| Search, Escape and focus across languages and window sizes | `print-jobs-model-filter` (English, 1440 px) and `business-quick-sale-search-pt` (PT-PT, 390 px) |
| Modal, keyboard selection and form layout | `print-jobs-add`, `print-jobs-add-narrow`, `sales-new-compact` (900 px), `sales-new-narrow` (390 px), `sales-new-pt` |
| Material context, mapping and stock | `models-material-suggestions`, `print-jobs-plan`, `print-jobs-slicer-review`, `inventory-mobile`, `inventory-finished-goods` |
| Loading, failure and empty results | `purchases-first-run-pending`, `purchases-first-run-error`, `purchases-validation-pt` (PT-PT, 390 px), `print-jobs-search-empty` |
| Historical handoff and monetary context | `business-order-history`, `business-issued-proposal`, `business-order-finance`, `print-job-actual-costs` |

After a visible change, extend the closest scenario, assert the relevant
interaction before capture, and regenerate the affected light and dark images.
From `apps/web`, use `npm run screenshots -- --grep '<scenario>'` to update
the selected images, then `npm run screenshots:check` to verify the full
baseline. Review image diffs and confirm the intended state, localizations,
keyboard behavior and layout. Reuse the fixed clock, theme and fixture helpers.
Keep customer data, backups, actual slicer files and private local paths out of
fixture payloads, logs and captures. Use browser and component assertions for
behavior a screenshot cannot establish, such as retry, revision conflicts,
input retention and the effects of confirmed commands.

### Contextual help

Use `HelpTooltip topic="printer-cost-mode"` beside an ambiguous setting or
field. The default `tooltip` variant accepts plain text and opens on mouse
hover and keyboard focus. Activation opens a bundled article in a shared Modal
when a topic is supplied, including by tap. Plain hints continue to open on
activation. Its button is described by the hint.

Use `variant="popover"` for longer guidance or examples. Activation opens a
named non-modal dialog and focuses Close. Escape and Close return focus to the
trigger. Outside pointer presses and focus moving away dismiss the panel. Keep
the trigger beside its field label and outside HTML labels. Use the shared
`Modal` only when the task needs the space or focus containment. Dynamic
placements stay in the enclosing dialog's focus order and adjust on scroll and
resize.

`topic` selects bundled `helpTopics.<id>.title` and `.body` copy in English
and Portuguese (Portugal). `label` optionally supplies the field name for the
button's accessible name. Existing `label` plus text `children` calls remain
supported. Use plain text in either variant. The popover provides its own
interactive dismissal control and a Read article action for registered topics.

| Stable topic ID | Context |
| --- | --- |
| `printer-cost-mode` | Calculation Settings and printer cost profiles |
| `filament-waste-factor` | Estimation multiplier in Calculation Settings and printer profiles |
| `material-consumption` | Total and waste grams in the Print Job editor |
| `inventory-stock-state` | Recorded, available and unverified filament stock |
| `production-completion` | Verified accepted pieces and allocation eligibility |
| `margin-markup` | Suggested pricing in Quick Sale and proposals |
| `update-channels` | Desktop release eligibility and connectivity |

The trigger container exposes `data-help-topic` for contextual lookup. Preserve
IDs across copy edits. #95 can reuse `margin-markup` for its pricing definition
and #96 resolves these IDs to bundled articles. See the [Help Center registry](HELP_CENTER.md)
for content, search, stable destinations and contribution rules.

### Optional setup guidance (#97)

The Dashboard uses the shared panel, `SectionHeader`, semantic action links,
status text with labelled icons, and the native recorded-progress control.
The spreadsheet migration entry remains available for an empty workspace.
The checklist links to existing pages and stable Help Center article IDs.
See [setup completion and preferences](../development/setup-guidance.md).
