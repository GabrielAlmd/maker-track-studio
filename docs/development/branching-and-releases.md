# Branching and releases

Internal contributors branch from current `develop` in the official repository.
External contributors branch from upstream `develop` in their forks. Submit
feature, fix and documentation PRs to the official `develop`. After review,
required CI and conversation resolution, choose **Squash and merge**. Delete
short-lived branches after integration when appropriate. Both permanent branches
require pull requests and CI.

```mermaid
flowchart LR
  D[develop] --> F[feature or fix branch]
  F --> P[Pull request and CI]
  P -->|squash| D
```

## Release

1. Agree on a version and finish release preparation on `develop`, including
   version metadata, changelog and qualification in [PUBLIC_RELEASE](../PUBLIC_RELEASE.md).
2. Open a PR from this repository's `develop` to `main`. Resolve conversations,
   verify that `git merge-base --is-ancestor origin/main origin/develop` succeeds
   on fetched refs, and verify all required checks. If develop is behind main,
   use the synchronization procedure below and qualify the updated candidate. The release gate
   requires preflight, browser and visual tests, Windows installer and archive
   smoke tests, Linux archive smoke tests, and native self-hosted AMD64 and ARM64
   image scans, smoke tests, upgrades and cold-volume rollbacks against the
   previous published stable image. Record the evidence for the tested PR
   checkout. Complete manual qualification in PUBLIC_RELEASE.
3. Record the reviewed main base, develop head, PR test-merge SHA and tree.
   After release qualification and maintainer approval, choose **Create a merge
   commit**. Fetch the resulting main commit. Verify that its first parent is
   the reviewed base, its second parent is the qualified develop head, and its
   tree matches the tested tree. If either tip changes before promotion,
   verify the new revision and its checks. Record the landed SHA. Create and
   push an annotated stable version tag on that SHA only with separate
   publication authorization.
4. Monitor Desktop CI and Release. It builds artifacts from the tagged commit,
   scans and qualifies the self-hosted image archives, verifies evidence from
   both native architectures for the tagged checkout, then publishes those
   archives and the GitHub release. The publisher verifies the stable release
   body and asset identities while the GitHub release is still a draft. Verify
   the published bilingual notes, latest-stable identity, checksums, Windows
   installer and archive, Linux archive, image manifest and immutable digest,
   and qualification evidence. See
   [self-hosted qualification](../SELF_HOSTED.md) for physical LAN checks,
   baseline resolution and the native upgrade and rollback evidence contract.

```mermaid
flowchart LR
  D[develop] --> P[PR to main]
  P --> V[Release validation and approval]
  V -->|merge commit| M[main]
  M -->|reviewed sync PR and merge commit| D
  M --> T[Version tag]
  T --> B[Build and validate]
  B --> I[Publish scanned images]
  I --> R[Publish desktop release]
```

If publication fails, inspect the failed run and existing release and registry
assets before retrying. Rerun failed jobs only when their inputs and retained
artifacts remain valid. Rerun all jobs when native release qualification evidence
is required for a new run attempt. If an image or release is partially published, record
its digest and communicate its status; do not move or reuse a published tag.
Correct the cause through the normal PR process and publish a new version.
Retain prior artifacts and backups for rollback; follow SELF_HOSTED for data
rollback. Restrict release tag creation to repository administrators and block updates and deletion: tag-based
workflows execute the workflow definition in the tagged commit, so ancestry
checks alone cannot prevent a malicious tagger from altering that workflow.

### Stable release body

Maintain both languages in one reviewed Markdown document for each stable
version. For v1.1.0, use [the canonical bilingual notes](../RELEASE_NOTES_1.1.0.md).
Name the file `docs/RELEASE_NOTES_<MAJOR.MINOR.PATCH>.md`, put the exact tag
in its title and use the `English` and `Português (Portugal)` second-level
headings. Both sections require the upgrade, backup and recovery, Desktop
installation trust, and LAN guidance headings and content. Follow the v1.1.0
document's headings when preparing subsequent releases.

