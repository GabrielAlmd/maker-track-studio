# v1.2.0 release metadata and upgrade baseline — #99 finding R1

Base `adc2729ab6ddd1ecb1130c0cd75c11475eb1e2d6` is the latest fetched develop and includes merged PRs #157, #158 and #159. Resolve R1 from the [integrated qualification report](final-qualification.md) before the next release-wide qualification. Historical qualification records remain intact.

## Implementation

- `apps/desktop/wails.json` defines the v1.2.0 core version. The existing metadata resolver still labels local, manual and PR builds `1.2.0-dev` and preserves authorized protected stable, RC, Beta and Alpha tag identities. No updater implementation or trust rules change.
- Desktop qualification downloads the pinned v1.1.0 Linux archive, Windows portable ZIP and NSIS installer. Each archive is checked before extraction, and the installer is checked before execution. The harness verifies the baseline executable version and commit. It reuses the historical SQL fixture, starts the baseline, captures the backup, exercises candidate startup twice, checks historical terms, locale and all three updater preferences, restores the baseline backup with the previous executable in a separate workspace, and verifies that the candidate database remains intact. Windows portable now uses the same upgrade and recovery harness as Linux and NSIS.
- Required Self-Hosted v1.2.0 qualification accepts only the pinned published v1.1.0 digest. The verification and publication evidence gates require the same reference, and retained archives still require explicit upgrade qualification with the exact reference. The previous v1.1.0 policy and future-version resolver remain covered. Existing scan policies, native execution checks, BusyBox minima, required release jobs and recovery phases remain in force.

## Official baseline artifacts

[Immutable v1.1.0 release](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.1.0), annotated tag resolves to `698295943285ed9dfe09ece11b5ca39ef949946e`. Downloaded all seven release assets on 21 December 2026. SHA256SUMS itself matched the GitHub asset digest `d8b2cc9b4a0da6d6eefa167ef95816d3dd746842245441e5346ef62c130b89d4`. All six checksummed files passed `sha256sum -c SHA256SUMS` and matched GitHub's published asset digests.

| Artifact | Verified SHA-256 |
| --- | --- |
| Linux AMD64 archive | `da66d15776ebe6dc51630a39066ad4bebc3a53eb1a83270edf32f0781b271b65` |
| Windows AMD64 portable ZIP | `0ab54fe19c677237ac84f4e8f62f32e3252c43d0f4635e5cc4525ae1d015aeb4` |
| Windows AMD64 NSIS installer | `cf83465c98c4c8447c66283e049331e6685ef6f0965492f9739df5643ad6940e` |
| Self-Hosted execution evidence archive | `cbb0141f41cfb856a22ffde210d10bd7924e1d28f8002a765d3cd72bb55a3c23` |
| Self-Hosted image reference file | `122cd81b69a71e3e90fe3a475b06035dd62b403e331c28f83bcd244c14551f22` |
| README | `28c33ff4360beec1eb87b4f7c89d8974cbcccb8c3461cb38f065a75dada56553` |

SHA-256 of raw `manifest.json` from the official execution evidence archive matches the published OCI index reference `ghcr.io/gabrielalmd/maker-track-studio:v1.1.0@sha256:9486d8a60237cfa9b869c412d97ee51f1561df76f889703d3852af1369a74e4e`. Both platform entries match the native qualification JSONs for the released checkout, with positive upgrade and rollback results.

| Platform | Manifest digest | Configuration digest |
| --- | --- | --- |
| linux/amd64 | `sha256:d19fc1e7b4f8fa14dea91382ed056c74117c3c00e864f3b76974ef49eaba13b6` | `sha256:89eeb17c101d6ae837f209323703c12f4cd091e890f98d31d33c0dfed451b925` |
| linux/arm64 | `sha256:92d64b535e07546ff939d3ec22ea6893120ae4a3e6823a4eb068afcb55c33575` | `sha256:b9e30c67af3ba2de7ff484de3cc02b3a7e1d5b7c03f1304dc76ea933f9c28a28` |

Direct registry inspection returned unauthorized. The verified published index and matching platform evidence establish the pinned reference; fresh registry blob and runtime verification remain part of the existing native hosted jobs. Integrity evidence establishes the official artifact bytes without changing publisher-authentication requirements.

## Focused validation

| Check | Result |
| --- | --- |
| Desktop build metadata and baseline regression | 11 tests passed, including version fallback, protected release identities, numeric Windows metadata and pinned artifact digests. |
| Native qualification policy | 14 tests passed, including explicit v1.1.0 baseline/retention, rejection of older or wrong-digest references, evidence verification and historical/future behavior. |
| Release source, publisher and path selector | 1 + 6 + 2 tests passed. |
| CLI baseline resolution | `resolve true ''` returned the pinned v1.1.0 reference using actual configured v1.2.0. |
| Workflow YAML parse, Python compilation and diff whitespace | Passed. |
| Desktop updater Go tests and compiled Desktop frontend | Passed. Existing Vite bundle-size warning. |
| Focused Linux upgrade harness | Passed on private Xvfb with disposable SQLite and verified published v1.1.0 executable. Local development binary built from integrated application source with the revised version, `1.2.0-dev`, commit field `adc2729ab6ddd1ecb1130c0cd75c11475eb1e2d6`, SHA-256 `0062a22562bca7a8faa9251a63b59fc64d8f6b38d3f0e3118cbdaadd23141de2`. Historical terms, second startup, locale, updater preferences and isolated baseline backup recovery passed using the revised tracked harness. This is a focused local development build probe. |
| Independent consistency review | PASS. Reviewer `/root/r1_review` independently checked published asset and OCI identities, full source/workflow diff, 14 native-policy cases, release source/body/selector tests, Node metadata tests and whitespace. No blocking findings. |

Windows native upgrade execution, fresh AMD64/ARM64 OCI qualification against v1.1.0, final integrated #99 qualification and hosted final-head CI remain pending. Reviewed bilingual v1.2.0 release notes are separately required by the existing stable publication gate. No release, tag or promotion is authorized by this record. Issue #99 remains open.
