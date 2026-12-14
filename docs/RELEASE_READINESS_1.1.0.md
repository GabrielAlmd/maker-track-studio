# v1.1.0 qualification record

[Epic #71](https://github.com/GabrielAlmd/maker-track-studio/issues/71) defines
the release scope. [Issue #83](https://github.com/GabrielAlmd/maker-track-studio/issues/83)
adds continuous workflow evidence to the existing Browser Quality checks.
The issue PR records the exact tested revision, results and consistency review.

## Final qualification decisions

The independent ARC-02 assessment of [promotion PR #112](https://github.com/GabrielAlmd/maker-track-studio/pull/112)
returned technical **PASS** with no new material defects. Phase 4 preparation
is complete. The maintainer recorded the physical qualification dispositions
below in [issue #125](https://github.com/GabrielAlmd/maker-track-studio/issues/125).
Promotion approval for the final candidate, protected preview and stable
publication are separate decisions.

| Candidate identity for the recorded evidence | Value |
| --- | --- |
| Reviewed `main` base and merge base | `51a805d8c3970feab4c2c354cbb7a02fb0af0a0e` |
| Reviewed `develop` head | `2792af9f49dce10442dc91feacfe28bedf2dc344` |
| Tested promotion merge checkout | `4ab93c8fdf3b177918fd6de71ff08c6ba9ff4baf` |
| Tree shared by the head and tested checkout | `f5943a9e0eed4511e7bfdd35c048da192113349f` |
| Successful CI, attempt 1 | [Promotion 49254504701](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/attempts/1), [source validation 49276262843](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49276262843/attempts/1) and [49254498876](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254498876/attempts/1), [manual OCI 49265327080](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49265327080/attempts/1) |

The promotion run passed source-stage checks, browser and visual checks, Windows
installer and portable smoke, Linux archive smoke, and native AMD64 and ARM64
Self-Hosted scans, smoke, upgrade, restart, relocated restore and cold rollback.
The Windows installer and Linux archive checks used the published v1.0.1
baseline. Windows signing was skipped for the PR, and the reviewed PE
certificate tables were empty. The locked production and full npm audits
reported zero findings, including the previously open i18next advisory after
[#141](https://github.com/GabrielAlmd/maker-track-studio/pull/141). The
[dependency security guide](DEPENDENCY_SECURITY.md) defines scan scope.

| Physical criterion | Verified or attested evidence | Maintainer disposition and residual risk |
| --- | --- | --- |
| Trusted LAN and second device | The maintainer attests to a prior successful physical iPhone session. The image digest and network observations were not recorded. Native recovery, authenticated HTTPS browser checks and offline Compose configuration provide complementary evidence. | **Accepted with unobserved scenarios.** Exact retained-image installation and recovery on the target LAN, Safari CA/hostname trust, anonymous denial, authenticated access, mobile EN/PT-PT, direct API isolation and guest/WAN denial were not verified together on that target. Real client and network policy behavior remains site-specific. |
| Physical Windows installer | The maintainer attests to a physical installation. The confirmation does not identify the package bytes or distinguish clean install from upgrade. Hosted CI exercised both paths. | **Accepted with unobserved scenarios.** Pinning the physical installation to the current installer, the individual physical install/upgrade paths, SmartScreen/UAC and elevation refusal, cancellation, locked files, interruption and installer-specific recovery were not verified. Windows policy and partial-replacement behavior on physical systems remain unobserved. |
| Portable OS trust | Earlier physical Windows tests verified the exact portable bytes and their unsigned status. Edge and Shell extraction preserved the Internet zone marker. The final normal Shell outcome was inconclusive. | **Accepted with the final trust decision unobserved.** Windows may warn, block or launch according to local policy. |
| Portable native interactions | Earlier tests observed scoped EN/PT-PT, keyboard/focus, native file dialogs and import review, report saves, startup, backup and recovery. The corrected candidate also reconciled finance and report totals and exercised production mappings through the packaged API. | **Accepted with unobserved scenarios.** Full adjacent focus traversal, end-to-end two-material selector-to-save, remaining native import saves and Business selector, finance/history and error-dialog paths were not verified. Native interaction coverage is limited to the recorded observations. |
| Physical Linux AMD64 | Hosted Linux and earlier AMD64 WSL/Xvfb checks covered package/runtime compatibility, including upgrade and restore. | **Explicit physical qualification waiver.** Physical GPU/display/input, graphical installation and dependency/trust acceptance remain unverified. The waiver applies only to physical Linux. |

See the [original portable observations](https://github.com/GabrielAlmd/maker-track-studio/issues/125#issuecomment-7602596302),
[corrected Windows and Linux package evidence on `151a1e0`](https://github.com/GabrielAlmd/maker-track-studio/issues/125#issuecomment-7681335948)
and [physical observation limits](https://github.com/GabrielAlmd/maker-track-studio/issues/125#issuecomment-7681595527).
The [`151a1e0` to `2792af9` delta](https://github.com/GabrielAlmd/maker-track-studio/compare/151a1e0636008c69c4470d9ea088b79799204bfe...2792af9f49dce10442dc91feacfe28bedf2dc344)
changed i18next and manual OCI archive retention. The promotion visual and
authenticated-browser checks cover the shared frontend delta. The earlier
physical runs remain evidence for the specific bytes and scenarios recorded.

### Package and image identities

| Promotion payload, version `1.1.0-dev` | Inner file SHA-256 |
| --- | --- |
| [Windows installer](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/artifacts/16735032835) | `94631bbfd41febe15393494fc2464760761c7ddccd9ce69ce5ae148610165251` |
| [Windows portable ZIP](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/artifacts/16735032835) | `5f51806600cd57698d353600cf05a13f9d4811c117d9a7607cba2c50cf7103b3` |
| [Linux AMD64 archive](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/artifacts/16736645637) | `51f0d7d2ecd6071af327bb7cd2495d30cbcc8b3cf74bffca6a80d2e61acaefcd` |

| Promotion-run platform | Reported OCI archive SHA-256 | Platform manifest SHA-256 | Config SHA-256 / native image ID |
| --- | --- | --- | --- |
| [AMD64](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/artifacts/16735028091) | `931843ca898e50c1f64a6afd447df837ee30dc0e251257701376ea0c0c33fe04` | `e4da5fa4e1dce7e5b7150d765cab1514b61c49dedcf645c7bdb7affc91227196` | `a2db8194afa84eb95c51116fb4d7a18f7ceefbdbf44124ac722a3db40cc0fe26` |
| [ARM64](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/artifacts/16734144970) | `4a9c1c21cc4e5392b914e5868d4ec9a935f32784fd7a1062eae01da5f4498320` | `f73dea84f53ec44d6680b3caeafa4175d5ea16ce0771c3086b4b30c556c7b4ea` | `33e21a6824647fb7125afd3efa43e23725aaf816da533285e3b6317876c6447d` |

| Retained manual-run platform | Inner `image.tar` SHA-256 | Platform manifest SHA-256 | Config SHA-256 / native image ID |
| --- | --- | --- | --- |
| [AMD64](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49265327080/artifacts/16738869395) | `56283876d02287e5ba5499acc6381417f52926dffd7b4f413ef17b7b646295b2` | `b7e0226afaf0b824cdbd8c2ad4cab28d68f0207c8910de13db3b37ff4a38d9bc` | `137908631ec6183ec07cca344a22a32b2011188cbcaec2ab8dd1bda378f3c2d1` |
| [ARM64](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49265327080/artifacts/16741520044) | `341bc26c99bc4cfe785a98465e789f015588655b6c9f5fb0308b0234a68442e5` | `2305d8bc628a806a32c00fe6de4419872b046ee41135745887c52a229ffd90af` | `b89442ac1724f32a5700b710c08218d21678c1f626705918b5c879948d184073` |

The promotion and manual OCI runs produced distinct images. Each used the
published v1.0.1 index documented in [the native upgrade record](#native-self-hosted-upgrade-and-rollback).
The [promotion verifier](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49254504701/job/151535960863)
and [retained archive verifier](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/49265327080/job/151573626492)
bind evidence to their own checkouts and image identities.

### Documentation differential and publication handoff

The final documentation delta from `2792af9` changes tracked Markdown.
It changes the source tree and any commit-stamped build identity.
The packaging workflow copies the bilingual distribution README into the
portable ZIP and Linux archive and ships a standalone copy. The tagged
publisher consumes the bilingual release notes. The new archive bytes and
release body therefore require their own identities. The earlier hashes above
continue to identify the tested artifacts. Application source, dependencies,
schemas, packaging workflows, runtime configuration, and version metadata stay
on the reviewed baseline. The OCI builder copies the API directory, including
its README. This can change build inputs and cache keys even though the final
image copies compiled
binaries and selected runtime files. Commit-stamped provenance and image/report
identities remain bound to each run.

The ARC-02 technical assessment and Desktop and OCI results apply to the
unchanged product behavior within their recorded scopes. Verify the complete
documentation diff, relative links and offline bilingual publication-body
contract. After integration, record the new develop head, main base, tested
promotion checkout and tree, and verify all required checks on that revision in
[#112](https://github.com/GabrielAlmd/maker-track-studio/pull/112).
The required promotion jobs still run on the new revision. Repeat manual
functional qualification only when a specific change affects the observation
or invalidates the evidence.

Protected preview must establish its actual prerelease identity and leave the
latest stable release intact. Official updater discovery and manual handoff
require an eligible older official updater-enabled version and a later
authorized package. Stable publication requires its own tagged run, including
the verified bilingual draft, exact Desktop artifacts and checksums, signing
status, native OCI evidence, SBOM/provenance and published digest. Follow the
[release procedure](development/branching-and-releases.md).

## Regression coverage

| Workflow | Evidence |
| --- | --- |
| Catalogue to finance | The [authenticated Chromium suite](../apps/web/integration/lan-proxy.mjs) selects a saved model and customer on a budget, verifies the estimated time and material, issues a proposal and confirms acceptance. It plans the order across two physical printers, records actual production, allocates accepted output, reserves and ships each unit, and reopens the order to verify the frozen dispatch cost and accepted price. |
| Quick Sale and recovery | The same suite verifies weighted pricing, a manual selling price, retry after a lost production response, and review after a stale demand revision. It also verifies standalone Production draft recovery after reload without creating a job. |
| Purchase reuse and accessibility | The same suite selects a filament with Enter at 390px, checks focus, reuses purchase details and quantity with explicit actions, and persists the operator's revised price. It exercises loading, retry and empty fulfilment states in the accepted-order workflow. |
| EN and PT-PT presentation | The [visual catalogue](screenshots/README.md) covers wide, compact and narrow layouts in light and dark themes. The purchase history capture checks Portuguese fractional quantity and currency formatting and focus on the copied price. Review both images before updating the baseline. |
| SQLite upgrade and recovery | The [ARC-11 fixtures](architecture/REGRESSION_GATES_V1_1.md) verify the v1.0.1 upgrade, restart and ZIP restore using the shared runtime, synthetic SQLite data and a separate restore destination. The LAN suite also exercises backup/restore at the authenticated proxy. Each Desktop package has its existing Business and backup/restore smoke test. |

The browser order uses 100 g of PETG purchased for €2.00. Its quote has two
units, each with 21.5 g, a 1.10 prospective waste factor, 25 minutes at €0.28/h
and €2.50 post-processing. The resulting estimate rounds to €6.18. The
operator accepts €12.00 per unit. Each completed run uses 21.5 g at €20/kg
and records zero labor. Thirty minutes on one printer costs €0.57 in total
and sixty minutes on the other costs €0.71. The ledger retains 57 g and the
two dispatches freeze €1.28 of actual production cost against €24.00 of
accepted revenue. The [ARC-11 costing cases](architecture/REGRESSION_GATES_V1_1.md)
exercise different profile rates, rejects, waste, allocations and rounding.

### Quick Sale stock cost qualification

[Issue #116](https://github.com/GabrielAlmd/maker-track-studio/issues/116)
records the Phase 2 stock sale and finance observations (BUS-C and FIN-02)
for candidate `4bb120b7167c5e7084f019ea024a7dec8fcb5bfc` in PR #112.
With the optional estimate disabled, a two-unit stock sale recorded €10.00
in agreed revenue and €0.65 in frozen actual production cost. A separate sale
from verified stock recorded €5.00 payable with actual cost and margin
unavailable. The [Quick Sale guide](BUSINESS_QUICK_SALE.md#actual-cost-for-dispatch-from-stock)
documents both outcomes. The
[runtime regression cases](architecture/REGRESSION_GATES_V1_1.md)
exercise attribution and frozen dispatch costs using their own fixtures.
The documentation correction merged in
[PR #120](https://github.com/GabrielAlmd/maker-track-studio/pull/120).
The promotion run recorded above includes the combined regression workflows.

## Candidate evidence and Phase 4 handoff

Historical Phase 3 and early Phase 4 records predating REL-04. The checkouts
and outcomes below remain tied to their original runs.

- [PR #113](https://github.com/GabrielAlmd/maker-track-studio/pull/113)
  integrated the reconciliation. PR #112 at develop head
  `65b9fd56c0d1e81614d2aa5c8b7d5c388767d5b2` was mergeable with main
  `51a805d8c3970feab4c2c354cbb7a02fb0af0a0e` as its merge base.
- [PR #130](https://github.com/GabrielAlmd/maker-track-studio/pull/130)
  was integrated at that develop head, superseding the earlier `b2e3f21`
  handoff.
  At `65b9fd5`, the [source check](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/48598954211)
  passed. The [first release CI attempt](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/48598958960/attempts/1)
  failed the gate after the ARM64 baseline pull failed. The
  [second attempt](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/48598958960/attempts/2)
  passed the two-platform native verifier and release gate on checkout
  `585d0290939660c3220073563426f32d69407b52`, tree
  `18e93117e2ce51d8f052c24d512f85ff360f0726`. Retain both attempts as
  historical evidence. The Phase 4 handoff recorded backup schema 27 and ZIP
  format 1. See [SQLite recovery](SQLITE_RECOVERY.md).
- [Issue #124](https://github.com/GabrielAlmd/maker-track-studio/issues/124)
  records administrative verification of protected branches and tags, the
  official publisher, immutable releases, merge-commit promotion and reviewed
  return synchronization. Use the approved procedure for both directions.

| Phase 3 finding | Phase 4 disposition |
| --- | --- |
| ARC3-01 · Restorable recovery backups | Fix integrated via [#126](https://github.com/GabrielAlmd/maker-track-studio/pull/126). Corrected portable tests verified fail-closed replacement and a restorable recovery ZIP. |
| ARC3-02 and ARC3-03 · Required source and release checks, tag authority and immutability | Remediation recorded in [#124](https://github.com/GabrielAlmd/maker-track-studio/issues/124). The reviewed source and release gates passed. Effective tag controls require read-back before tagging. |
| ARC3-04 · Model history | Fix integrated via [#127](https://github.com/GabrielAlmd/maker-track-studio/pull/127). Run-item-aware history and legacy eligibility coverage includes [#129](https://github.com/GabrielAlmd/maker-track-studio/pull/129). |
| ARC3-05 · Printer reporting | Fix integrated via [#128](https://github.com/GabrielAlmd/maker-track-studio/pull/128). Corrected portable reports exercised actual printer attribution. |
| ARC3-06 · Physical acceptance | Maintainer dispositions and scoped prior evidence are recorded above and in [#125](https://github.com/GabrielAlmd/maker-track-studio/issues/125). |
| ARC3-07 · Release body and handoff | [#131](https://github.com/GabrielAlmd/maker-track-studio/issues/131) was implemented in [#132](https://github.com/GabrielAlmd/maker-track-studio/pull/132). Offline publication-body validation passed. Actual tag-run draft verification requires publication authorization. |

### Earlier integrated work

- [Desktop Updater PR #108](https://github.com/GabrielAlmd/maker-track-studio/pull/108)
  merged at `4f4031a`.
- [Dependency Security PR #110](https://github.com/GabrielAlmd/maker-track-studio/pull/110)
  merged at `e787605`. The locked production npm High/Critical gate passed on
  PR head `9c5255f`.
- [Development Build Identity PR #109](https://github.com/GabrielAlmd/maker-track-studio/pull/109)
  merged at `7f1974b`. The locked production npm gate and Linux and Windows
  build/test jobs passed on PR head `255dde9`.

## Native Self-Hosted upgrade and rollback

[Issue #114](https://github.com/GabrielAlmd/maker-track-studio/issues/114)
tracks mandatory native qualification. The Phase 2 candidate
`4bb120b7167c5e7084f019ea024a7dec8fcb5bfc` had a successful release gate
for PR checkout `ea91754029ebaea3aac708d416064dd0c0189f91` while both native jobs reported `upgrade_rollback=NOT_EXECUTED`.
[Phase 2 run](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46766050959)

The [published v1.0.1 release](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.0.1)
records the immutable image reference
`ghcr.io/gabrielalmd/maker-track-studio:v1.0.1@sha256:6a9ed4b1e2915dd447059eb553cf1459c366eee96fa7f3f7874d924270335483`.
The archived OCI index hashes to that digest. The native runners pulled the
pinned platform images using the repository's read token.

[PR #117](https://github.com/GabrielAlmd/maker-track-studio/pull/117)
integrated the mandatory gate into `develop` at
`6e60d60005649a72b4c7bc1cdac38e74a168d233`. The
[implementation qualification run](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928337406)
tested checkout `fc43a373e4a615cc7f6a5153cf4e10599bda2fdc`, attempt 1.

| Platform | Published v1.0.1 platform manifest | Tested candidate platform manifest | Native result |
| --- | --- | --- | --- |
| Linux AMD64 | `sha256:b45a224beb1c2d122e8f65d7f02e712732e3ffcaae330d08a000326583982e76` | `sha256:1c796df250cb3c2d0ce080083e0b0506367e300cb2f3b3784a2b67aaa4d85b7c` | `upgrade_rollback=PASSED` · [job](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928337406/job/143630211210) · [report](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928337406/artifacts/15631792173) |
| Linux ARM64 | `sha256:580e5af07cb82d707bf06d9b01f47b5d18a449e363bf6c145a45642bd10b8540` | `sha256:470006dbd808c18332f39512e4993a5de5680c99b29befeb57f533e2da3241b5` | `upgrade_rollback=PASSED` · [job](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928337406/job/143630211116) · [report](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928337406/artifacts/15633970657) |

Both reports record authenticated Compose smoke, upgrade, candidate restart,
relocated backup restore and cold rollback. The cold snapshot covers the
workspace, diagnostics, backups and TLS storage. The checks verify historical
records, SQLite integrity and TLS trust across the rollback. The reports retain
the image IDs and archive digests. The
[two-platform verifier](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928337406/job/143632260179)
passed. The [smoke-only run](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46928745661)
recorded `compose_smoke=PASSED` and `upgrade_rollback=NOT_EXECUTED` on both
platforms, as expected for optional qualification without a baseline.

The [first promotion attempt](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/attempts/1)
for [PR #112](https://github.com/GabrielAlmd/maker-track-studio/pull/112)
tested checkout `bea51d8782f5e00d03b9665e9b5d5efd88d140d2`.
[AMD64](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/artifacts/15640233737)
recorded `upgrade_rollback=PASSED` for platform manifest
`sha256:88f3916266a7274917c8abab844c4a6a43d9436d58a03def46d0b83944b7eae1`.
[ARM64](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/job/143680304698)
received HTTP 401 during GHCR login and produced no qualification report.
The [release gate](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/job/143683165555)
failed because the Self-Hosted workflow did not qualify both architectures.

The [second attempt](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/attempts/2)
used the same checkout and pulled the same baseline successfully on both
platforms. The downloaded reports passed the evidence validator.

| Platform | Tested candidate platform manifest | Native result |
| --- | --- | --- |
| Linux AMD64 | `sha256:95bfb21c63fe6566be7f93861b3bbaa553c39dde917456fe2cc64d2039c14944` | `upgrade_rollback=PASSED` · [report](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/artifacts/15642902632) |
| Linux ARM64 | `sha256:08ae79a750a8ea97e1a4aceb5ae2ee862a3a3492bb30ad0829425e152691cd15` | `upgrade_rollback=PASSED` · [report](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/artifacts/15643371157) |

GitHub Actions skipped the
[two-platform verifier](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/job/143700382850)
because the caller already owned preflight and the reusable workflow skipped
its manual preflight job. The
[release gate](https://github.com/GabrielAlmd/maker-track-studio/actions/runs/46941945015/job/143701618214)
rejected the missing verifier output. The verifier and stable image publisher
now use explicit prerequisite results so that an intentionally skipped
ancestor cannot suppress a required job. The later promotion run recorded
above verified both reports and passed the release gate after the scheduling
fix reached `develop`.

Promotion and any authorized stable tag each require positive native evidence
for their own checkout and candidate images. If a pinned baseline becomes
unavailable, the maintainer must check Actions pull permissions and restore
any missing published manifests and blobs at their original digests. See the
final decisions above for the scope of physical and hosted evidence.
