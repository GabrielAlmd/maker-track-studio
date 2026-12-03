# v1.1.0 qualification record

[Epic #71](https://github.com/GabrielAlmd/maker-track-studio/issues/71) defines
the release scope. [Issue #83](https://github.com/GabrielAlmd/maker-track-studio/issues/83)
adds continuous workflow evidence to the existing Browser Quality checks.
The issue PR records the exact tested revision, results and consistency review.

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
Include the documentation correction in the next integrated candidate and
record that candidate's release qualification below.

## Candidate evidence pending

The latest published release is v1.0.1. The three changes below are integrated
into `develop` at baseline `7f1974b`. Record the final candidate after the
documentation lands.

- [Desktop Updater PR #108](https://github.com/GabrielAlmd/maker-track-studio/pull/108)
  merged at `4f4031a`.
- [Dependency Security PR #110](https://github.com/GabrielAlmd/maker-track-studio/pull/110)
  merged at `e787605`. The locked production npm High/Critical gate passed on
  PR head `9c5255f`.
- [Development Build Identity PR #109](https://github.com/GabrielAlmd/maker-track-studio/pull/109)
  merged at `7f1974b`. The locked production npm gate and Linux and Windows
  build/test jobs passed on PR head `255dde9`.

Record the final `develop` candidate SHA, target `main` SHA, PR and CI run
before evaluating release readiness. PR results apply to the revisions those
jobs tested. Run the required security, package, runtime and recovery checks on
the exact integrated candidate.

| Gate | Evidence required before approval |
| --- | --- |
| Child acceptance | Reconcile the native children of Epic #71 with their integrated PRs and verified acceptance items. Record any remaining item, including #82's CI gate evidence and #83's artifact qualification. A closed issue or a project status alone is insufficient. |
| Consistency | Apply the [ARC-02 review](../.agents/prompts/review-consistency.md) to the complete candidate against `main`. Record an independent review, disposition of findings, and the deterministic checks on the final revision. |
| Desktop and Self-Hosted artifacts | Record the Windows installer and archive, Linux archive, and native AMD64 and ARM64 container smoke results, artifact identities and scans from the release run. Follow the [distribution procedure](development/branching-and-releases.md). |
| Data and physical LAN | Exercise upgrade and rollback from the published v1.0.1 packages and pinned image digest with disposable data and a verified pre-upgrade backup. Check a second trusted LAN device against the candidate image. Follow the [Self-Hosted qualification](SELF_HOSTED.md) and [public release procedure](PUBLIC_RELEASE.md). |
| Release owner | Review the completed evidence and resolve any blocking risks before approving promotion. |


## Desktop updater release gate

Record the integrated #70 SHA and package digests. Verify the three desktop distributions with the [upgrade procedure](PUBLIC_RELEASE.md#updater-qualification). Confirm the effective main source/release-gate requirements, immutable publication settings, and protected maintainer-only release tags. Record the first authorized preview's draft verification, prerelease flag and latest-stable identity. Complete clean Windows, physical LAN and native image qualification on the actual candidate, then publish the final bilingual release notes after release-owner approval.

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
ancestor cannot suppress a required job. A fresh promotion run must verify both
reports and pass the release gate after the scheduling fix reaches `develop`.

Promotion and any authorized stable tag each require positive native evidence
for their own checkout and candidate images. If a pinned baseline becomes
unavailable, the maintainer must check Actions pull permissions and restore
any missing published manifests and blobs at their original digests. Physical
LAN and final packaged Desktop qualification require separate evidence.
