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
| Eligible Desktop updater | Official Linux AMD64 v1.1.0 package, Xvfb 1280×800 and separate local data/config paths | Passed discovery of all four channels, Beta warning, cancellation back to Stable and offline retry without a false successful check. Dashboard remained accessible. Captures 44–49. |
| LAN teardown follow-up | Existing `scripts/test_lan_proxy.py --api … --helper … --web-root apps/web/dist`, using the previously built baseline binaries | Passed with exit 0. Proxy reload accepted the rotated password and rejected the old one. The harness exited both managed process contexts and its temporary directory context. This closes the missing portion of the interactive capture run. |
| Additional qualification | Windows UI, full package/OCI qualification, screen reader and participant research | The Windows portable executable reported the release version and commit. The isolated WebView did not yield usable UI evidence, so Linux supplied the required walkthrough. Full updater, installation and OCI qualification remain in the tagged release run. Screen-reader and human usability checks remain follow-up work for #99 and #90. |

The Linux archive from the [official release](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.1.0)
matched the published SHA-256 `da66d15776ebe6dc51630a39066ad4bebc3a53eb1a83270edf32f0781b271b65`.
The extracted executable ran from the original portable layout in a private
Xvfb session. A process-scoped unreachable HTTPS proxy simulated loss of the
release source without disconnecting the machine or changing its proxy settings.

## Full-diff consistency review

**Decision · PASS WITH WARNINGS.** Mandatory UX-01 evidence is complete.
The warnings concern Windows UI coverage, the existing High restore-consent
finding and later accessibility and research checks. Hosted CI is a separate
merge gate on the exact PR head.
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
| UX and accessibility | Audited visible evidence, keyboard behavior, states and selected widths and locales. UX01-05 is a reproduced initial focus issue. The eligible Linux package walkthrough covered the remaining updater criteria. |
| Security and runtime | Captures use synthetic records. Runtime credentials, certificates, SQLite, archives, logs and built binaries stay outside the diff. The real authenticated harness exercised existing boundary assertions. Installer and publisher trust claims are limited to release evidence. |
| Regression and readiness | Existing relevant suites passed and issue graph is recorded. Retained checks cover the unchanged application tree. Record required hosted CI on the final PR head. |

Hybrid orchestration was evaluated. The installed policy requires specific
authorization for deployment of workers on a real project. This audit used
direct deterministic checks and primary-agent review.

## Checklist evidence for #89

All five acceptance criteria have evidence in the audit, capture catalogue
and proposed remediation disposition. There were no Critical findings.
The only High finding is identified for recovery-owner review.
The documentation changed no runtime behavior, so new product regression
assertions are inapplicable. Existing relevant regression checks and the
targeted walkthroughs cover this documentation audit. Checks proposed in the
restore-consent issue belong to its own implementation.
