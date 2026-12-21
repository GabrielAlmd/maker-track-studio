# v1.2.0 integrated qualification — #99

**Verdict: BLOCKED.** The exact integrated candidate has a reproduced high-severity financial presentation defect. The remediation must integrate and the resulting candidate must be qualified. The official v1.1.0 upgrade baseline is also missing from the current native release workflow configuration. Maintainer acceptance and release publication remain separate decisions.

## Candidate and scope

| Item | Verified identity |
| --- | --- |
| Integrated develop, fetched and confirmed against remote | `8e1ea079e85436bd50f34089a6bd5b0ed76a71d2` |
| Candidate Git tree | `91c5b2e47d2247cd3e10e4772876faa43fb39d6a` |
| Official v1.1.0 / main / merge base | `698295943285ed9dfe09ece11b5ca39ef949946e` (`97bbacea97b7d911492f050d1187a1e6cf8ba1da`) |
| Final contribution PR #156 head | `5a04181ae577b4877090a8217fe3c899c8600b57`, identical Git tree to candidate |

Qualification on 21 December 2026 uses the [UX-01 audit](README.md), [task baselines](tasks.md), [UX-02 starts and measurement definitions](../ux-study-v1.2.0/environment.md), [Direction C](../ux-design-v1.2.0/direction-c.md), [canonical contracts](../../architecture/CANONICAL_CONTRACTS_V1_1.md), [v1.1.0 regression gates](../../architecture/REGRESSION_GATES_V1_1.md) and [released qualification](../../RELEASE_READINESS_1.1.0.md). The existing browser harness, fixtures, canonical Go tests and package smokes were reused. The clean candidate was extracted from Git into `/tmp/mts-99-8e1ea07/source` because the maintainer checkout already had an unrelated Desktop `go.sum` edit. Installed frontend package metadata matched the committed lock for all 306 installed entries. All databases, archives, browser profiles and test records were disposable. The development package labels the exact source `1.2.0-dev` using the existing commit/version build flags.

All mandatory prerequisites were closed and are integrated through the following develop-target contributions. Each final PR had all applicable hosted checks successful.

| Issue | PR | Integrated commit | Final CI |
| --- | --- | --- | --- |
| #92 | #149 | `45bd0639e4d118da3af6ad961f1a6f15351ee143` | [49653185054](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49653185054) |
| #93 | #150 | `b957ce6f2394ef31030e0f119c3d0efd7e9835d8` | [50181245296](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50181245296) |
| #94 | #151 | `021326a4a725d5c69d5f8dd1ea2f211f98c191dd` | [50268147554](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50268147554) |
| #95 | #152 | `483df191b86b0782b327b9c3e2d0e05f57b2fe8c` | [50680910541](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50680910541) |
| #96 | #153 | `b4e5c544092ab3213cd3d33eaa98f5597aedb60f` | [50683858007](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50683858007) |
| #97 | #154 | `fbb00388567217e1c4a18cbb2e3f7754ba2319a5` | [50754443713](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50754443713) |
| #98 | #156 | `8e1ea079e85436bd50f34089a6bd5b0ed76a71d2` | [50755848887](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50755848887) |
| #145 | #155 | `ba8f9d446823ca43c2f75cc6852531edf5175d5a` | [50675105505](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50675105505) |

#89–#91 and #73 are closed. Issue states and the dependency map were read during preparation; #147 remains open and outside the release prerequisite chain. The earlier stacked checklist notes are historical. The final develop-target contribution checkboxes of #95, #96 and #98 were updated and read back. #96 packaged offline runtime criterion stays unchecked until both packaged runtime claims are verified.

## Technical task comparison

Counts use the [UX-01 definitions](tasks.md) and are deliberate activations or committed field edits within the named segment. Harness setup, inspection, and navigation outside the defined segment are excluded. Results are derived from executed assertions and code paths with the same synthetic inputs where used. Differences in starting state or fixture are labelled. The LAN suite carries state across tasks, so it only establishes equivalent measured subflows, not ten independently reset study sessions.

