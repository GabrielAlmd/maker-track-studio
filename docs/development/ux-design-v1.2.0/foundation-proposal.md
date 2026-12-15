# Direction C shared visual foundation

**Proposed implementation reference · Issue #91 · AWAITING DESIGN APPROVAL**

Direction C uses A’s register, metrics and panel structure. It adds small recorded-quantity indicators, a compact cost composition and two domain icon candidates. The rules below are demonstrated in the isolated preview. After approval, consolidate stable guidance in the [shared UI catalogue](../../architecture/SHARED_UI_CATALOGUE.md). Keep [screenshots and measurements](direction-c.md) as exploration evidence through #99.

## Spacing and layout

Use rem units based on the app’s current 16 px default. The six-step scale is **4, 8, 12, 16, 24 and 32 px** (`.25, .5, .75, 1, 1.5, 2rem`). These values consolidate existing utility and CSS gaps. Direction C scopes its aliases to the preview. Adopt semantic spacing aliases only where shared components need them.

| Relationship | Proposed rule |
| --- | --- |
| Page padding and width | Reuse `--space-page` at desktop and center content within `--content-max-width` (90rem). Use 24 px padding at ≤900 px and 12 px at ≤680 px across all three prototypes. Keep content fluid and align its left edge across page title, panels and tables. |
| Page header and toolbar | Title and description separated by 4 px. Header actions use 12 px and wrap in DOM order. Use the same major section gap after the header. Filters stay with their dataset. |
| Sections and related components | Use 16 px between sections and across split layouts, 12 px between related metrics. At ≤680 px use one column for major panels and a 12 px section gap. Two-column metrics and fulfilment counts remain where labels fit. |
| Panel anatomy | Use 16 px inline in header, body and footer, reduced to 12 px at ≤680 px. Use 12 px block in headings and content rows, 8 px in compact strip and disclosure footers. Add a subtle rule where the content role changes. |
| Tables and actions | Desktop cells use 8 px block and the same panel inset horizontally. An 8 px icon gap keeps equipment labels aligned. Numeric columns align right. Use a predictable action cell when a destination differs from the row label. At ≤680 px reflow rows with visible labels, 4 px row gaps and preserved table semantics. |
| Forms and feedback | Use 4 px from label to control and from control to helper or error, 12 px between related fields, and 16 px between groups. Reuse 40 px minimum field height. Keep errors next to the relevant field. This rule is proposed for future form work. |
| Buttons and icon labels | Reuse 40 px actions and 8 px between an icon and label or between related buttons. Compact filter groups use a 4 px gap and 32 px minimum height. A labelled link can be shorter when it retains at least a 24 px target and visible focus. Wrap before truncating a label. |

The intermediate breakpoint changes navigation to a horizontal layout. The narrow breakpoint uses a labelled menu for the preview. Production Layout already has 1023 px and 599 px transitions. #92 should consolidate the integrated layout around shared breakpoints after testing the actual navigation and long PT-PT labels. The preview thresholds demonstrate behavior on both sides. They are a proposal for the shared convention. [Current semantic and layout CSS](../../../apps/web/src/index.css)

Functional exceptions are the existing 40 px control target, the compact filter and disclosure targets at 32 px, and the 4 px bar thickness. Status pills retain their existing shape and padding. Use the gap scale for surrounding layout. Chart labels and dense forms may wrap based on content. Use a named reusable rule and record the reason if a consumer needs another exception.

## Type, surfaces and interaction

| Role | Convention |
| --- | --- |
| Page title | Sora 32 px, weight 700, line height 1.2. At narrow width use 24 px. |
| Section heading | Sora 16 px, weight 600, line height 1.35. |
| Body, actions and tables | Inter 14 px, usually weight 400. Use 500–600 for controls, links and row identity. Use about 1.45 line height. |
| Supporting text and labels | Inter 12 px with 1.4–1.5 line height. Use semantic secondary text directly on light page surfaces and muted text on card surfaces where contrast passes. |
| Amounts, quantities and identifiers | JetBrains Mono with tabular digits, ordinarily 14 px and weight 400–600. Use the existing responsive metric value scale for KPI emphasis. Align comparable numbers, place units in labels where practical, and format money and units through existing locale formatters. Readable unavailable text can use body typography. |
| Surface, border and elevation | Use page, card, nested and input surfaces for their existing roles. Use the default border at panel boundaries and subtle rules between rows. Reuse 12 px panel radius and 6 px control radius. Reserve elevated shadows for floating elements and dialogs. |
| Action hierarchy | Use the existing blue primary action for the main task, secondary surface or a labelled link for alternatives, and semantic danger plus an explicit verb for destructive commands. Keep visible focus and status text. Protect destructive workflows through the existing confirmation patterns. |

