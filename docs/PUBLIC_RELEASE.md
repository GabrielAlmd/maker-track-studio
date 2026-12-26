# Release qualification

Maker Track Studio is open source under the MIT License. Get published Windows
and Linux Desktop packages and the LAN-only Self-Hosted image reference from the
[official stable release](https://github.com/GabrielAlmd/maker-track-studio/releases/latest).
For v1.2.0 see the [release notes](RELEASE_NOTES_1.2.0.md) and
[qualification record](RELEASE_READINESS_1.2.0.md). The previous stable
[v1.1.0 record](RELEASE_READINESS_1.1.0.md) remains the upgrade baseline evidence.

For each candidate, maintainers must record evidence for these gates:

- Windows and Linux Desktop packaging and smoke tests on clean systems.
- Native Linux AMD64 and ARM64 Self-Hosted image, browser and runtime checks.
- SQLite persistence, backup/restore, upgrade and rollback checks using
  disposable data from the previous published stable release.
- LAN access controls, TLS trust, anonymous denial and denial of direct API or
  WAN access on supported target devices.
- Dependency and image security scans, license review, release checksums and
  Software Bill of Materials (SBOM) evidence.
- Physical-device acceptance for Desktop and Self-Hosted installation,
  recovery, and access from a second trusted LAN device. Record the observed
  scope and any explicit maintainer dispositions, including residual risks.
  Keep unobserved scenarios identified as such.

Any confirmed critical or high-risk security finding blocks publication until
it is fixed and the affected checks pass again. See [dependency security](DEPENDENCY_SECURITY.md),
[LAN security](LAN_SECURITY.md), and [Self-Hosted validation](SELF_HOSTED.md)
for the relevant procedures and current limitations.

## Integration and promotion

Before promoting from `develop`, verify the combined Inventory and Business
Operations checks on the exact candidate commit. Record the candidate, CI
run, artifact identities, platforms and results before release-owner approval.
When the tree changes, assess which prior observations still apply and which
checks must run on the new revision. Record the original identities of reused
evidence.

- Record the [consistency review](../.agents/prompts/review-consistency.md)
  for the combined candidate against `main`. Check issue PR review records,
  obtain independent review where required and resolve blocking findings before
  promotion.
- Run Go and frontend checks, the visual catalogue, and authenticated HTTPS
  Chromium testing against a disposable SQLite workspace.
- Verify a made-to-order Quick Sale, immediate dispatch from verified stock,
  concurrent claims against one lot, and rollback after an interrupted
  dispatch. Verify proposal confirmation, production, allocation, fulfilment,
  invoices, receipts and refunds through the combined regression suite.
- On a disposable copy of a workspace from the previous published stable release and its
  backup, record order and line IDs, allocations, prices, status labels and frozen profitability before
  upgrading. Compare after two candidate startups and after backup restore.
  Exercise Business disabled and re-enabled with Inventory still available.
  Verify rollback using the previous binary and the pre-upgrade backup.
- Run the Windows installer and archive and Linux archive smoke tests against
  the candidate packages. Complete native AMD64 and ARM64 Self-Hosted checks,
  including upgrade and rollback with a distinct baseline, and record
  the second-device LAN observation or explicit maintainer disposition.

The `develop` issue PR checks support review. Release promotion requires the
full integration and distribution evidence above. Record the qualified PR tree and both reviewed tips, then
verify the parents and tree of the landed release merge commit. Follow the
[branching and release procedure](development/branching-and-releases.md).

Review the exact version's English and Portuguese (Portugal) release notes
before approving promotion. Authorize protected previews and stable publication
separately from promotion. The
[stable release body procedure](development/branching-and-releases.md#stable-release-body)
binds the notes to the protected release tag and the native OCI evidence and
checks the actual GitHub draft before publication.

## Source distribution

The source archive contains the application, tests, build and deployment
configuration, documentation, license notices, and synthetic screenshot
fixtures. Do not add local databases, backups, credentials, private keys,
customer records, personal machine paths, or generated release binaries.
Preserve the MIT license and the SIL OFL notices for the bundled Inter, Sora,
and JetBrains Mono fonts.

Release checks must be run against the exact source tree used to build the
artifacts. Record scan results and build identities with the release evidence;
scans from an earlier checkout are not evidence for a later release.

## Support boundaries

Desktop keeps its API bound to loopback and stores data locally. Self-Hosted is
for trusted LANs behind its authenticated HTTPS reverse proxy. Public Internet
hosting, router port forwarding, automatic cloud synchronization and multiple
servers sharing one SQLite database are unsupported. See [LAN security](LAN_SECURITY.md)
and [SQLite recovery](SQLITE_RECOVERY.md) before deploying or upgrading.

## Updater qualification

Use the [desktop update contract](architecture/DESKTOP_UPDATES.md) and
[distribution guide](../apps/desktop/README-DISTRIBUTION.md). Exercise the
previous published installer and archives against the candidate packages.
For discovery, use an older official updater-enabled version on the eligible
channel and an authorized newer release. A baseline without the updater supports
manual upgrade testing.

Verify language, original IDs, historical terms, clean exit, restart, backup and
recovery in a separate workspace. Record Windows security prompt, cancellation
and locked-directory behavior on a supported system or document the maintainer's
disposition of unobserved cases. Require effective tag governance, the protected
branch checks and final candidate approval. Installation remains manual even
when CI signs Windows assets.