| Task / segment | v1.1.0 baseline | Integrated observation |
| --- | --- | --- |
| T01 preset | 6 actions; €0.0809/h at €0.20/kWh | Additional real LAN probe on fresh A01 seed (one Proxy fixture, Business disabled, EN) verified 6 actions: open, search, Enter, apply, nickname, create. Mode 1 in review and Advanced on saved card; Edit costs, set €0.25/kWh and Save; API read-back matched. Packaged startup passed. Fresh Desktop language-selection and exact €0.0809/h preview comparison remain outstanding. |
| T02 repeat purchase, 390×844 | 7 actions after opening form | 7 actions (search, Enter, reuse details/quantity, date, price, price edit, save). Focus stays on picker, reload retains €23.75 and COPPER-2; pause/resume and 12.5 g count passed. |
| T03 two plates after restored draft | 11 actions, 3 runs initially, remove blank run; 3272 px scroll content at 900×900 | 10 actions (file selection, 2 quantities, 3 searches, 3 selections, save); 2 runs with 63/25 min and 12.50/4.25/8.75 g, unchanged stock. Model defaults 50 min/43 g and restored draft date verified. Focus on dialog heading, forward/reverse Tab, Escape and focus return passed. Exact single-file model review and scroll-height remeasurement outstanding. |
| T04 printer mix | 12 actions for the mix; €5.70 display, €11.39 total, €9.49 suggested | 12 same mix actions in real LAN (2 add/search/select pairs, 4 edits, 2 confirmations). Zero quantity rejected; optional cost explanation opens by keyboard without losing reference or price. €25.98 revenue and €14.59 estimated profit survive reload. |
| T05 formal order | Two plan/start/complete saves each, one allocation save; four fulfilment writes. €1.28 frozen cost; order €24 | Same write counts, matching lot labels and keyboard selection. Injected load failure recovers via Try again. Both lots shipped; zero on-hand/reserved finished units; €0.57 and €0.71 actual costs. Issue opens exact document in one activation (prior two). **FAIL for no-reload financial summary**, see finding F1. |
| T06 period PDF | 3 actions plus month edit when required; prior coverage 1/2, €24 covered revenue, €1.28 cost, €22.72 profit | Additional real LAN probe after T05 and T04 used 900×900 and monthly December 2026: Period report, Generate ZIP, PDF report, Generate PDF (4 combined activations; PDF-only route 3), no month edit. CSV confirmed precisely 2 V2 orders, 1 covered, 2400 payable, 128 cost and 2272 profit cents; actual PDF bytes downloaded. |
| T07 restore from backup tab | File select and import, 2 actions | File select, import, explicit confirm, 3 actions. Cancel and Escape preserve selected file, marker and draft scope with zero POSTs. Confirm removes marker; restoring retained recovery ZIP returns it. Invalid ZIP unchanged. Marker uses synthetic printer in the LAN fixture rather than filament. |
| T08 updater | Settings then Software Updates, 2 activations; four channels, Beta cancellation, unreachable source | Desktop catalogue and updater Go suite passed. Actual packaged Linux dev build: two activations, all four channels, Beta warning shown, Cancel leaves Stable selected, unsupported distribution and manual fallback text verified via native WebKit AT-SPI. Eligible published-candidate discovery/download/install fallback remains outstanding; development package intentionally lacks update eligibility. |
| T09 disabled Business, narrow | Core links remain, old route redirects, scroll navigation | Actual toggle, route redirect, inventory access and re-enable passed. PT-PT narrow catalogue verifies visible expanded sections via toggle and navigation focus. Two deliberate activations via expanded rail; baseline scroll gesture count unknown. Offline browser origin reload still requires local server. |
| T10 invoice/payment/refund | 3 writes, 1 original selection; header and ledger differed | Same writes/selection; €24 invoiced, €19 net paid, €5 outstanding after linked €5 refund. Header and ledger show partially refunded. |

Supplemental T06 report probe succeeded before the combined diagnostic stopped at a subsequent English-only selector while the browser retained PT-PT from the quote fixture. T01 was then executed from its own fresh A01 start; the first attempt selected both the cost help button and input by partial label, so the diagnostic was corrected to target the exact textbox role. The subsequent fresh A01 probe passed in 3.7 seconds. These were temporary harness additions only, on the same candidate builds.

Human completion, elapsed times, errors, assistance, discoverability, confidence and satisfaction remain **unverified**. Zero participants/observations were collected. Automated scenario seconds below are harness execution times only.

## Executed evidence matrix

