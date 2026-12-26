# v1.2.0 product experience audit

**Mandatory UX-01 coverage · PASS.** The audit exercised the primary
workflows using Linux Desktop and the authenticated Self-Hosted browser.
The follow-up completed the updater walkthrough on the official eligible
Linux v1.1.0 package and resolved LAN teardown. The audit includes fourteen
findings and ten task cards. Hosted CI is tracked on PR #144.

- [Release and dependency baseline](release-baseline.md)
- [Live screenshots](../../screenshots/ux-01/README.md)
- [Findings, acceptance tests and roadmap mapping](findings.md)
- [Reproducible task paths and measures for #90 and #99](tasks.md)
- [Validation and consistency review](validation.md)
- [Restore-consent remediation #145](https://github.com/GabrielAlmd/maker-track-studio/issues/145) · [Historical proposal](https://github.com/GabrielAlmd/maker-track-studio/blob/b9a33a5c483af66a424f34eccce503a8c7ae3a61/docs/development/ux-audit-v1.2.0/restore-consent-proposal.md)

## Coverage and observations

The first-time maker needs an obvious first print path. The experienced
operator needs fast stock entry, explicit overrides and reliable recovery.
The small-business operator needs to follow the same item from quote and
machine assignment through shipping and payment. These personas guide
task selection. Further study should use consenting participants.

| Workflow | Running-app evidence | What to keep and what to improve |
| --- | --- | --- |
| First launch and Dashboard | Desktop fresh language choice and empty Dashboard. LAN populated Dashboard with Business disabled. | Language precedes setup, and pending costs read “Not calculated”. Migration is prominent for experienced users with records. Provide a first record path for everyone else. |
| Printers and costing | LAN preset apply and creation, independent Advanced rates, edited electricity, cost help and compact view. | Default printer badge and example values support recognition. Use readable mode labels consistently and retain explanation of settings versus stored job inputs. |
| Filaments, purchases and inventory | LAN physical count, tracking pause and resume, supplier and URL readback, repeat purchase at narrow width and PT-PT empty materials. | Separate unverified stock from measured balances. Keyboard selection and previous purchase values save re-entry. Keep previously committed prices explicit and fix notice overlap. |
| Models and imports | LAN material validation, single and multi-file G-code preview, reviewed per-unit requirements and stored model details. | Clear distinction between per-tool plate total and per-piece estimate. Guide users from review to the next required mapping. |
| Standalone and multi-plate Production | LAN saved Model defaults, delayed catalogue, two-file import and save, draft consent, keyboard walkthrough and filter/history checks. | Reuse quantities and catalogue matches. Keep manual overrides, explicit stock effects and the distinction between estimated and measured material. Improve the initial focus and reduce repeated planning controls. |
| Budget, Proposal and Order | LAN customer and internal budget, validation, proposal revision and PDF, acceptance and decline, stale acceptance conflict, correction and attachment readback. | Preserve separate internal and customer-facing values, visible revision history and next steps. Use understandable money and rate entry units. |
| Order production, fulfilment and finance | LAN interrupted read and retry, assignments across two physical printers, completion, stock allocation and dispatch, financial summary after reload. Separate Quick Sale invoice, payment and linked refund posted and persisted. | Existing controls preserve cost and stock facts. Carry a recognizable production reference into the shipment selector and improve stage labels. Reconcile the payment badge with the detailed finance status. |
| Quick Sale | LAN validation, catalogue keyboard selection, weighted estimate, applied then overridden suggestion, confirmation and persisted estimate. | Optional pricing and explicit overrides keep the quick path viable. Put estimated and actual results in a legible relationship. |
| Reports and profitability | LAN period ZIP and PDF generation and ZIP CSV readback across covered and uncovered orders. | The archive distinguishes snapshots, actual and recorded values. Explain which figures are available and how their dates and coverage work. A deeper PDF output review belongs in #99. |
| Settings, backup and restore | Desktop appearance and locale. LAN export, real restore, malformed ZIP, rollback snapshot presence and localized Settings. | Preserve clear error feedback. Escalate immediate replacement without confirmation. |
| Update Manager | Native Linux settings and prerelease warning in English, localized updates in light PT-PT, absent tab in LAN. The published Linux package confirmed channel discovery, cancellation and offline behavior. | Keep channel selection and deployment boundaries. Add short eligibility, channel and offline guidance. |
| Optional module and responsive behavior | LAN core with disabled Business, real linked records after re-enable, compact 900×900 and narrow 390×844. | Core inventory and reports stay available. Test horizontal navigation discoverability with users, including keyboard scrolling. |

## Cross-cutting review

- **Hierarchy and density.** Page headers, state cards, numeric metrics and
  current-tab styling create a familiar structure. Production completion and
  formal orders need the most scanning, particularly at compact widths.
  Progressive disclosure is appropriate around subsequent run states and
  optional commercial assumptions. Keep values necessary for verification
  immediately visible when the corresponding action is performed.
- **Tokens and components.** The same sidebar and neutral card system were
  visible in both themes. Shared PageHeader, KpiCard, PageState, Modal,
  SearchableSelect, HelpTooltip and feedback components are the relevant reuse
  points. A token spot check on white primary action text against dark-theme
  blue `#2563eb` gives 5.17:1. Muted `#9da9b8` on dark card `#151c27`
  gives 7.17:1. These compare named token pairs. Complete contrast coverage,
  disabled states, badges, focus indicators, charts and any native controls
  require separate checking. See the [component catalogue](../../architecture/SHARED_UI_CATALOGUE.md).
- **Keyboard and state.** Verified Enter selection in Purchase, Model and
  Budget, field validation focus and Escape returning to Plan production
  after dialog dismissal. The production dialog keyboard entry gap is
  UX01-05. Settings exposes tab roles and selected state. Model validation
  used `aria-invalid` and visible text. Forced loading and error states
  clarified readiness and retry; draft recovery and an interrupted
  production submission preserved inputs.
- **Locale and viewport.** The native PT-PT Settings labels wrap cleanly at
  1280×800. Browser Settings, reports and empty inventory at 390×844 fit the
  body width. Larger workflows were sampled at 1440×960 and 900×900. The
  separate deterministic catalogue passed 89 scenarios in both themes,
  including narrow and PT-PT variants. No screen-reader certification or
  exhaustive locale-by-theme-by-platform matrix is inferred.

## Direction for subsequent issues

| Issue | Input from UX-01 |
| --- | --- |
| #90 | Use the task cards and common checkpoints. Test next-action cues, narrow navigation, repeated data entry, interpretation of reference costs and which allocation is shipping. |
| #91 | Compare hierarchy at first run, multi-run editor and order progress. Keep existing semantic tokens, bundled typography, state components and keyboard patterns. Correct toast placement and normalize preset mode display. |
| #92 | Prioritize recognizable shipment targets and production dialog focus. Test early, concrete next actions and named money units before reducing the number of visible controls. Decide recovery UX ownership with the maintainer. |
| #93 | Use authoritative planned, accepted, allocated and shipped quantities. Offer drill-down and accessible text alongside visuals. Show coverage whenever only some records have frozen cost. |
| #94 | Extend HelpTooltip for concise context around material mapping, units, printer basis and release channels. Test keyboard dismissal and keep rich guidance linked to a local topic. |
| #95 | Reconcile source and totals against backend results. Explain estimated, reference, actual and unavailable states in Quick Sale, orders and reports. Keep snapshots and proposal document boundaries. |
| #96 | Provide offline task articles using stable IDs for first print, stock state, pricing, recovery and Desktop updates. Preserve navigation back to active work. |
| #97 | Offer optional first-run steps derived from existing printer, material and job state. Preserve the spreadsheet path and honor optional Business. |
| #98 | Write bilingual workflow and error recovery guidance. Include report scope and Desktop channel maturity, preferences, offline checks and manual fallback. |
| #99 | Reuse exact task starts and fixture inputs. Validate final accessibility, locale and packaged runtimes and compare outcomes with actual #90 observations when available. |

The #90 protocol can be prepared from this audit. Execution remains gated by
integration of #89 under its native dependency. The approved restore-consent remediation is tracked in #145 and is a prerequisite for #99.
