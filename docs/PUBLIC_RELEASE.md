# Release qualification

Maker Track Studio is open source under the MIT License. The published v1.0.1 patch covers Windows/Linux Desktop and the optional LAN-only Self-Hosted distribution. The historical [v1.0.1 readiness record](RELEASE_READINESS_1.0.1.md) and [release notes](RELEASE_NOTES_1.0.1.md) describe that patch.

For each candidate, maintainers must record evidence for these gates:

- Windows and Linux Desktop packaging and smoke tests on clean systems.
- Native Linux AMD64 and ARM64 Self-Hosted image, browser and runtime checks.
- SQLite persistence, backup/restore, upgrade and rollback checks using
  disposable data from the previous published stable release (v1.0.1 for this candidate).
- LAN access controls, TLS trust, anonymous denial and denial of direct API or
  WAN access on supported target devices.
- Dependency and image security scans, license review, release checksums and
  Software Bill of Materials (SBOM) evidence.
- Physical-device acceptance for Desktop and Self-Hosted installation,
  recovery, and access from a second trusted LAN device.

Any confirmed critical or high-risk security finding blocks publication until
it is fixed and the affected checks pass again. See [dependency security](DEPENDENCY_SECURITY.md),
[LAN security](LAN_SECURITY.md), and [Self-Hosted validation](SELF_HOSTED.md)
for the relevant procedures and current limitations.

## v1.1.0 integration gate

Promote the candidate from `develop` only after Inventory and Business
Operations pass together on the exact candidate commit. Record the CI run,
artifact identity, supported platform and result in the release evidence.
Use the [v1.1.0 qualification record](RELEASE_READINESS_1.1.0.md) to record
the exact candidate and outstanding evidence before release owner approval.

- [ ] Record the [consistency review](../.agents/prompts/review-consistency.md)
  for the combined candidate against `main`. Check issue PR review records,
  obtain independent review where required and resolve blocking findings before
  promotion.
- Run Go and frontend checks, the visual catalogue, and authenticated HTTPS
  Chromium testing against a disposable SQLite workspace.
- Verify a made-to-order Quick Sale, immediate dispatch from verified stock,
  concurrent claims against one lot, and rollback after an interrupted
  dispatch. Verify proposal confirmation, production, allocation, fulfilment,
  invoices, receipts and refunds through the combined regression suite.
- On a disposable copy of a published v1.0.1 workspace and its backup, record order and line
  IDs, allocations, prices, status labels and frozen profitability before
  upgrading. Compare after two candidate startups and after backup restore.
  Exercise Business disabled and re-enabled with Inventory still available.
  Verify rollback using the previous binary and the pre-upgrade backup.
- Run the Windows installer and archive and Linux archive smoke tests against
  the candidate packages. Complete native AMD64 and ARM64 Self-Hosted checks,
  including upgrade and rollback with a distinct baseline, and verify a
  second trusted LAN device through the authenticated proxy.

The `develop` issue PR checks support review. Release promotion requires the
full integration and distribution evidence above. Record the qualified PR tree and both reviewed tips, then verify the parents
and tree of the landed release merge commit. Follow the
[branching and release procedure](development/branching-and-releases.md).

Review the exact version's English and Portuguese (Portugal) release notes
before approving promotion. The [stable release body procedure](development/branching-and-releases.md#stable-release-body)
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

Use the [desktop update contract](architecture/DESKTOP_UPDATES.md) and [distribution guide](../apps/desktop/README-DISTRIBUTION.md). Exercise the published v1.0.1 installer and archive against the candidate packages. Verify language, original IDs, historical terms, clean exit, restart, backup and recovery in a separate workspace. Record Windows security prompt, cancellation and locked-directory behavior on a supported system. Require effective tag governance, the documented protected branch checks and final candidate approval. The manual installation policy applies even if CI optionally signs Windows assets.
