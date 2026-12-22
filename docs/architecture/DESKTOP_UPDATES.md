# Desktop software update contract

The native Wails application owns discovery, preferences, downloads and the explicit manual upgrade handoff. A browser cannot call any of these operations through Gin. Both distributions still share the normal SQLite runtime, ZIP format and recovery tools. The updater adds no business tables, backup fields, accounts, credentials or background service.

## Distribution and trust

| Running distribution | Candidate package | Supported installation |
| --- | --- | --- |
| Windows AMD64 installed by updater-enabled NSIS | Versioned NSIS installer | Manual NSIS upgrade to the same directory |
| Windows AMD64 portable with package notices | Versioned Windows ZIP | Manual extraction into a fresh directory |
| Linux AMD64 portable with package notices | Versioned Linux tar.gz | Manual extraction into a fresh directory |
| Development version, unidentified layout or other architecture | None | Consult the distribution guide |
| LAN Self-Hosted | None | Existing container deployment procedure |

The installer writes its NSIS marker beside the executable. Portable layouts require the executable and all three accompanying documents. A user who moves an executable alone must obtain the complete package. All v1.0.x installations require one manual upgrade to gain the updater.

### Threat model

Treat remote metadata, release notes, redirects, CDN contents, archives and stale temporary files as untrusted. A compromised GitHub publishing account can replace an artifact and its checksum together. TLS and SHA-256 establish the source and integrity of the download. They do not authenticate an independent publisher. Optional Authenticode signing in CI does not bind this application to a specific publisher. A detached signature uploaded alongside the release has no authority in this build. The updater contains no installer execution, extraction, privilege elevation or binary replacement operation.

Unattended installation requires a future reviewed change with independently provisioned trust (an embedded Ed25519 public key), protected signing, a signed version/platform/size/digest manifest, an authenticated rotation and revocation path, and qualified installation and rollback on each supported platform. A key distributed only with the package cannot grant this trust. The trusted computing base includes the operating system, current user profile, installed application, TLS roots and the authorized release workflow. An attacker already controlling this user's processes or machine is outside this boundary.

### Discovery and storage

* Only the public official repository's Releases list is queried. Checks fetch at most five pages of 30 releases with a 25-second overall deadline and per-page conditional ETags in memory. An incomplete traversal fails. Successful check times, the selected release and rate-limit deadlines survive restart. Cached results require a fresh successful check before download.
* Stable includes finals. RC also includes release candidates. Beta includes those plus betas. Alpha includes every supported channel. Numeric version precedence ignores build metadata. Only strictly newer versions with a complete published set of all three packages and SHA256SUMS qualify.
* The initial asset URL must match the official repository, tag and filename exactly. HTTPS asset redirects may reach only the release-assets.githubusercontent.com CDN. Metadata redirects fail. The client sends no PAT. Release notes render as plain text.
* The downloader checks free space, bounds size to 256 MiB, enforces exact length, compares SHA256SUMS and any REST SHA-256 digests, and publishes completed files by rename. Portable packages must match the expected four-file layout. Links, extra entries and excess expanded data are rejected. Windows files receive the Internet zone marker. The updater never opens downloaded executables.
* Per-user private storage has an exclusive process lock. Abandoned partials are discarded on the next launch. A new successful download removes older staged packages. Recovery directories are retained until their owner removes them. Preferences and the pending manual upgrade record live outside SQLite.

