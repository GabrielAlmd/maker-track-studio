# UX-05 operational views

Issue [#93](https://github.com/GabrielAlmd/maker-track-studio/issues/93)
applies [Direction C](../../architecture/VISUAL_FOUNDATION.md) to the
[UX-01 baseline](release-baseline.md) and builds on the
[UX-04 workflow validation](ux-04-validation.md). The before images are the
[tracked catalogue at the integrated develop baseline](https://github.com/GabrielAlmd/maker-track-studio/tree/45bd0639e4d118da3af6ad961f1a6f15351ee143/docs/screenshots).

| View | Presentation and authoritative source | After |
| --- | --- | --- |
| Dashboard | Components use the summary's canonical cents and matching total. Legacy responses can use the euro projection. Shares are rounded to one decimal place and displayed with the exact monetary amounts. The basis describes the calculated jobs included. Recent rows identify a printer captured for one run or the saved job assignment. Cost status describes calculation availability. | [Light](../../screenshots/dashboard-light.png) · [dark](../../screenshots/dashboard-dark.png) · [narrow PT-PT](../../screenshots/dashboard-costs-narrow-pt-dark.png) |
| Business Dashboard | Pending actions identify their scope as the recent orders returned by Sales summary. Frozen-cost coverage compares covered orders with all orders in the reconciliation response. Fulfilment and payment retain separate labels. | [Light](../../screenshots/business-overview-light.png) · [dark](../../screenshots/business-overview-dark.png) |
| Printers | Each profile displays its configured purchase cost and calculation mode alongside default and archive states. Existing job cost snapshots retain their own values. | [Light](../../screenshots/printers-light.png) · [dark](../../screenshots/printers-dark.png) |
| Inventory | Available balances and warning thresholds use the material inventory projection in milligrams. Display converts them to grams with up to three decimals. The existing warning rule still controls status. | [Light](../../screenshots/inventory-light.png) · [dark](../../screenshots/inventory-dark.png) |
| Models and Filaments | Model name is the row heading, with the supplied number of material requirements when present. Filament rows use the shared spool icon and show the catalogue archive flag beside the written color. | [Models](../../screenshots/models-light.png) · [Filaments](../../screenshots/filaments-dark.png) |
| Orders | The summary reuses the plan's accepted and required quantities and shared progress indicator. Fulfilment and payment keep their separate sections. The dated Order Activity list remains the entry point for recorded events. | [Light](../../screenshots/business-order-summary-light.png) · [dark](../../screenshots/business-order-summary-dark.png) |

The dashboard response contains one captured run printer per recent job. The
Business summary exposes recent order statuses and all-order financial totals.
A fleet assignment summary or a Business-wide production view would need a
scoped read-only projection of verified run or order records. Dashboard cost
components combine calculated actuals and legacy estimates when both exist.
A split would require separate canonical component aggregates. The available
aggregates support point-in-time comparisons. No time-series or printer
telemetry was added.

The frontend uses the same requests, record IDs, local assets and mutation
paths as the baseline. The new comparison renders two text values and a
decorative CSS track for comparable amounts. There are no new dependencies,
API contracts, storage changes or backup migrations.

## Verification

- The synthetic Dashboard compares €428.65 with €1,320.80 for a 32.5% share.
  The Business fixture reports frozen cost on two of three orders, shown as
  66.7%. The printer fixture displays the P1S profile's €699.00 configured cost.
  Inventory displays the supplied 100,000 mg threshold as 100 g. The order
  summary exposes 1 accepted out of 2 required units in text and via native
  progress attributes.
- Chromium exercises keyboard activation of the production shortcut and
  verifies focus on the plan. PT-PT snapshots exercise the 390 px Dashboard
  with Business disabled and the stock and lifecycle screen. Unit tests cover
  unavailable values, zero, extreme cents, loading, errors, retries and
  optional Business requests.
- Go tests and vet passed. The authenticated LAN Chromium smoke passed
  production, inventory, order fulfilment, finance and backup/restore workflows
  using disposable SQLite. Both frontend builds use the existing offline assets.
- The display diff adds no fetches, listeners, chart library or timer. The
  screenshot suite checks narrow overflow. Runtime profiling and assistive
  technology speech were outside these checks.
- The EN full-page Dashboard grew by 82 px at desktop width and 96 px at
  390 px against the tracked baseline. The dark Business overview grew by
  18 px and the light order summary by 8 px. The existing operational tables
  remain in place.
- The full Chromium catalogue passed 191 checks before the final Dashboard
  and Inventory layout refinements. On the final builds, 40 affected
  screenshots and interactions passed with snapshot updates disabled.
  The frontend suite passed 400 tests, followed by a focused 18-test Dashboard
  run after the lint correction. Lint and the Linux Desktop build passed.

## Consistency review follow-up

McClintock's independent review of `912dead` found that a failed production
summary hid separately available stock warnings. It also found that the
printer snapshot fallback strings bypassed PT-PT localization. The follow-up
keeps stock warnings mounted after a production-summary failure and localizes
the two fallback strings. Both cases have targeted Dashboard regressions.
The preceding candidate passed the full 191-check Chromium catalogue. The
follow-up passed all 402 frontend unit tests and lint.

## Pre-merge performance check

Compared the production builds from `develop` at `45bd063` and the candidate
with aligned Dashboard tracks. Headless Chromium used the same route fixtures,
dark theme, EN locale and reduced motion. Eight cold browser contexts per build
and width alternated build order. The first metric ends two animation frames
after the recent jobs, stock warnings and Business coverage appear. The keyboard
metric measures Enter on Review inventory through two animation frames and
separately verifies that the Inventory route opens.

| Width | Dashboard ready, develop → candidate | Keyboard response, develop → candidate |
| --- | --- | --- |
| 1440 px | 197.4 → 201.8 ms | 23.1 → 22.9 ms |
| 390 px | 200.0 → 185.8 ms | 24.1 → 23.6 ms |

Values are medians. Both builds made the same six initial API requests in every
sample. The largest observed keyboard delay was 26.1 ms on develop and 25.1 ms
on the candidate. These synthetic timings cover browser rendering and navigation
with fixture responses. They do not measure production backend latency.

The comparison tracks share the same starting position and width within each
Dashboard section. Chromium checks this in both themes at desktop width and
in the narrow PT-PT view, where it also checks horizontal overflow.
