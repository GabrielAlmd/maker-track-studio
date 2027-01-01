# Dependency checks and release gates

Every tagged release must pass the shared dependency-security workflow before
Desktop packaging or final GHCR image publication. The Desktop workflow runs
shared preflight checks once and calls native self-hosted validation for relevant
PRs and version tags only after preflight succeeds. Browser checks and native
Desktop/container jobs then run in parallel. Both publication paths require
successful browser and native checks as well as preflight.
Manual self-hosted validation runs preflight itself once before the heavy jobs. There is no
input to skip security checks. Fork PRs run with read-only permissions; registry
credentials are confined to the trusted upstream tagged publication job.

| Target | Check | Failure policy |
| --- | --- | --- |
| API Linux AMD64/ARM64 and Windows AMD64 | Native `govulncheck` source scan | Any scanner finding that produces a nonzero status, or scanner failure, blocks release |
| Desktop Linux/Windows AMD64 | Native `govulncheck`, with Linux Wails build tags | Same policy |
| Production npm dependencies | `npm audit --package-lock-only --omit=dev --audit-level=high` | HIGH/CRITICAL or audit failure blocks release |
| Development npm dependencies, including build and test tools | `npm audit --package-lock-only --include=dev --audit-level=high` | Findings are reported as CI warnings and uploaded; they do not block release |
| Final Linux AMD64/ARM64 images | Trivy OS and application-library scan | HIGH/CRITICAL, including unfixed findings, or scanner/DB failure blocks publication |

These checks identify known vulnerabilities using their current databases. They
are not a guarantee of absence of vulnerabilities or a substitute for reviewing
application security. Go source analysis accounts for reachable vulnerable
symbols; image package analysis is deliberately stricter and may report packages
whose vulnerable functionality is not used by this application.

## Image identity and evidence

Each native job exports one OCI archive with provenance and SBOM attestations.
Trivy v0.76.1 is pinned by its multi-platform image digest in
`scripts/ci/scan-image.sh`; the scanner receives a read-only OCI layout and no
Docker socket or registry credentials. It inspects Alpine packages and compiled
application binaries, including the API and TLS helper. Its vulnerability database is
refreshed normally; the pipeline does not skip DB updates or ignore unfixed CVEs.

The archive is loaded through Skopeo for Compose tests. Tagged stable runs
retain the scanned archives for publication. Manual native qualification can
retain the verified archives for seven days when both required upgrade and
retention options are enabled.
Publication additionally requires the shared dependency scans to pass. The publisher copies the same OCI archive with `--all
--preserve-digests` and creates the final multi-platform manifest. It does not
rebuild the image. This preserves the scanned contents and attestations.

Go scans use `scripts/ci/scan-go.sh`: the scanner first saves JSON, then the
same report is converted with the text handler to enforce its vulnerability exit
code. JSON mode alone does not fail on findings. A regression test exercises
clean results, a reachable vulnerable symbol and a scanner error using the real
pinned converter.

JSON reports are uploaded even when a scan fails. Image scans also print each
blocking package, CVE and available fixed version directly in the job log. Image evidence includes the
scanner reference and archive SHA256. Each run produces one shared set of Go/npm
reports, so the same scans and artifacts are not duplicated. Successful release evidence
includes the security reports alongside the runtime results and manifest.
The weekly/manual `Dependency Security` workflow also rechecks Go and npm against
newly published advisories; it does not redeploy installed applications. PR
matrices stop siblings after a failure; non-PR matrices collect all targets.
See [CI execution policy](CI.md) for ordering and frontend artifact reuse.

## v1.1.0 dependency update

[PR #110](https://github.com/GabrielAlmd/maker-track-studio/pull/110) updated
the frontend lockfile to React Router and React Router DOM 7.18.5,
`set-cookie-parser` 2.7.3 and the development dependency `cross-spawn` 7.1.2.
The locked production npm High/Critical gate passed on PR head `9c5255f`.
[PR #141](https://github.com/GabrielAlmd/maker-track-studio/pull/141) updated
i18next to 26.7.2 to address GHSA-6jcc-5g8w-32mx. The reviewed promotion run
for `2792af9` reported zero findings in both locked npm audits. The configured
Go source and native image gates passed. See the
[v1.1.0 qualification record](RELEASE_READINESS_1.1.0.md) for run and artifact identities.

## v1.2.0 dependency update

[PR #161](https://github.com/GabrielAlmd/maker-track-studio/pull/161) updated Vite to 7.3.8 and the locked semver dependency to 6.3.2. Both locked full and production audits reported zero findings on the recorded remediation revision on 21 December 2026. See the [focused R2 evidence](https://github.com/GabrielAlmd/maker-track-studio/blob/8918d7c11567f56b8f868a6cf54969b18f7f99a6/docs/development/ux-audit-v1.2.0/development-dependency-security.md) for advisories and exposure, and the [v1.2.0 qualification](RELEASE_READINESS_1.2.0.md) for the later RC.2 workflow. PR #164 additionally updates locked Axios 1.20.0 → 1.23.0, parse5 8.0.1 → 8.1.1 and entities 8.0.0 → 9.0.0, and removes the now-unused proxy-from-env lock entry. The RC.2 workflow passed the configured dependency gates. These are revision-specific results, not a guarantee of current or unknown vulnerability absence.

## Historical validation

Local source validation on 2026-10-31 found no reachable Go vulnerabilities.
The scanner reports one advisory in a required module that the analyzed code
did not appear to call at that revision.
The npm lockfile was refreshed to `follow-redirects` 1.16.2 to resolve its HIGH
advisory. At the time, `npm audit --audit-level=high` passed while reporting six
MODERATE paths through ESLint's `minimatch` dependency. The audit database
reported no available fix for those development-tool dependencies.

Native Windows and ARM64 execution still require GitHub Actions. Local checks do
not replace native packaging, image scanning or clean source-tree validation.

An earlier image scan found multiple HIGH/CRITICAL dependencies. The Caddy
rebuild reduced these to one: CVE-2026-116587 in go-jose/v3
v3.0.5, which motivated replacing the proxy. Its
[upstream advisory](https://github.com/go-jose/go-jose/security/advisories/GHSA-mgcc-cww5-fp2q)
lists no patched v3 version; no ignore rule or VEX exception has been added.

Nginx is installed from Alpine packages; Caddy and its go-jose/v3 dependency
are removed. Native final-image scans cover Nginx, OpenSSL, OS packages and
shipped Go binaries. The TLS helper is included in the API module source scan.
No security waiver is used; runtime packages are refreshed on every build.

The replacement AMD64 OCI image was scanned locally with the pinned Trivy gate
on 2026-10-30: zero HIGH/CRITICAL findings. Its report lists only the API and
selfhostctl Go binaries, with no Caddy or go-jose/v3. HTTPS/browser integration,
Compose startup, backup restore and persistence checks passed. Native ARM64 image
validation was still required in CI at the time. The published v1.0.1 digest
used for later native upgrade checks is in the [qualification record](RELEASE_READINESS_1.1.0.md#native-self-hosted-upgrade-and-rollback).