A standard-library client preserves these boundaries without a generic self-replacement dependency. The existing pinned x/sys supplies Windows filesystem calls. Library evaluation included [go-selfupdate](https://github.com/creativeprojects/go-selfupdate), the [Releases API](https://docs.github.com/en/rest/releases/releases), [asset metadata](https://docs.github.com/en/rest/releases/assets) and [SemVer](https://semver.org/).

## Backup and restart

Only **Back up and close for manual installation** initiates the handoff. The normal Wails unsaved-draft veto runs first. The updater rechecks the staged bytes. The runtime rejects new operations and drains its existing workspace gate. It writes a new normal VACUUM INTO recovery ZIP in a dedicated directory and tests restoration on a disposable snapshot using the module and core restore code. The original workspace remains frozen through shutdown. Backup or journal failures keep the application open and release the gate. The existing restore size limit also applies to upgrade backups.

The journal retains the expected version, existing workspace identity, backup location and clean-shutdown acknowledgment. A healthy startup of the expected version against that migrated workspace confirms the handoff. An interruption, different workspace or wrong version requires acknowledgment. A migration failure leaves startup in its existing recovery UI. No automatic retry runs an installer, rolls back a database, or launches a previous executable. Preserve the entire old distribution (or its installer), recovery ZIP, and any post-upgrade workspace until acceptance. Restore older data into a separate compatible workspace. The standard ZIP includes managed settings, inventory, production, commercial records and attachment blobs. Machine-local settings such as locale and update preferences stay in the profile.

## Windows NSIS manual installer copy

After a verified download, **Save installer copy…** opens the native folder
picker at the Windows Downloads known folder, including redirected Downloads
locations when supported by the filesystem and OS. The user can choose another
folder or cancel. The original verified staged file and its recovery state
remain private. The copy is size- and SHA-256-checked, retains the Internet zone
marker, uses a private temporary file with a non-executable name and is published
from the checked file handle without replacing an existing file. If the destination cannot preserve these properties (including
file-handle rename, private ACL and NTFS zone-stream support), use another suitable location or the original
staging path. Export does not arm a backup, close the app or run an installer.
Only the private file is eligible for future automated handoff; user-managed
copies can change after export. The existing backup and manual close action
remains mandatory for a managed upgrade.

## Stable-only authenticated installation — implementation and release gates

The selected publisher trust mechanism for future automated Windows NSIS
installation is an Ed25519-signed release manifest; previews remain manual.
This section is the design and acceptance contract, not an enabled installation
feature. Enabling automation requires all the gates below; neither a GitHub
checksum nor the mere presence of a signature permits execution.

1. **Trust bootstrap:** maintainers generate and retain an Ed25519 production
   key under their control, then independently provision its public key into
   the trusted updater build. No key from a release or network response can
   establish trust. Define key IDs (SHA-256 of raw public keys), key rotation
   through trusted updater versions, revocation and an expiry/freshness policy
   before enabling launch. Record the recovery procedure for compromised keys.
2. **Signing and publishing:** sign exact manifest bytes in an isolated GitHub
   Actions job for protected, immutable final tags from main, after packaging
   and qualification, using an environment-protected secret and restricted
   deployment refs/permissions. Use audited first-party signing code, not an
   untrusted pull request or arbitrary release artifact as executable code.
   Sign a versioned, bounded manifest binding the official repository, exact
   tag and version, Windows AMD64 NSIS filename, byte length, SHA-256, issue
   time, expiry and key ID. Define strict serialization/schema, reject unknown
   or duplicate fields, and verify exact signature and payload before
   publication. The release must not become available for automatic install
   without a valid matching signature. No production key or workflow secret is
   created by this change.
3. **Client admission:** only a strictly newer final release selected by an
   explicitly opted-in Stable-channel NSIS installation can enter automatic
   handoff. Require successful fresh release discovery, a trusted pinned key,
   valid signature and expiry, matching release metadata, canonical asset
   identity/length/digest, and revalidation of the private staged executable
   immediately before execution. Persist sufficient anti-rollback state and
   fail closed on invalid, missing, expired or revoked trust, including stale
   signed metadata; an unsigned RC or portable archive is never launched.
   Keep the existing manual path for users who choose it.
4. **Lifecycle and execution:** retain explicit consent and the dirty-draft
   veto, drain workspace operations, create and test a restorable backup,
   persist the target and clean-shutdown acknowledgment, and use a qualified
   separate trusted launcher that waits for the exact application process to
   exit and acquires the session lock before revalidating and executing the
   private installer. Never execute the exported copy or concatenate a shell
   command. Preserve the actual NSIS installation directory; honor normal UAC
   and SmartScreen (no bypass, no arbitrary elevation, no silent default-path
   install). Ed25519 authenticates the update to this app, not the Windows
   Authenticode publisher identity. Handle cancel, launch failure and installer
   exit explicitly without automatic retries. Confirm the installed version and
   workspace health on restart; preserve the backup and previous distribution.
5. **Acceptance before enablement:** negative signature/schema/size/hash,
   wrong platform/version/channel/repository, expired/revoked key, rollback,
   missing secret, altered artifact, race and reparse-point tests; real Windows
   AMD64 NSIS upgrade to a non-default directory with normal and elevated
   users, UAC refusal, unsaved work, backup failure, interruption, successful
   process exit, installation and restart/recovery. Verify RC-to-RC remains
   manual, Stable without trusted signing remains manual, and portable and
   Self-Hosted are unchanged. Qualify against exact published artifacts on a
   disposable Windows workspace before Stable promotion.

References: [Go Ed25519](https://pkg.go.dev/crypto/ed25519),
[GitHub deployment environments](https://docs.github.com/en/actions/deployment/targeting-different-environments/managing-environments-for-deployment),
[Windows known folders](https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid),
[Windows trust verification](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-winverifytrust),
[TUF security model](https://theupdateframework.io/docs/security/),
[NSIS command-line usage](https://nsis.sourceforge.io/Docs/Chapter3.html).
