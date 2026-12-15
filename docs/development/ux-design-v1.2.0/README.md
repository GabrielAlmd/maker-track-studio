# UX-03 visual direction review

**AWAITING DESIGN APPROVAL**

Maker Track Studio v1.2.0 · Phase A · 15 December 2026 · Maintainer review

Production operators need to compare jobs quickly. Makers setting up a workspace or fulfilling an order also need to know their next available action. The verified baseline shows a printer mode displayed as a number, narrow purchase feedback covering a dialog, and one order showing conflicting payment states. The two proposals use the same local design foundation to explore which information should appear first. [Issue #91](https://github.com/GabrielAlmd/maker-track-studio/issues/91) · [Epic #88](https://github.com/GabrielAlmd/maker-track-studio/issues/88) · [UX-01 findings](../ux-audit-v1.2.0/findings.md)

## Revised proposal

The maintainer requested a focused revision using A’s structure and B’s compact visual cues. [Direction C and its approval decision](direction-c.md) supersede the original A/B recommendation below. The A and B captures remain available as comparison evidence.

## Review the original prototypes

| Workspace | A · Operational workspace | B · Guided visual workspace |
| --- | --- | --- |
| Dashboard | [![Direction A light Dashboard with four metrics, a review queue and material balances](screenshots/a-dashboard-light-en.png)](screenshots/a-dashboard-light-en.png) | [![Direction B light Dashboard with a next action, recorded progress and a cost breakdown](screenshots/b-dashboard-light-en.png)](screenshots/b-dashboard-light-en.png) |
| Print Jobs | [![Direction A dark Print Jobs with a compact register and aligned quantities](screenshots/a-production-dark-en.png)](screenshots/a-production-dark-en.png) | [![Direction B dark Print Jobs with a featured next action and recorded progress on each row](screenshots/b-production-dark-en.png)](screenshots/b-production-dark-en.png) |
| Business order · PT-PT | [![Direction A narrow dark order with next action, fulfilment counts and payment summary](screenshots/a-business-dark-pt-PT.png)](screenshots/a-business-dark-pt-PT.png) | [![Direction B narrow dark order with featured next action, fulfilment progress and dated activity](screenshots/b-business-dark-pt-PT.png)](screenshots/b-business-dark-pt-PT.png) |

[Open the full gallery](gallery.md) for all 24 screen variants and four state captures. Existing comparisons are available in the [Dashboard catalogue](../../screenshots/dashboard-light.png), the [Print Jobs catalogue](../../screenshots/print-jobs-light.png), and UX-01’s [accepted order](../../screenshots/ux-01/23-order-summary.png) and [linked jobs](../../screenshots/ux-01/26-order-two-jobs.png). The captures use different fixtures from the UX-01 baseline and support a layout comparison.

To interact with the prototypes, run `npm run dev -- --host 127.0.0.1` from `apps/web` and open [the preview entry](http://127.0.0.1:5173/visual/ux-03/). Choose the direction, theme, language, state and Business availability in the review controls. At 390 px, open the workspace menu with Enter, follow a job from the register, then return to the dashboard. On the order, compare the stage quantities with the payment summary. The preview serves synthetic records from the repository. It requires the existing frontend dependencies and a local development server.

### A · Operational workspace

The dashboard leads with four linked metrics. The next jobs and measured material balances sit side by side, with cost composition available from a disclosure. Production aligns printer, status, accepted quantity and recorded cost for comparison. Business groups fulfilment quantities and payment in short rows, followed by dated activity. At narrow widths, labels accompany the table values in stacked rows.

This puts comparable values and direct links early in the scan path. Displaying the right data in a compact row relies on clear labels, sensible filters and consistent numeric alignment. A new maker may have to infer which records matter before taking a next action.

### B · Guided visual workspace

The dashboard and production workspace feature a single next action with a short explanation and recorded progress. Job rows pair each result with its accepted and required quantities. The order gives priority to the next permitted step, then shows fulfilment, payment and a dated timeline. The cost view pairs each bar with a visible label and exact amount.

This makes the follow-up action and its reason visible at the point of work. The initial explanation and progress rows consume vertical space, especially on narrow screens. The featured action needs a trustworthy source and a rule for choosing it when several records compete for attention.

## Existing design foundation

| Area | Reuse | Opportunity shown or scoped for review |
| --- | --- | --- |
| Theme and identity | Semantic `--surface-*`, `--text-*`, `--state-*`, border and focus tokens in [index.css](../../../apps/web/src/index.css). [ThemeContext](../../../apps/web/src/contexts/ThemeContext.jsx) applies the saved light/dark setting through `data-theme`. The prototype applies the same theme attribute directly to keep its controls separate from app preferences. | Keep navy navigation, blue actions and semantic state colors. Some legacy Tailwind classes receive colors through a compatibility bridge. Use semantic classes for new styles. |
| Type and spacing | Bundled Sora for headings and identity, Inter for interface text, and JetBrains Mono for aligned values. Current tokens cover controls, radius, page padding and maximum width. [Fonts and OFL notices](../../../apps/web/src/assets/fonts) | Standardize a page title, section title, field label, supporting copy and value hierarchy. Use consistent section spacing and apply the existing secondary text on light page surfaces where muted text is too faint. |
| Page anatomy and metrics | [PageHeader](../../../apps/web/src/components/ui/PageHeader.jsx), [KpiCard](../../../apps/web/src/components/ui/KpiCard.jsx), `MetricValue` and `page-panel` styles. | Dashboards and Business use different section and metric markup. Align section headings and actions. `KpiCard` currently requires an icon and a destination. Consider an additive presentation for static metrics only if approved consumers need it. |
| Buttons, forms and dialogs | Existing primary and secondary actions, [Modal](../../../apps/web/src/components/ui/Modal.jsx), labelled controls, [FormFeedback](../../../apps/web/src/components/ui/FormFeedback.jsx), searchable selects and React Hook Form. | Preserve explicit action labels and error associations. Give narrow inline feedback room and verify that transient notices leave the dialog heading and dismissal visible. |
| Navigation and layout | [Layout](../../../apps/web/src/components/layout/Layout.jsx) and Business subnavigation. Desktop uses a left rail. The current compact rail wraps at intermediate widths and scrolls horizontally on narrow screens. | Both concepts try a labelled narrow menu to expose available destinations through one control. Its discoverability remains a hypothesis. #92 owns the production navigation decision. |
| Tables, states and icons | Existing list tooling, semantic tables, [PageState](../../../apps/web/src/components/ui/PageState.jsx), `StatusBadge`, Lucide and [HelpTooltip](../../../apps/web/src/components/ui/HelpTooltip.jsx). | Use a shared status anatomy with domain-owned copy. Reuse short tooltips for definitions and native disclosure for longer detail. Keep row identity, status and values together in compact layouts. |
| Regression evidence | [Shared UI catalogue](../../architecture/SHARED_UI_CATALOGUE.md), [deterministic Playwright fixtures](../../../apps/web/visual) and the [tracked image catalogue](../../screenshots/README.md). | The Phase A gallery has its own entry and browser check. Update the permanent catalogue and affected scenarios with the approved Phase B components. |

## Reference patterns

All sources were accessed on **15 December 2026**. The prototypes use Maker Track Studio’s brand, assets and palette.

| Official reference | Observed pattern | Application to Maker Track Studio |
| --- | --- | --- |
| [Linear design refresh](https://linear.app/now/behind-the-latest-design-refresh) and [custom views](https://linear.app/docs/custom-views) | Location and view controls have distinct roles. Compact tabs, quieter navigation and configurable grouping support dense lists. | Separate the page title from dataset controls. Keep the same navigation and focus order when changing the view. Reserve boundaries and icons for meaningful groupings. |
| [Shopify Polaris metrics card](https://shopify.dev/docs/api/app-home/latest/patterns/compositions/metrics-card), [responsive DataTable](https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react/data-table) and [section layout update](https://shopify.dev/changelog/posts/what-s-new-in-polaris-2-0-0-rc-1) | Summary values help merchants scan a workspace. Responsive rows retain their identity and labels. Section actions can move below the title when width is limited. | Give metrics a clear basis and use aligned, localized money values. Let actions wrap with long labels. Reserve trends for available historical data and give visual breakdowns exact text values. |
| [Prusa Connect Local](https://www.prusa3d.com/p/connect/connect-local/) | Fleet views summarize machine state and progress. Print history keeps the file, time and result traceable. | Identify the recorded printer and job together, and distinguish planned, accepted, reserved and shipped counts. Use recorded Maker Track Studio data for progress. |
| [Bambu Handy redesign announcement](https://forum.bambulab.com/t/bambu-handy-update-next-gen-ui-smarter-controls-and-filament-inventory/254777) | Mobile controls and the print queue surface actions according to the current stage. Material views group by meaningful spool attributes. | Pair a next action with its stage and keep material type, color and measured balance together. Use a short status label wherever a color carries meaning. |
| [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Contrast, reflow, visible and unobscured focus, target size, status messages and alternatives to color are separate criteria. | Verify text and control pairs in both themes. Browser accessibility and screen-reader behavior need their own checks. |

## Evaluate the choice

| Criterion | A · Operational workspace | B · Guided visual workspace |
| --- | --- | --- |
| UX-01 evidence | Leads with names, printer context, statuses and aligned amounts. Preserves direct access in the task paths from T03 and T05. | Leads with an explicit next action, a count with a denominator and dated context. Makes the order-handoff opportunity from T05 visible earlier. |
| First-time discoverability | Shared empty states and short labels expose a starting point. The populated dashboard assumes some familiarity with the register. | A short explanation accompanies the available action. The first actionable block takes more space and depends on accurate guidance. |
| Operator efficiency and density | Five sample jobs fit in one desktop register with comparable values in columns. Minimal navigation is needed to move between rows. | Per-row progress and labels aid interpretation. More vertical scanning is needed across many jobs. |
| Visual hierarchy | Page header, key metrics and register form a compact reading order. Related contextual guidance can stay in a disclosure. | Page header, next action, progress and detail form a task-oriented reading order. A prominent block needs to earn its space on repeat visits. |
| Accessibility | Tables retain row and column semantics. Compact reflow and keyboard focus still need packaged-runtime and assistive-technology checks. | Native progress and visible labels explain the bar. Repeated progress announcements, long screens and focus order need assistive-technology checks. |
| Responsive layout and localization | Right-aligned desktop values become labelled narrow rows. Long labels can increase row height. | Flexible sections and actions allow PT-PT expansion. Narrow guided views use more vertical space. |
| Reuse and implementation | Closest to current PageHeader, PageState, list, KPI and table patterns. Fewer shared variants are required. | Reuses the same base with additional quality checks for progress, feature panels, and next-action rules. |
| Maintenance and regression | Smallest presentation change to core scanning workflows. Disclosure and reflow still need keyboard and visual tests. | More states and copy variants to validate as workflows evolve. Missing denominators or an unavailable action can invalidate the most prominent element. |
| Fit for #92–#98 | Matches high-volume workflow and cost review. Provides a stable structure for later guidance and onboarding. | Matches dashboard insights, contextual help and first-run guidance. Frequent work needs a direct route through the guidance. |

### UX-01 traceability

| Finding or baseline | Phase A example | Acceptance remains with |
| --- | --- | --- |
| UX01-09 · verified, T01 | Empty Dashboard setup specimen names the printer mode **Advanced / Avançado**. | #91 Phase B and #94. Confirm both real preset views and verify the submitted mode remains identical. |
| UX01-10 · verified, T02 | The proposed feedback convention puts persistent context inline. The two prototype state captures exercise the shared page-state anatomy. | #91 Phase B and #99. Reproduce three purchase notices followed by another dialog at 390 px and verify the heading and dismiss control remain visible and usable. |
| UX01-13 · hypothesis, T09 | A keyboard-operable labelled menu exposes available destinations. The preview also exercises the Business-disabled path. | #92 and #147. Compare discoverability with the current rail using equivalent starts. |
| UX01-05 · verified, T03 | Keyboard users can move from a job link to focused detail and dismiss the shared help with Escape. | #92 owns initial planner-dialog focus, focus containment and return. |
| UX01-02 and UX01-14 · verified, T05/T10 | Printer and job reference appear on both job presentations. The sample order uses one clearly labelled payment basis. | #92 and #95 own allocation labels and payment reconciliation in the actual workflows. |
| UX01-03, 04, 07 and 08 · observed | Empty setup, recorded progress, production handoff and a labelled cost breakdown demonstrate possible hierarchies. | #92–#97. Use the existing task segments to compare concrete behavior. |

The pass through UX-01 used these findings and task cards as evidence. The [UX-02 study materials](../ux-study-v1.2.0/README.md) define comparable start states and measurements. [#147](https://github.com/GabrielAlmd/maker-track-studio/issues/147) remains the place to test discoverability, efficiency, confidence and preference with representative people. The research record has zero participants and zero observations.

## Original Phase A recommendation

Approve **A · Operational workspace** as the default foundation. It makes job identity, quantities, costs and statuses directly comparable and fits the existing shared catalogue with a smaller implementation surface. Capture B’s progress, labelled cost composition and clear next-action examples in the downstream brief. Apply those patterns where the current workflow can supply the next permitted action and the data to explain it. Whether either direction improves task completion or reduces time remains unverified.

## Proposed Phase B scope

| Foundation | Proposed boundary |
| --- | --- |
| Type, space and focus | Define shared page, section, label, body and numeric roles using the three bundled fonts. Prefer current spacing and radius tokens. Add a spacing token only if an approved gap recurs across consumers. Keep visibly focused controls clear of clipping, overlays and notices. |
| Section and action headers | Evolve PageHeader and extract or extend a section heading where existing panel headers repeat. Keep title, supporting text and action in predictable DOM order. Allow wrap with PT-PT copy and fit small widths. |
| Metrics | Extend KpiCard or MetricValue for consistent label, value, basis and optional drill-down. Use existing formatters and domain units. Preserve explicit unavailable, zero, estimate and recorded states. |
| Status and feedback | Reuse StatusBadge, PageState and inline form feedback. Keep recorded events explicit and route transient notices away from stacked narrow-dialog controls. Share the existing printer mode vocabulary between preset and cost editor. |
| Progress and timeline | Use labelled progress with a valid denominator and a textual value. Use ordered, dated entries for recorded events. Show accepted, reserved and shipped as distinct counts and link to owning workflows where available. |
| Chart presentation | Start with labelled values and an optional bar on a shared scale. Provide exact accessible values and a source or period. Use a list or table for sparse data. Allow zero and unknown to resolve to different states. |
| Color and licensing | Reuse semantic palette tokens. In light mode prefer `--text-secondary` for small copy directly on the page. Evaluate any additive token with real pairs in both themes. Keep local brand marks, Lucide icons, bundled OFL fonts and existing license notices. |
| Engineering | Shared visual primitives belong with existing UI owners. Domain values, API contracts, IDs, accepted terms, persistence, history and access rules retain their current owners. Both runtimes and Business-disabled paths enter Phase B regression checks. |

## Downstream handover

| Issue | Input from UX-03 |
| --- | --- |
| [#92 · Workflows and navigation](https://github.com/GabrielAlmd/maker-track-studio/issues/92) | Compare the compact menu and labelled records with T03, T05 and T09. Keep actual action eligibility, draft and focus behavior with the workflow. |
| [#93 · Dashboards](https://github.com/GabrielAlmd/maker-track-studio/issues/93) | Adopt approved metric, progress and visual breakdown patterns using recorded values and explicit units, basis and coverage. |
| [#94 · Contextual help](https://github.com/GabrielAlmd/maker-track-studio/issues/94) | Keep short definitions with HelpTooltip and richer interactions in accessible disclosure. Coordinate the shared printer mode labels. |
| [#95 · Calculation transparency](https://github.com/GabrielAlmd/maker-track-studio/issues/95) | Use the amount, basis, source and unavailable conventions for historical, actual, reference and estimated results. |
| [#96 · Help Center](https://github.com/GabrielAlmd/maker-track-studio/issues/96) | Reuse page/section headings, state controls and responsive layout for offline articles and search. |
| [#97 · Onboarding](https://github.com/GabrielAlmd/maker-track-studio/issues/97) | Reuse the empty setup and next-action anatomy with real state. Required runtime setup stays with the relevant workflow. |
| [#98 · User guides](https://github.com/GabrielAlmd/maker-track-studio/issues/98) | Capture approved, integrated screens in both locales. Use the established action and status vocabulary. |
| [#99 · Final validation](https://github.com/GabrielAlmd/maker-track-studio/issues/99) | Retain these Phase A captures through final validation. Compare integrated builds with UX-01/02 through equivalent task starts. Verify keyboard, screen reader, themes, locales, offline behavior and both packaged runtimes. |

## Phase A checks

- The clean local `develop` branch, its remote-tracking ref and GitHub’s current branch tip matched at `a96b44962e2f4f0c09717e7d39dafd8445217309`. GitHub confirmed the native parent #88 and blockers #89 and #90. Both blockers are closed and their changes are integrated through [PR #144](https://github.com/GabrielAlmd/maker-track-studio/pull/144) and [PR #146](https://github.com/GabrielAlmd/maker-track-studio/pull/146).
- The [isolated Chromium check](../../../apps/web/visual/ux-03/check.mjs) exercised 24 screen variants, four loading and empty fixtures, 12 additional reflow checks at 320 and 900 px, sampled text contrast, keyboard focus, tooltip dismissal, reduced motion, navigation and Business availability. It verified that all requested assets were local. The screenshots use those same synthetic fixtures.
- Frontend lint, the default build and 44 focused Dashboard, PageState, Layout and localization tests passed. The ordinary frontend build output matched the verified `develop` build byte for byte.
- Screen-reader, packaged Desktop and Self-Hosted integration, actual purchase notice placement and the real printer preset are Phase B or downstream checks. Participant outcomes remain deferred to #147.

## Maintainer decision

Review [Direction C](direction-c.md) and approve it or request a targeted revision. Phase B begins with explicit maintainer approval. Its durable usage guidance belongs in the shared component catalogue. This folder and the preview entry are temporary evidence retained through #99.
