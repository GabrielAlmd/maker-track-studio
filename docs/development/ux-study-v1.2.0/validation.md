# Technical validation and consistency review

## Baseline and scope

Clean local `develop`, fetched `origin/develop` and `FETCH_HEAD` agreed on
`88636c6e159fc5b3fca80d009d995244c25302d3`. That is the squash merge commit
for [PR #144](https://github.com/GabrielAlmd/maker-track-studio/pull/144).
[#89](https://github.com/GabrielAlmd/maker-track-studio/issues/89) was closed
and was the only native blocker of [#90](https://github.com/GabrielAlmd/maker-track-studio/issues/90).
Issue #90 was open with no discussion comments at preflight. The runtime
source and deployment files at the audited `develop` tip match the pinned
v1.1.0 release; the new study runner is a test-only entry point.

| Fresh technical check | Result |
| --- | --- |
| `npm run build` in apps/web and `go build` for `./cmd/server` and `./cmd/selfhostctl` in apps/api | Passed against the unchanged runtime source. Vite emitted its existing bundle-size warning. |
| Existing `scripts/test_lan_proxy.py --browser` with built artifacts | Passed TLS, authentication, browser workflows, replacement round trip and password rotation. Included inventory, narrow purchase reuse, model material requirements, production and draft recovery, formal orders, fulfilment and Quick Sale. |
| `scripts/test_lan_proxy.py --study smoke` | Fresh DB at 1440×960 EN dark, 900×900 EN dark, and 390×844 PT-PT light. Each opened Settings with no updater and posted a reset marker. The following fresh session again started with an empty printer list. Chromium 153.0.8010.12. |
| `scripts/test_lan_proxy.py --study headed` on a private X display | Opened a real Chromium window on the fresh study workspace. Closing the tab exited the launcher cleanly. |
| Published Linux Desktop on a private X display | Download digest matched the published archive identity and UX-01. Executable confirmed v1.1.0 and commit `698295943285ed9dfe09ece11b5ca39ef949946e`. Window appeared, isolated SQLite was created and loopback readiness returned HTTP 200. |
| Focused `go test ./handlers -run 'Test(OrderFinanceEntriesAndRestore\|DesktopDataExportImportRoundTrip\|DesktopDataImportRejectsInvalidZIP\|PDFReportUsesPeriodValidationAndReturnsDocument\|ProductionCostProjectionsSumRoundedJobsAndReportCoverage)$'` | Passed finance, restore and covered report checks using test data. |
| `node --check apps/web/integration/usability-study.mjs`, ESLint on that script, task/Markdown cross-references and `git diff --check` | Passed. |

## Task evidence map

All ten study cards, their lettered segments and starts were checked against
the [UX-01 tasks](../ux-audit-v1.2.0/tasks.md). T02, T03 model defaults
and draft recovery, T04 and T05 have related fresh browser regression
evidence. The fresh browser and Go checks also cover building blocks for
T06, T07, T09 and T10. T01 Desktop startup and T08 package identity were
rechecked. The exact model/slicer mappings, report readership, valid and
invalid backup UX, packaged channel and offline behavior, and the conflicting
finance label use retained UX-01 evidence. Staged task data are prepared
with the documented manual recipes. The technical runs verify the launcher
and existing fixture paths. No full set of ten human or scripted study
sessions was run.

## Consistency review

**PASS for revised #90 preparation scope.** Primary-agent review of the
complete study packet and test-only harness diff against
`88636c6e159fc5b3fca80d009d995244c25302d3`. The scope adjustment changes
documentation only. Its Markdown links, task IDs and complete diff whitespace
were checked again, and the launcher and runtime were byte-identical to the
previous validated PR head. The PR records final-head hosted checks.

- The new mode reuses the Nginx template, fresh temporary workspace and
  Playwright dependency. The existing browser test keeps its assertions
  and still runs through the default `--browser` entry point.
- The study-specific proxy binds to loopback. Authentication and the pinned
  disposable TLS certificate remain in place. The moderator browser
  receives generated credentials over stdin. Runtime processes and their
  temporary directories are scoped to one invocation. The repository
  security checklist was applied to the changed test I/O and network setup.
- Study materials use only synthetic data. The diff touches no production
  runtime, UI, services, schema, calculation, report, release or review
  gate. Tracked screenshots did not need regeneration. A separate reviewer
  is inapplicable under the repository consistency risk criteria for this
  test-only mode and documentation.
- Role coverage, independent task success, terminology and confidence
  judgments, frequencies and qualitative feedback require real sessions.
  The maintainer deferred those sessions to #147. #99 retains technical,
  functional, visual, accessibility and packaged-runtime validation,
  including the existing release quality and integrity gates.
