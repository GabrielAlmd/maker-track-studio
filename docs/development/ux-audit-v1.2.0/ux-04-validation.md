# UX-04 workflow validation

[#92](https://github.com/GabrielAlmd/maker-track-studio/issues/92) uses the
[UX-01 checkpoints](tasks.md) and [Direction C](../../architecture/VISUAL_FOUNDATION.md).
The implementation branch started from verified `develop` at
`3ea2e15c3ad886b47c1eaabf901f3325f432d9c5`, which includes #90 and #91.
The comparison uses synthetic records. [#147](https://github.com/GabrielAlmd/maker-track-studio/issues/147)
retains participant research. Discoverability, timing and completion rates
for people remain unverified.

## Before and after

Counts follow the [UX-01 counting rules](tasks.md). Each intentional control
activation or completed field edit counts once. Focus-only movements, fixture
setup, reads and inspection are excluded. Rows compare the named segment.

| Finding and start | UX-01 behavior | UX-04 behavior and evidence |
| --- | --- | --- |
| UX01-02 · T05, two accepted allocations of the same model | A row identified the output by run-item prefix. The corresponding Ship option showed the reservation prefix. Two reserves and two shipments required four writes. | Reserve and Ship repeat the row label, including the recorded machine when available, the print date, the lot and the eligible quantity. The real API test reserves both runs, ships the second by keyboard, checks the first is still reserved, then ships the first. Four writes. The event and allocation UUIDs remain command keys. [Fulfilment light](../../screenshots/business-order-fulfilment-light.png) · [dark](../../screenshots/business-order-fulfilment-dark.png). |
| UX01-04 · T03, restored date with no authored run | Selecting both files produced three runs. The measured segment took 11 actions, including removing the empty starter, entering two quantities, three searches, three selections and Save. | Both files produce two runs with 63/25 minutes and 12.50/4.25/8.75 g. The same segment takes 10 actions. A populated run remains when importing. The warning and explicit estimate choices remain when the model or quantity changes. Planned plates summarize missing quantities or mappings, offer additional materials on demand, and keep completion controls out of the usual route. [Plate review light](../../screenshots/print-jobs-slicer-review-light.png) · [dark](../../screenshots/print-jobs-slicer-review-dark.png). |
| UX01-05 · T03, keyboard launch | Focus on the outside launcher, requiring another key press to enter the already open dialog. | Focus lands on the title as part of opening, with zero extra key presses. Delayed catalogue, forward and reverse Tab, Escape, restore to the launcher, and declined discard are checked through the shared modal. Recovery still requires Restore draft. A pre-existing planned draft with incompatible actual values exposes the controls required to correct it. |
| UX01-06 · T05, budget and proposal editor | Post-processing and manual price required cents. A percentage required basis points. | Each value still takes one field edit. Enter 2.50/2,50 EUR, 12.00/12,00 EUR and 12.5/12,5%. Canonical values are 250 cents, 1200 cents and 1250 basis points. Two units at €12 with 12.5% off yield €21 after the order discount. Both locale paths check saved values and download the issued PDF. A third decimal place is rejected. [Draft PT-PT light](../../screenshots/business-proposal-draft-pt-light.png) · [dark](../../screenshots/business-proposal-draft-pt-dark.png). |
| UX01-07 · T05, saved draft eligible for issue, then accepted order | Issue and View issued document required two activations. Operators navigated from Summary to Production or Financials to read recorded progress and outstanding balance. | Issue opens the exact issued revision in one activation. Summary shows recorded planned, accepted, required and allocated quantities, a separate fulfilment state, and the ledger balance. Each shortcut takes one activation and focuses the corresponding existing section. The two plan, two start, two completion and one allocation saves remain explicit. [Summary light](../../screenshots/business-order-summary-light.png) · [dark](../../screenshots/business-order-summary-dark.png). |
| UX01-13 · T09, 390 px with optional Business | Reports, Business and Settings could sit offscreen. The audit recorded horizontal scrolling without a fixed gesture count. | Expand **All sections**, then choose the destination. Two activations along that route. Tab focus on the compact rail scrolls Reports, Business and Settings fully into view. Disabled Business still removes its navigation and protects its routes. [Narrow PT-PT light](../../screenshots/navigation-sections-narrow-pt-light.png) · [dark](../../screenshots/navigation-sections-narrow-pt-dark.png). |
| UX01-14 · T10, invoice, payment and linked partial refund | Three writes and one original-entry selection. Header showed Unpaid, while Financials showed Partially refunded. | Same three writes and one selection. Reload shows Partially refunded in Summary, the heading and Financials. Finance reflects €24 invoiced, €24 paid, a €5 refund linked to entry 2, €19 net received and €5 outstanding. [Refund light](../../screenshots/business-order-partial-refund-light.png) · [dark](../../screenshots/business-order-partial-refund-dark.png). |

UX01-02, 04, 05, 06, 07 and 14 are addressed by these changes. UX01-13 has a
technical navigation improvement and remains open as a human discoverability
hypothesis. The eligible quantity in fulfilment applies to the selected
operation. The same lot can have multiple reservations or dispatches. The
selector includes the operation reference when needed to distinguish them.

## Implementation and integrity

- Production extends the shared Modal and keeps its existing editor, slicer
  parser, draft guard, source fields and material choices. The two-plate test
  reloads and restores the date, records exactly the imported metadata on save,
  and compares the material inventory before and after the planned save. The
  focused component tests cover populated plans, invalid and conflicting
  imports, restored incompatible inputs, and a lost response using the
  original operation identity.
- Business forms extend the shared Field with exact decimal input, reuse
  Quick Sale's hundredths parser, and preserve the original integer meaning of
  stored draft strings. The displayed value is localized from the integer
  on blur after successful parsing. The resolver enforces the existing
  mode-specific bounds and API payloads.
- The order header and Financials share the existing canonical finance
  response. The legacy payment projection still supports legacy consumers
  and list filters. Partial refund history, agreed price and dispatched cost
  retain their respective sources. The €24 order's two verified runs retain
  €0.57 and €0.71 actual costs, €1.28 frozen at dispatch, and zero remaining
  on-hand or reserved finished units after both shipments.
- Fulfilment enriches the GET projection with the run's source label, job
  date and captured printer name using the existing verified production
  sources query. A lot identifier remains usable without optional context.
  Reservation, dispatch, return, replay and stock capacity use the existing
  writer transaction and revisions. The change needs no SQLite migration or
  backup format change. The fulfilment, finance, proposal and production
  round-trip regressions exercise existing restore and replay contracts.
- Direction C's SectionHeader, badges, semantic surfaces and existing
  production progress are reused. The narrow rail has an optional wrapped
  view using the same links. The security review covers validation, parameter
  binding, text escaping, local draft handling and synthetic fixture isolation.
  Desktop and LAN still use the same local-first workflow components.

## Validation

| Check | Result |
| --- | --- |
| Focused frontend tests, then `npm test` | 391 tests passed across 63 files. Focused coverage includes the shared modal, planner reconstruction, legacy draft correction, navigation, budget and proposal units, and financial and allocation submissions. |
| API targeted and broad suites; `go vet ./...` | Passed the fulfilment, finished-goods, linked production, finance, proposal and planning regressions. All API packages passed. The two standalone socket smoke tests ran separately with local loopback access after the default sandbox denied their bind. |
| Frontend lint, browser build, Desktop frontend and Linux production builds | Passed. Vite reported its bundle-size warning in both builds. |
| Authenticated Chromium and SQLite via `scripts/test_lan_proxy.py --browser` | Passed the affected UX-01 segments, including delayed focus, restoring the date before import, stock invariants, same-name keyboard fulfilment, the finance ledger, both quote locales and downloads. The full harness also verified the #78–#81 baselines for model context, order handoffs, drafts and purchase reuse. |
| Isolated Linux Wails/WebKit build | Started with disposable SQLite in an Xvfb session. In EN and PT-PT, keyboard launch focused the title, Tab reached Close and Escape returned focus to the launcher. Chromium additionally exercised reverse Tab and guarded dismissal. |
| `MAKER_TRACK_PREBUILT_WEB=1 npm run screenshots:check` | All 189 checks passed with updates disabled on the final catalogue. Both themes, EN and PT-PT, narrow, compact and wide viewports were exercised. |

The independent Go run encountered a transient `proposal_clock_conflict` in
the Desktop variant of `TestProposalSQLiteRuntimeUpgrade`. An uncached rerun
of that test passed both Desktop and Self-Hosted. The conflict came from the
existing issue-time comparison in proposal confirmation. The new fulfilment
GET projection is outside that request path.

This validation covers the changed workflows through the browser and the
shared Linux Desktop view. Windows packaging and the full hosted matrix are
PR and release checks. No participant observations were collected.