Retain the Maker Track Studio mark, navy navigation, blue actions, locally bundled type and material and equipment terminology. Use Sora for headings and preserve legible production quantities with Inter and JetBrains Mono. Icons supplement recognizable domain labels.

## Visual data

- **Production** uses a single numerator and positive denominator for the same scope. The job indicator compares accepted with required units for one job. The order indicator compares accepted with ordered units for one order. Place exact quantities adjacent, give native progress an accessible scope and keep complete job rows text-only. Omit the bar and show unavailable text when valid data are missing. A recorded zero remains zero.
- **Fulfilment and payment** are distinct. Accepted, reserved and shipped can overlap. Keep their counts as separate fields and keep payment amounts and status together in their own panel.
- **Cost composition** shows exact labelled EUR amounts and compares each part with the same recorded total. The bars supplement the amounts. Put period, coverage and source detail in a labelled native disclosure. Missing breakdowns show an explicit status. This sample covers only recorded material, machine and energy components.
- **Stock** shows measured balance, minimum threshold and verification. Use a quantity and a status when there is no capacity or reference total.
- **Timelines** use ordered dated events with readable text. Add markers only when chronology needs stronger visual grouping. Direction C retains the compact dated event list.
- **Comparisons and trends** need matching units, scope and timescales. Keep exact values accessible through text or a table, distinguish missing data from zero, show sparse data honestly, and match the chart scale to the question. Use time-series only when recorded timestamps and comparable values exist. #93 owns detailed dashboard visualizations and #95 owns financial explanations.

## Reuse and rollout

| Existing owner | Proposed change after approval |
| --- | --- |
| `Layout`, `PageHeader`, `KpiCard`, `MetricValue` and panel styles | Reuse them and consolidate shared slots and spacing. A shared section header becomes useful when Dashboard, Production and Business need the same title, support text and action anatomy. |
| Table, list toolbar and shared formatter conventions | Retain direct links, filters, table semantics and aligned values. Add the inline progress slot where a recorded denominator exists. |
| `PageState`, `StatusBadge`, `HelpTooltip`, `Modal` and `FormFeedback` | Reuse current APIs. Use existing loading/empty states and leave dialog focus and notice placement to their real interaction checks. |
| Native `progress` and `details` | The preview’s small progress component checks values and supplies scope. Share it once the real job and order consumers pass known/zero/unavailable cases. Reuse native disclosure and the existing heading styles. Keep the fixture cost summary local until real consumers share a contract. |
| Lucide and the existing icon component slots | Use existing size/class props and accessible naming. Review the [two custom candidates and retained metaphors](iconography.md) before any app icon change. |

[#92](https://github.com/GabrielAlmd/maker-track-studio/issues/92) uses the layout, action and keyboard conventions. [#93](https://github.com/GabrielAlmd/maker-track-studio/issues/93) applies metric, progress and chart semantics. [#94](https://github.com/GabrielAlmd/maker-track-studio/issues/94) extends contextual help. [#95](https://github.com/GabrielAlmd/maker-track-studio/issues/95) applies numerical and provenance rules. [#96](https://github.com/GabrielAlmd/maker-track-studio/issues/96), [#97](https://github.com/GabrielAlmd/maker-track-studio/issues/97) and [#98](https://github.com/GabrielAlmd/maker-track-studio/issues/98) use the same component, spacing and terminology conventions for help, onboarding and guides. [#99](https://github.com/GabrielAlmd/maker-track-studio/issues/99) verifies the integrated foundation in both locales, themes and packaged environments.