| Gate | Result and evidence |
| --- | --- |
| Go API tests | All packages passed except two standalone smoke tests initially denied socket creation by sandbox. `go test -count=1 ./cmd/server` with isolated loopback access passed both. API `go vet ./...` passed. |
| Desktop Go tests/vet | `go test -buildvcs=false ./...`, `go vet ./...` passed, including updater. The Git archive copy requires disabled automatic VCS stamping; build flags set candidate SHA explicitly. Hosted native tests also passed. |
| Frontend lint/unit/build | Lint passed. First concurrent run failed 3/423 (two 5-second timeouts and Dashboard missing Orders heading). All 25 affected tests passed in isolation and full repeat passed 69 files/423 tests in 17.34 s; contention is a plausible explanation, exact causes unproven. Web and Desktop frontend production builds passed with existing bundle-size warning. |
| Full deterministic catalogue | 212 passed in 2.3 minutes with snapshot updates disabled. Initial sandbox preview startup failed on local socket restriction; permitted isolated loopback run passed. Both themes, EN/PT-PT, wide/compact/narrow, Business enabled/disabled, focus, progress, help overlay and restore confirmation. No tracked screenshots regenerated. |
| Authenticated LAN regression | Two complete passes, 100.9 s and 89.9 s within unchanged 240 s Chromium timeout. Real Nginx HTTPS, TLS, authentication, direct API denial, forged headers, CSRF, password rotation and real SQLite. Standard suite reload masks F1; independent extra probe reproduces it. |
| Financial/data integrity | Canonical regression suite passed; independent targeted cross-module conservation, weighted 60×€1.50 + 40×€1.30 = €142 / 100 = €1.42, Quick Sale manual agreed price, finance/restore, verified allocation and customer-document confidentiality tests passed. No calculation rule changes. F1 is material stale presentation despite matching backend authority. |
| Backup/restore | Real LAN consent, cancel, recovery round trip and invalid ZIP passed. API integrity tests passed, including fail-closed unusable storage, malformed archive and retained recovery snapshot. Packaged Linux smoke exercised business data and backup/export/import. |
| Offline help and setup | Tested both compiled renderer builds with network disabled: localized searches, no-result, anchors, related links, Business-disabled labelling, keyboard and context preservation. Setup lifecycle (skip, reopen, reset, scope change, recorded completion) passed in both renderer fixtures with zero writes. F2 fails separate live dirty settings route. Actual packaged Linux WebKit Help Center also passed EN/PT-PT keyboard search with unreachable process-scoped external proxies and AT-SPI checks (navigation link, search entry, result link and article heading). Packaged Self-Hosted offline coverage remains outstanding. |
| Production npm security | `npm audit --package-lock-only --omit=dev --audit-level=high` found zero vulnerabilities. Full audit reported moderate semver GHSA-rfgr-cjwv-66j6 and critical Vite development-server GHSA-p4f5-76q4-ffq7. Existing CI warns for dev-only findings, which require follow-up; no shipped production finding from audit. |
| Native Go dependency scans | Old locally installed scanner failed with Go 1.25 parser versus Go 1.26 source. Rebuilt repository-pinned govulncheck v1.7.0 in disposable path. API and tagged Desktop source scans passed; Desktop reports one required-module advisory with no reachable vulnerable symbol. Native hosted linux-amd64/arm64 and windows-amd64 scans passed. |
| Hosted Desktop | [50763210600](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50763210600) passed exact candidate SHA preflight, both Linux and Windows packaged jobs and browser checks. The existing upgrade step pins v1.0.1. Release/tag/publish jobs skipped. |
| Native Self-Hosted | [50763207623](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/50763207623) dispatched with require-upgrade=true. All jobs passed, including native AMD64/ARM64 scans, Compose, restart, relocated restore, cold-volume rollback and positive qualification gate. Downloaded both qualification JSONs; each binds the exact checkout, run, attempt and platform identity. The baseline resolver uses candidate Wails version 1.1.0 and therefore selects v1.0.1; this run cannot establish v1.1.0 → v1.2.0 qualification. No local Docker Desktop WSL daemon available. |
| Linux package upgrade | Official v1.1.0 archive SHA-256 `da66d15776ebe6dc51630a39066ad4bebc3a53eb1a83270edf32f0781b271b65` matched official SHA256SUMS and UX-01; executable identity verified (`6982959`). Local development package SHA-256 `87b190e98239806f9fbbceb7648d61788edb76c9c02839b3b00f05ba84c573f1`; binary identity `1.2.0-dev`, `8e1ea07`. On private Xvfb, existing packaged smoke passed. Existing `qualify-upgrade.py` was copied to scratch and adapted only to require baseline version 1.1.0 and label results accordingly. Historical SQL fixture initialized by released v1.1.0, model IDs/values, order terms/profit, restart, locale/update preference and cold isolated recovery passed. |
| Physical/native user environment | Hosted Windows and native OCI runners executed applicable packaged checks. Physical Windows/Linux GUI, independent trusted LAN device, guest/WAN boundary, native ARM64 hardware access and spoken screen-reader output unavailable in this session. Upgrade with v1.1.0 Windows installer and native images still required. |

