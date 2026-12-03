# Branching and releases

`develop` is the integration branch; `main` contains validated releases. Fork the
repository, branch from current `develop` as `feature/name` or `fix/name`, and
open a pull request to `develop`. Resolve review conversations and pass CI.
Maintainers use **Squash and merge** for contributions. Both permanent branches
require pull requests. Delete temporary branches after integration when appropriate.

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
   update it against `main`, and verify all required checks. The release gate
   requires preflight, browser and visual tests, Windows installer and archive
   smoke tests, Linux archive smoke tests, and native self-hosted AMD64 and ARM64
   image scans, smoke tests, upgrades and cold-volume rollbacks against the
   previous published stable image. Record the evidence for the tested PR
   checkout. Complete manual qualification in PUBLIC_RELEASE.
3. After approval for publication, a maintainer selects **Squash and merge**.
   Use a title that identifies the release and a description that summarizes its
   changes, compatibility impact and validation. Fetch `main`, verify the
   resulting squash commit and its checks, and create an annotated
   `vMAJOR.MINOR.PATCH` tag on that commit;
   push the tag only after authorization.
4. Monitor Desktop CI and Release. It builds artifacts from the tagged commit,
   scans and qualifies the self-hosted image archives, verifies evidence from
   both native architectures for the tagged checkout, then publishes those
   archives and the GitHub release. Verify checksums, Windows installer and archive, Linux archive,
   image manifest and immutable digest, and qualification evidence. See
   [self-hosted qualification](../SELF_HOSTED.md) for physical LAN checks,
   baseline resolution and the native upgrade and rollback evidence contract.

```mermaid
flowchart LR
  D[develop] --> P[PR to main]
  P --> V[Release validation and approval]
  V -->|squash| M[main]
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
rollback. Restrict tag creation and deletion to trusted maintainers: tag-based
workflows execute the workflow definition in the tagged commit, so ancestry
checks alone cannot prevent a malicious tagger from altering that workflow.

## Desktop previews

A maintainer may authorize a protected annotated `vMAJOR.MINOR.PATCH-rc.N`, `-beta.N` or `-alpha.N` tag on a validated commit already on `develop`. Stable tags require `main` ancestry. The tag core must match the configured Wails version. The gate resolves the tag to its commit, verifies the checkout and actual ancestry, and requires a protected ref in the official repository before signing. All applicable tagged quality, native desktop, browser and Self-Hosted validation must pass.

The workflow verifies exact uploaded asset sizes and digests while the release is a draft. It publishes previews with the prerelease flag and latest disabled. Only stable tags publish container images and release image evidence. A failed draft upload requires maintainer inspection before retry. Protect tag creation, update and deletion for `v*`, restrict bypass to release maintainers and enable immutable releases before authorizing publication. Review these settings directly since an in-tag workflow cannot protect itself against a malicious tag creator.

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
  require PRs, zero approvals, resolve conversations, linear history, squash
  only; retain existing required preflight and LAN checks.
- **main**: active, target default branch, restrict deletion and force pushes,
  require PRs, zero approvals, resolve conversations, disable linear history,
  allow squash only, require branch up to date. Require existing preflight,
  dependency, LAN and visual contexts plus `Release validation gate` and
  `Only develop can merge to main`. Verify exact displayed context names from
  actual runs.
- Restrict release tag creation, update and deletion to trusted maintainers.
  Enable squash merging at repository level for both protected branches.

A skipped job can report success as a required check; the release gate itself
runs unconditionally on main PRs and rejects any non-success dependency. A
workflow missing on the base branch cannot provide the trusted source check;
complete the rollout above before relying on it. GitHub settings are not changed
by this document.