The tag validator checks the notes before tagged builds. The publisher reads
them from the tagged checkout, pins repository links to that commit, verifies
the image reference against the published OCI index bytes and revalidates the
exact run and attempt's native AMD64 and ARM64 results against the platform
manifests. It appends that evidence and then the GitHub-generated changelog.
The draft read-back verifies the body, classification and each uploaded asset's
size, state and SHA-256, including `SHA256SUMS`. The workflow records the
verified draft body's SHA-256 in the job summary before publishing that draft
by its verified release ID.

Run `python3 scripts/ci/test_release_body.py` from the repository root for
an offline check using synthetic OCI evidence and a simulated GitHub draft.
On the separately authorized tag run, check the actual draft verification and
confirm the published body and assets match the qualified artifact identities.

## Post-release synchronization

Fetch both branches and record the released main tip and current develop tip.
If develop already contains the released commit, record the ancestry check
and skip the PR. Otherwise open a same-repository `main` to `develop` PR.
When their trees match, an empty file diff is expected. Review the parents
and tree, run develop's required CI and choose **Create a merge commit**.
Keep newer develop changes in the reviewed result.

If strict up-to-date checks or conflicts prevent the direct PR, branch from
the latest develop, merge the released main into that reconciliation branch,
and review any conflict resolution there. Open that branch's PR to develop
and integrate it with **Create a merge commit** after CI. Keep main at the
released revision throughout synchronization. If either tip moves during
review, refresh the comparison and checks before integrating.

Fetch develop again. Run `git merge-base --is-ancestor` for each recorded
tip against `origin/develop` and compare the resulting tree with the reviewed
tree. An ancestry-only sync must preserve the pre-sync develop tree, including
intervening contributions. Investigate discrepancies before the next release.
All synchronization goes through protected PRs without rewriting history or
changing protections.

## Desktop previews

A maintainer may authorize a protected annotated `vMAJOR.MINOR.PATCH-rc.N`, `-beta.N` or `-alpha.N` tag on a validated commit already on `develop`. Stable tags require `main` ancestry. The tag core must match the configured Wails version. The gate resolves the tag to its commit, verifies the checkout and actual ancestry, and requires a protected ref in the official repository before signing. All applicable tagged quality, native desktop, browser and Self-Hosted validation must pass.

The workflow verifies exact uploaded asset sizes and digests while the release is a draft. It publishes previews with the prerelease flag and latest disabled. Only stable tags publish container images and release image evidence. A failed draft upload requires maintainer inspection before retry. For `v*`, reserve creation to repository administrators, block updates and deletion with an empty bypass list, and verify immutable releases before authorizing publication. Review these settings directly since an in-tag workflow cannot protect itself against a malicious tag creator.

## Urgent fixes

The strict source rule means an urgent fix must enter `develop` first and the
whole integration branch must pass release validation. If it contains unreleased
features, delay the hotfix or revert those features through reviewed PRs before
promotion. This is an explicit speed trade-off. A narrowly controlled release
branch or exceptional administrative procedure would require a separate policy
and ruleset change; there is no silent bypass.

## Ruleset activation checklist

Do not require new contexts before their workflows exist on the target branch.
First merge the workflow to `develop`, promote it to `main` under the existing
rules, and run a fresh test PR to `main`. Confirm the source check appears for
same-repository and fork PRs and that the release gate executes. Then an
administrator should configure GitHub Actions as the source for each context:

- **develop**: active, target `develop`, restrict deletion and force pushes,
  require PRs, resolve conversations, retain five required GitHub Actions
  checks and zero required approvals. Permit squash and merge commits, with
  linear history off. The maintainer selects the method for each PR type.
- **main**: active, target default branch, restrict deletion and force pushes,
  require PRs, zero approvals, resolved conversations and an up-to-date head.
  Allow merge commits only, with linear history off. Require the six preflight,
  dependency, LAN and visual contexts plus `Release validation gate` and
  `Only develop can merge to main`, all from GitHub Actions.
- Keep both branch bypass lists empty. Verify the trusted source workflow's
  path-specific Actions event policy, the two release tag rules and repository
  release immutability. Repository settings must allow merge commits and squash.

A skipped job can report success as a required check; the release gate itself
runs unconditionally on main PRs and rejects any non-success dependency. A
workflow missing on the base branch cannot provide the trusted source check;
complete the rollout above before relying on it. GitHub settings are not changed
by this document.