Native evidence identities for run 50763207623, attempt 1, baseline v1.0.1.

| Architecture | Archive SHA-256 | Candidate configuration/runtime ID |
| --- | --- | --- |
| AMD64 | `13def72f4b2d90aaefc128efd82e8017182d7ebb3185012b6766ba218275b30b` | `38a74d553605bb1b3f1b0af7e70cc112e592442ca568b0564a93a10a089cd7a4` |
| ARM64 | `d30fde573f08a9a9e15dce6d4bc1354c61e6b74d111d3c09bc637b061f0d742f` | `e2e0d5bf4250ecaec6c68d06f3b9d32962e95ab40aef0bd131a908feb78c37cc` |

### Bounded LAN timings

Second run captured monotonic elapsed timestamps on the existing script's scenario logs. Durations are differences between adjacent scenario start/end log lines, rounded to hundredths of a second. Browser startup 3.77 s; final 89.9 s Chromium wall time excludes setup and teardown. No timeout change.

| Scenario | Seconds |
| --- | ---: |
| Backup consent and recovery | 5.99 |
| Inventory reconciliation | 5.01 |
| Supplier/reorder | 1.96 |
| Narrow purchase reuse | 1.85 |
| Model requirements | 1.59 |
| Standalone production and history | 2.29 |
| Draft recovery | 3.14 |
| Business legacy job picker | 0.80 |
| Customer/budget/proposal | 12.54 |
| Accepted-order production/fulfilment | 15.09 |
| Quick Sale | 6.69 |
| Commercial production | 7.57 |
| Business toggle | 1.33 |
| Proposal decline | 8.51 |
| Partial refund | 5.97 |
| Portuguese proposal PDF | 5.48 |

## Visual and accessibility review

Reviewed retained UX-01 production import, order summary and restore screenshots against successfully matched dark candidate catalogue screenshots; also inspected light fresh Dashboard and PT-PT narrow Help Center. The import summary identifies two plates and missing mappings and omits actual-completion fields for a planned run. Order summary adds direct links for recorded production, stock and outstanding balance, increasing visible vertical content. Restore shows filename, consequence and recovery instructions with Cancel initially focused. Setup adds a collapsible/skippable list above the operational KPIs, increasing first-run vertical content. Narrow Portuguese help search and results have labelled, structured controls. Different screenshots use different synthetic fixtures and viewport widths, so this is a qualitative comparison; pixel drift was checked against the exact curated candidate snapshots by Playwright.

[WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) serves as the reference for keyboard operation, logical focus, names/roles, reflow, error prevention, status announcements and contrast. Existing catalogue assertions exercise keyboard and focus in the help, production, restore and narrow navigation paths; native progress and cost text alternatives provide numeric values. Actual native Linux WebKit AT-SPI navigation, search-entry name, keyboard text input, result link activation and article heading passed in EN/PT-PT on a private X display. Two initial diagnostic attempts failed in the local accessibility input harness (editable-text API, then keystring synthesis); direct X11 keyboard input completed the same checks. Screen-reader spoken output and full criterion/contrast coverage remain outstanding. No accessibility certification is claimed.

## Independent consistency review and findings

Separate reviewer `/root/independent_review` reviewed the integrated production diff from official main/v1.1.0 to `8e1ea07`, canonical contracts, security checklist, existing UX baselines and the full relevant change paths. Independent targeted Go checks passed for cross-module costing and stock conservation, weighted pricing, finance/restore, proposal history and document confidentiality, verified output allocation, and three runtime recovery checks. Backend application changes are limited to the read-only verified production context in fulfilment. The calculator, persisted schemas, backup format, updater and auth/TLS setup are unchanged. Dockerfile continues to require `busybox`, `busybox-binsh` and `ssl_client` >= 1.38.0-r12.

