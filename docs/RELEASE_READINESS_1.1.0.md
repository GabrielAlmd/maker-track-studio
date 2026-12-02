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
recorded the index digest
`sha256:6a9ed4b1e2915dd447059eb553cf1459c366eee96fa7f3f7874d924270335483`.
The archived manifest matches that digest and records these platform manifests.

| Platform | Published v1.0.1 manifest | Qualification status |
| --- | --- | --- |
| Linux AMD64 | `sha256:b45a224beb1c2d122e8f65d7f02e712732e3ffcaae330d08a000326583982e76` | BLOCKED pending a verified pull and a positive run |
| Linux ARM64 | `sha256:580e5af07cb82d707bf06d9b01f47b5d18a449e363bf6c145a45642bd10b8540` | BLOCKED pending a verified pull and a positive run |

The registry returned HTTP 401 for anonymous pull access and `manifest unknown`
for the pinned digest with authenticated access during issue verification.
Confirm that the official GHCR package still retains the exact index, platform
manifests and blobs, and that the repository's Actions token can pull them.
If artifacts are missing, the maintainer must recover the original published
artifacts before running full qualification. Record the workflow URLs, tested
checkout, candidate image identities and positive artifacts for both platforms.
The physical LAN and packaged Desktop checks remain separate evidence.
