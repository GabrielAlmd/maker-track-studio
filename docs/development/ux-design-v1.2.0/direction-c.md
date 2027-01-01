# Direction C · Compact visual workspace

**Approved by the maintainer · Issue #91 · Phase A evidence**

Direction C keeps Direction A’s structure and uses small graphics where they help compare recorded quantities. [Shared spacing and visual foundation](../../architecture/VISUAL_FOUNDATION.md) · [Iconography review and comparison sheets](iconography.md) · [Original A and B evidence](README.md)

| Screen | Desktop EN light | Desktop EN dark | Narrow PT-PT light | Narrow PT-PT dark |
| --- | --- | --- | --- | --- |
| Dashboard | [Light](screenshots/c-dashboard-light-en.png) | [Dark](screenshots/c-dashboard-dark-en.png) | [Light](screenshots/c-dashboard-light-pt-PT.png) | [Dark](screenshots/c-dashboard-dark-pt-PT.png) |
| Print Jobs | [Light](screenshots/c-production-light-en.png) | [Dark](screenshots/c-production-dark-en.png) | [Light](screenshots/c-production-light-pt-PT.png) | [Dark](screenshots/c-production-dark-pt-PT.png) |
| Business Order | [Light](screenshots/c-business-light-en.png) | [Dark](screenshots/c-business-dark-en.png) | [Light](screenshots/c-business-light-pt-PT.png) | [Dark](screenshots/c-business-dark-pt-PT.png) |

[Empty setup](screenshots/c-empty-light-pt-PT.png) · [Loading jobs](screenshots/c-loading-dark-en.png) · [Unavailable cost composition](screenshots/c-unavailable-dashboard-light-en.png) · [Missing job result](screenshots/c-unavailable-production-dark-pt-PT.png) · [Missing order production result](screenshots/c-unavailable-business-light-en.png)

The [historical interactive preview](https://github.com/GabrielAlmd/maker-track-studio/blob/df4c1aa1de2f5a97003846e551eff56e8fcd9809/apps/web/visual/ux-03/index.html) can be reproduced from the immutable RC.2 checkout using its local Vite server and synthetic fixtures. It was never part of the production entry or permanent regression catalogue. For current application screens, use the [permanent catalogue](../../screenshots/README.md).

## A, B and C on identical fixtures

Chromium measured each populated screen in light theme from a fresh page. Desktop uses 1440 × 900 in EN. Narrow uses 390 × 844 in PT-PT. Page height is the captured workspace including its minimum viewport height and excluding the review controls. Main content height distinguishes layouts that fit within the same minimum. Visible rows are completely inside the initial browser viewport with the same review controls above all directions.

| Measure | A | B | C |
| --- | ---: | ---: | ---: |
| Desktop Print Jobs rows fully visible | 5 | 4 | 5 |
| Narrow Print Jobs rows fully visible | 1 | 0 | 1 |
| Desktop page height · Dashboard / Print Jobs / Order | 820 / 820 / 820 px | 959 / 934 / 929 px | 820 / 820 / 820 px |
| Desktop main content height · Dashboard / Print Jobs / Order | 522 / 510 / 612 px | 888 / 863 / 858 px | 593 / 463 / 599 px |
| Narrow page height · Dashboard / Print Jobs / Order | 1227 / 1042 / 1038 px | 1619 / 1260 / 1296 px | 1269 / 1043 / 1025 px |

The main content of C’s desktop Dashboard is 71 px taller than A because the cost amounts and bars are visible. A opens the full breakdown on demand. On narrow screens the Dashboard grows by 42 px for the same reason. Print Jobs adds 1 px to the narrow page and reduces desktop main content height by 47 px with shared row spacing. The order is 13 px shorter on narrow screens with compact fulfilment and activity rows.

| Screen | A | B | C |
| --- | --- | --- | --- |
| Dashboard | One review link and a collapsed cost breakdown. A work count accompanies the review list. | The job destination appears in the large next-action block and in the review header. | One contextual review link in the header, two inline job bars, and exact cost parts with the basis expandable. The stock KPI gives a count and the material row identifies the affected spool. |
| Print Jobs | Exact quantities and costs in aligned columns. | A separate next-action block and a bar on every job row, including completed rows. | The exact quantity cell carries the bar on partial and planned records. Completed rows display only the quantity. Printer, status and cost remain alongside. |
| Order | Compact action, four distinct fulfilment counts, payment summary and dated activity. | An expanded next-action block, progress label and bar, four fulfilment counts and a timeline. | One compact action to the eligible run and one bar attached to accepted units. Ordered quantity remains visible beside it. Acceptance and reservation events repeat counts only with dated activity context. |

The Dashboard’s review link opens the records whose synthetic states are planned or incomplete. The order link appears only when accepted quantity is known and below the order quantity, and the fixture contains a linked planned job. In the example, the order has 36 accepted of 60 ordered. Its recorded job has 36 accepted of 40 required. These indicators have separate labels and denominators. A missing order result hides the proposed next action. Implementation must derive the action from the owning workflow’s actual state and eligibility through #92.

## UX-01 traceability

| UX-01 evidence | Demonstrated in Direction C | Pending in the integrated product |
| --- | --- | --- |
| UX01-02 · verified | Job identity and physical printer remain visible together, even for same-name jobs. | #92 verifies labels and eligible quantities in the real allocation and shipment flow. |
| UX01-05 · verified | Keyboard navigation can activate the next-run link and focus the destination heading. The cost disclosure opens with Enter. | #92 verifies the real planner dialog’s initial, contained and restored focus. |
| UX01-07 · observed | The next action has an explicit data rule. Accepted, reserved, shipped and payment retain their own visible values. | #92–#94 validate action availability and progress with real records. |
| UX01-08 · observed and UX01-14 · verified | Cost parts have an explicit recorded basis and exact amounts. Payment has a separate status and amount summary. | #95 and #92 validate authoritative estimates, actuals and reconciled payment status. |
| UX01-09 · verified and UX01-10 · verified | Shared state and spacing rules describe the supporting controls. | #91 Phase B and #94 check the real preset labels. #91 Phase B and #99 check purchase notices against an open narrow dialog. |
| UX01-13 · hypothesis | The narrow prototype provides a labelled keyboard-accessible menu and retains optional Business availability. | #92 validates the integrated layout. #147 studies discoverability. |

## Recommendation and checks

Approve Direction C as the shared foundation for #92–#99. Retaining the table and existing components keeps the implementation limited to shared spacing and typography, two inline visual patterns, and the reviewed icon candidates. The chart and action rules carry the main implementation risk because they depend on real data coverage and workflow eligibility. The smaller cues may have less visual prominence for new operators than B. Any benefit to task time or comprehension remains unverified.

The Chromium harness exercised 36 screen variants across A, B and C, 18 additional reflow checks at 320 and 900 px, nine state fixtures, two icon sheets, keyboard focus, sampled contrast, localization, reduced motion and local asset requests. It checked scoped progress, known zero, unavailable values, expandable cost basis and the conditional order action. Frontend lint passed, and all 19 files in the default frontend build matched the `develop` build byte for byte. Packaged-runtime and screen-reader testing remain for the approved implementation.

The maintainer approved Direction C on 15 December 2026. The [authoritative production foundation](../../architecture/VISUAL_FOUNDATION.md) records the approval. This page retains the prototype evidence used for the decision.