**Independent verdict: FAIL.** Findings reproduced independently with authenticated Chromium and disposable SQLite:

- **F1 High — financial display integrity.** `apps/web/src/modules/sales/pages/SalesOrder.jsx` refreshes the finance ledger after allocation/dispatch while rendering `order.profitability` from the initial order request. After T05 with two dispatched units, Financials displays frozen dispatch €1.28 alongside Unavailable / Not calculated in the financial summary. Direct GET `/api/sales-orders/:id` provides calculated actual_frozen revenue 2400, cost 128, profit 2272 cents, margin 94.67%. Reload corrects the summary; existing standard test does this before assertion. The underlying stale projection existed before, and the ledger-only refresh in the candidate prolongs it after finance writes. Correct both projections on in-place mutations, preserve active forms, and assert cost and profit before any reload. Separate focused remediation branch `fix/99-financial-projection` at `f7e1a62` refreshes both canonical projections together using the existing generation-guarded request hook, suppresses stale snapshots during load/error, and refreshes after cancellation. A no-reload LAN assertion now verifies €1.28 cost and €22.72 profit. Cancellation regression and 17 SalesOrder tests passed; 12 affected visual snapshots passed unchanged, lint and both builds passed, and full authenticated LAN passed in 96.9 s. An earlier remediation attempt failed in the unchanged run completion path (`run.actual_cost` undefined), before the new regression assertion. A diagnostic assertion records the run on recurrence; the subsequent complete run passed, root cause remains unverified. Separate reviewer re-reviewed the final diff and returned PASS (17 tests and diff verification independently). Two read requests do not provide an atomic snapshot across simultaneous external-client writes; same-client post-mutation refresh is verified. Candidate F1 remains open until the remediation is integrated and the resulting commit requalified.
- **F2 Medium — unsaved calculation settings.** `apps/web/src/pages/CalculationSettings.jsx` exposes Return to Dashboard inside onboarding while local react-hook-form values lack a draft navigation guard. Labor cost changed from €15.00 to €37.89 with Save enabled; Dashboard navigation and re-entry discarded the edit with zero confirmation dialogs. No persisted settings were changed. Generic Help Center navigation can encounter the same gap. Guard or preserve dirty edits and cover cancellation, saved values and zero help/onboarding writes. Medium because the loss is restricted to recoverable unsaved configuration input. Scope requires a maintainer decision or focused correction before accepting the continuity criterion.
- **R1 Release dependency — version and baseline configuration.** `apps/desktop/wails.json` reports 1.1.0; `scripts/ci/self_hosted_qualification.py` selects pinned v1.0.1 for that version. Existing Desktop package workflow also explicitly uses v1.0.1. A v1.2.0 qualification must use the official v1.1.0 artifacts and image digest `sha256:9486d8a60237cfa9b869c412d97ee51f1561df76f889703d3852af1369a74e4e`; align release metadata and qualification baseline with the approved version, then rerun native upgrade and rollback. No security rule can be relaxed to obtain a pass.
- **R2 Development dependency findings.** Current npm audit reported critical Vite development-server advisory and moderate semver; the existing policy treats dev-only vulnerabilities as warnings. Track remediation separately and verify a fresh locked audit. Production npm audit and native Go scans succeeded.

## Readiness and recovery

The released v1.1.0 assets and pinned OCI image remain the recovery baseline. Local historical upgrade/restart and restore with the released executable passed on a disposable database; the fail-closed recovery point path and retained snapshot restoration passed. Native v1.1.0 image cold-volume rollback and Windows v1.1.0 upgrade remain outstanding. Review the exact release candidate after focused remediation merges, run affected financial and draft checks without page reload, complete outstanding equivalent task segments, packaged offline/updater/physical checks and the native v1.1.0 upgrade/rollback matrix. Repeat independent review against the final integrated commit and record final-head hosted evidence before requesting release approval.

Issue #99 remains open. This qualification report does not authorize promotion, tags or publication. Maintainer release approval is required after mandatory gates and accepted limitations are recorded.
