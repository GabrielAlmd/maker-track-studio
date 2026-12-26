# Release baseline verification

| Check | Evidence |
| --- | --- |
| Clean start | `git status --short --branch` showed clean `develop` tracking `origin/develop`. |
| Remote synchronization | `git fetch origin develop --tags` completed. `git ls-remote origin` and both local refs agreed on `85d6bba1f4ca5f453c514e925081b8a3b6788ea8`. |
| Stable publication | GitHub reported stable, non-draft publication on 14 December 2026 at 15:21:17 UTC. The remote annotated tag peeled to `698295943285ed9dfe09ece11b5ca39ef949946e`. [v1.1.0 release](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.1.0) |
| Baseline identity | `git merge-base --is-ancestor v1.1.0 origin/develop` returned success. The published commit and `develop` share tree `97bbacea97b7d911492f050d1187a1e6cf8ba1da` after the return merge in [PR #143](https://github.com/GabrielAlmd/maker-track-studio/pull/143). |
| Published qualification | The main run and tag run succeeded. The tag run includes Windows and Linux smoke checks, Chromium, visual catalogue, native AMD64 and ARM64 Self-Hosted validation, positive native qualification, image and desktop publication. [Main run](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49327076523) · [Tag run](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49318361115) |
| Work branch | Created `docs/89-product-experience-audit` from the verified `develop` tip. |

## Issue graph at the start of the audit

Read the bodies, acceptance criteria, engineering checklists, and reported
comment counts. GitHub returned **zero comments** on #70, #71 and #88–#99.
Native children of #88 were #89–#99. Native dependencies matched the map below.

| Issue | Scope | Native blockers | Status at preflight |
| --- | --- | --- | --- |
| [#88](https://github.com/GabrielAlmd/maker-track-studio/issues/88) | Product Experience Epic | None | Open |
| [#89](https://github.com/GabrielAlmd/maker-track-studio/issues/89) | Audit | #70, #71 | Open |
| #90 | Real-user testing | #89 | Open |
| #91 | Visual design | #89, #90 | Open |
| #92 | Workflow simplification | #90, #91 | Open |
| #93 | Visual dashboards | #91, #92 | Open |
| #94 | Contextual help | #91 | Open |
| #95 | Calculation transparency | #93, #94 | Open |
| #96 | Offline Help Center | #94 | Open |
| #97 | Onboarding | #92, #96 | Open |
| #98 | Localized guidance | #95, #96, #97 | Open |
| #99 | Final qualification | #92–#98 | Open |

Both mandatory prerequisites were integrated. [#70](https://github.com/GabrielAlmd/maker-track-studio/issues/70)
landed in #108 (`4f4031a`). [#71](https://github.com/GabrielAlmd/maker-track-studio/issues/71)
is closed and all 12 native children (#72–#83) are closed. The released tree
contains the cost contracts, shared UI catalogue, cross-module gates and
UX qualification from #84–#87 and #100–#107. #70 and #71 contain unchecked
text boxes. The closed native states, integrated tree and tagged release
run are the prerequisite evidence. The audit makes no edits to historical checklists.

## Effects of final v1.1.0 changes on v1.2.0

| Released change | Consequence for the audit and roadmap |
| --- | --- |
| #108 Desktop update manager, #109 and #139 build identity | Test discoverability and channel explanation against the existing Desktop Settings tab. Keep development build eligibility and signature/manual installation rules intact. |
| #119 proposal decline, #127 model history, #129 legacy order selection | Use current decision and lifecycle controls when reproducing tasks. Explain declined, historical and unverified records in #92 and #98. |
| #126 verified pre-replacement archives | Evaluate consent and recovery discoverability as UI issues. Maintain the fail-closed archive contract. |
| #128 physical printer report attribution and #137 Business aggregation | Use captured machine and dispatch basis. Include coverage and paid versus agreed amounts in #93, #95 and #99. |
| #138 localization and #140 PDF layout | Use final PT-PT and PDF controls as the baseline. Scope remaining gaps to reproduced behavior. |
| #141 dependency and OCI evidence update and #142 qualification record | Keep source audit results, fixture screenshots and published package qualifications independently traceable. |

No change to the approved dependency order is required by these release changes.
The [findings register](findings.md) lists proposed scope decisions.
