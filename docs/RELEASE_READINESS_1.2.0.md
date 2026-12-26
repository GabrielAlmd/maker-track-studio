# Maker Track Studio v1.2.0 release qualification

**Status: stable promotion pending.** This is the current release decision index, not a claim that the stable release has been published. The [release notes](RELEASE_NOTES_1.2.0.md) describe the implemented product. The [release policy](PUBLIC_RELEASE.md) and [branching procedure](development/branching-and-releases.md) remain authoritative.

## Reviewed candidate and scope

| Identity | Value |
| --- | --- |
| Previous published stable and reviewed main base | [v1.1.0 / 698295943285ed9dfe09ece11b5ca39ef949946e](https://github.com/GabrielAlmd/maker-track-studio/commit/698295943285ed9dfe09ece11b5ca39ef949946e) |
| Published Desktop preview | [v1.2.0-rc.2](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.2.0-rc.2) |
| RC.2 source / develop at preparation | [df4c1aa1de2f5a97003846e551eff56e8fcd9809](https://github.com/GabrielAlmd/maker-track-studio/commit/df4c1aa1de2f5a97003846e551eff56e8fcd9809) |
| RC.2 tree | `81c499e01af5d459d642ce7460bff930bb2c4799` |
| Comparison on 26 December 2026 | RC.2 identical to develop; main is the merge base, 20 commits ahead / 0 behind. |
| Release tracking | [Epic #88](https://github.com/GabrielAlmd/maker-track-studio/issues/88), [qualification #99](https://github.com/GabrielAlmd/maker-track-studio/issues/99) |

v1.2.0 introduces the approved [visual foundation](architecture/VISUAL_FOUNDATION.md), streamlined operational workflows and recorded dashboard insights, cost explanations, [offline Help Center](architecture/HELP_CENTER.md), [optional setup](development/setup-guidance.md), and explicit recovery consent. The Windows NSIS handoff adds an optional verified installer copy ([updater contract](architecture/DESKTOP_UPDATES.md)). Stable automatic installer execution is not implemented. Existing SQLite/backup format and canonical business contracts are retained. The official v1.1.0 image and Desktop packages are the previous stable upgrade baseline, not a development artifact.

## Executed evidence

The [21 December integrated report](development/ux-audit-v1.2.0/final-qualification.md) records the exact earlier candidate `b9a33a5c483af66a424f34eccce503a8c7ae3a61`, its independent technical reviews, official v1.1.0 upgrade and recovery checks, task measurements, archive/digest identities and remaining gaps. Those results refer to that revision, not the later RC.2 tree.

The [RC.2 tag workflow, run 51295935331](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/51295935331), was inspected on 26 December. The following latest-attempt job conclusions were observed:

| Gate | RC.2 evidence |
| --- | --- |
| Tag validation and locked dependency checks | PASS |
| Backend vet/tests, frontend lint/tests/build | PASS |
| Windows and Linux package build/tests | PASS |
| LAN HTTPS security and visual catalogue | PASS |
| Native Self-Hosted AMD64 and ARM64 validation | PASS (preview; Stable publication and positive release gate skipped as designed) |
| Tagged Desktop release publisher | FAIL — draft read-back expected exactly one matching draft; maintainer subsequently completed publication manually. This does not establish a successful automatic draft verifier. |

The publication failure is a separate release-readiness issue, not a successful verification. Inspect and disposition it before Stable tag authorization; do not bypass the draft identity, asset or body checks. No Stable image is published by a Desktop preview.

## Maintainer acceptance and unresolved checks

On 26 December the maintainer reported downloading RC.2 from RC.1, then manually installing on a physical Windows PC without problems. The reported settings screen showed installed version 1.2.0-rc.2, a successful update check and recovery-copy path. This establishes reported installation and startup only; it is not independent proof of a recovery restore, preservation of every historical record, exported installer edge cases or a complete test of automatic installation (which is disabled).

| Acceptance area | Status |
| --- | --- |
| Physical Windows RC.1 → RC.2 manual update and startup | PASS — maintainer reported |
| Windows native export/enforced ACL, destination edge cases, cancellation, recovery read-back | Not fully observed |
| Physical Linux acceptance; second trusted LAN device; guest/WAN boundary | Pending evidence or explicit maintainer disposition under release policy |
| Windows packaged offline Help/onboarding; interactive offline browser inside running OCI; spoken screen-reader and complete contrast/accessibility coverage | Pending evidence or explicit scope disposition |
| Representative human research | Deferred to [#147](https://github.com/GabrielAlmd/maker-track-studio/issues/147); no participant outcomes claimed |
| Bilingual notes and public documentation | Prepared for review |
| Exact final promotion PR tree, independent combined consistency review, all required CI, maintainer decision | Pending |
| Stable annotated tag and published body/assets/image digest verification | Pending separate authorization |

## Documentation disposition

The active [developer wiki](README.md) points to current user guidance, architecture and release notes. The original implementation audit, exact qualification evidence and research materials remain available: [UX audit](development/ux-audit-v1.2.0/README.md), [study pack](development/ux-study-v1.2.0/README.md), [approved design and archive index](development/ux-design-v1.2.0/README.md). Historical v1.1.0 records and release-specific contracts are preserved without relabelling their evidence.

The temporary Phase A A/B/C Vite preview has no application entry, npm command or hosted regression consumer. It is archived at the immutable RC.2 source revision above; the measured Direction C comparison, iconography and synthetic research records remain in the active docs. The permanent [Playwright screenshot catalogue](screenshots/README.md) and product tests are unchanged.

Before promoting, record the final reviewed develop head, main base, test-merge SHA and tree, exact required checks, independent combined review and maintainer dispositions in the promotion PR and issue #99. After an authorized merge verify its parents and tree; only then obtain separate authorization for protected stable tag publication.
