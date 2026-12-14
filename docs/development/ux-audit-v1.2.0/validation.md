# Validation and consistency review

## Executed checks

The application evidence uses source tree
`97bbacea97b7d911492f050d1187a1e6cf8ba1da` from `85d6bba`.
This audit changes documentation and PNG evidence only.

| Scope | Command or evidence | Result |
| --- | --- | --- |
| Frontend | `npm run lint` and `npm test -- --maxWorkers=3 --reporter=dot` | Passed. 60 files and 378 tests. Tests emitted React `act` warnings. |
| Web and embedded frontend | `npm run build` and `node apps/desktop/scripts/build-frontend.mjs` | Passed. Vite warned about the main bundle size. |
| API | `go test ./...` and `go vet ./...` from `apps/api` | Passed. |
| Desktop | `go build -tags 'desktop,production,webkit2_41' -o /path/to/temp/studio .` and `go test -tags webkit2_41 ./...` | Passed. Real Linux Wails window captured from disposable workspace. |
| Browser input | `npm run test:browser:cost-inputs` | Passed for 0, 0.5, 0.25 and 1.5 hours in Chromium with the existing HTTP fixtures. |
| Visual catalogue | `MAKER_TRACK_PREBUILT_WEB=1 npm run screenshots:check` | Passed all 178 cases after building both frontends. No snapshot updates. |
| Live LAN walkthrough | Capture copy of `scripts/test_lan_proxy.py --browser` and `apps/web/integration/lan-proxy.mjs` | Chromium workflow assertions completed, including an empty page-error list. Interactive capture session later hit the outer timeout, so that invocation did not reach its final proxy teardown checks. |
| Live LAN PT-PT and narrow checks | Same authenticated HTTPS harness with a dedicated light PT-PT walkthrough | Passed settings, Business disabled, updater absent, narrow core navigation and final harness assertions including password rotation. A reload without connectivity failed as expected for a disconnected LAN browser. |
| Live LAN finance commands | Separate small Quick Sale fixture against authenticated HTTPS and SQLite | Passed posting and reloading invoice €24, payment €24 and linked €5 refund. The final API balance was €5. The header/status discrepancy is UX01-14. |
| Slicer and recovery | Actual G-code fixture file input and real ZIP round trip in LAN UI | Verified two imported planned runs saved, per-model tool review, invalid ZIP rejected, valid import replaced active data and pre-replacement archive appeared. Archive undo in the operator UI remains untested. |
| Previously published packages | [Tag run](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49318361115) | Successful published-release qualification including Windows, Linux and native Self-Hosted. This run predates this documentation branch. |
| Fresh packaged-runtime sweep | Windows package, native OCI matrix and eligible Linux package update interaction | Not run locally. Docker Desktop integration was unavailable. The native window showed development-build eligibility. |
| Assistive technology, human research and hosted final-head checks | Screen reader, participant observation and PR CI | Screen reader not run. Human work belongs to #90 and #99. Hosted branch checks depend on publication of the branch. |

## Full-diff consistency review

**Decision · FAIL for readiness while mandatory audit coverage remains
incomplete.** The product findings and task baselines remain reviewable.
Reviewed target `origin/develop` at `85d6bba1f4ca5f453c514e925081b8a3b6788ea8`.
Primary agent review of the UX-01 documentation and screenshot changes.
Independent review is inapplicable to this diff under
[the repository review criteria](../../../.agents/prompts/review-consistency.md).
The diff changes no application code, persistence, cost contract, release
or review gates. The findings still require decisions by their owners.

| Lens | Evidence |
| --- | --- |
| Architecture and reuse | Scope uses shared Desktop and browser app, existing UI descriptions, fixture tests, screenshot convention and LAN harness. Findings direct improvements to the current owners and shared components. |
| Data integrity and compatibility | No contract, identifier, migration, schema or backup file in the diff. Real disposable restore behind authenticated HTTPS verified UX01-01. It is the only High finding and remains open for recovery-owner review. |
| Calculations and production | No calculation changes. The two-machine fixture, Quick Sale and covered report tie to existing authoritative cost outputs. The audit does not generalize fixture parity to all financial workflows. |
| UX and accessibility | Audited visible evidence, keyboard behavior, states and selected widths and locales. UX01-05 is a reproduced initial focus issue. The supported Desktop updater still needs a direct walkthrough. |
| Security and runtime | Captures use synthetic records. Runtime credentials, certificates, SQLite, archives, logs and built binaries stay outside the diff. The real authenticated harness exercised existing boundary assertions. Installer and publisher trust claims are limited to release evidence. |
| Regression and readiness | Existing relevant suites passed and issue graph is recorded. Keep the PR draft until required coverage is resolved and record hosted CI separately. |

Hybrid orchestration was evaluated. The installed policy requires specific
authorization for deployment of workers on a real project. This audit used
direct deterministic checks and primary-agent review.

## Checklist evidence for #89

The findings register, criteria review and personas have evidence in the
audit documents. The documented screenshots and task paths cover primary
flows with the limitations above. Publication, final applicable coverage and
the GitHub branch/PR criterion each require separate confirmation. Check only
items whose full wording is supported after reading the current issue.
