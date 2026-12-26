# Maker Track Studio

Maker Track Studio records 3D printers, materials, print jobs, purchases and
their costs. It is an offline-first desktop application with an optional,
LAN-only self-hosted browser distribution. Both modes use the same Go API,
React interface and SQLite data model.

This source tree and its screenshots describe v1.2.0. Get the latest published
stable version from the [official release](https://github.com/GabrielAlmd/maker-track-studio/releases/latest).

## Features

- Track physical printers, filament purchases, models and job costs.
- Plan plate runs, record accepted output and reconcile material and finished stock. Compare estimated costs with measured production on the actual printer.
- Review period reports and export CSV, XLSX and PDF summaries.
- Export and restore portable ZIP backups.
- Enable the optional Business Operations module to quote budgets, issue proposals, fulfil orders and record payments.
- Reuse model estimates and purchase details, and recover drafts in supported forms.
- Check for Desktop updates on Stable, RC, Beta or Alpha and download checksum-verified packages for manual installation.
- Use the interface in English or Portuguese (Portugal).

### New in v1.2.0

- Consistent visual workspace with clearer operational dashboards and progress based on recorded data, not live printer telemetry.
- Streamlined multi-plate production, order navigation, lot reservation and shipment, and localized commercial inputs.
- Accessible cost breakdowns explain estimates, captured actuals, margin, markup, discounts and unavailable profitability without changing canonical costing rules.
- Optional Dashboard setup guidance, contextual explanations and a searchable offline Help Center in EN/PT-PT.
- Explicit confirmation before workspace replacement, guarded unsaved calculation settings, and a verified Windows installer copy that defaults to Downloads. Installation remains manual.

## Getting started

Start with the optional Dashboard setup guidance or the in-app Help Center. Follow
[your first print](docs/FIRST_PRINT.md) for a synthetic worked example, and keep
the [backup and support guide](docs/SUPPORT.md) handy.

## Screenshots

The screenshots use synthetic, deterministic fixtures.

![Dashboard](docs/screenshots/dashboard-light.png)
![Print jobs](docs/screenshots/print-jobs-light.png)
![Reports](docs/screenshots/reports-light.png)
![Inventory workspace](docs/screenshots/inventory-light.png)
![Business Operations overview](docs/screenshots/business-overview-light.png)

[Browse the light and dark screenshot catalogue](docs/screenshots/README.md).

## Supported distributions

### Desktop — Windows and Linux

The Wails desktop app runs the API on loopback and stores one SQLite database
per installation. See the [Desktop installation guide](apps/desktop/README-DISTRIBUTION.md)
for Windows x64 and Linux x64 installation, backup, update and recovery steps.
Download the published installers and archives from the official
[GitHub Releases](https://github.com/GabrielAlmd/maker-track-studio/releases/latest).
Local, PR and manual workflow packages display a development version such as
`1.2.0-dev` and use manual updates.
See [release qualification](docs/PUBLIC_RELEASE.md) for the publication gates.

### Self-Hosted — Raspberry Pi and Linux

The optional browser edition runs on Linux ARM64 (including 64-bit Raspberry Pi
OS); Linux AMD64 is also supported. One server installation owns one persistent
SQLite database shared by browsers on the home LAN. Access is protected by an
HTTPS reverse proxy and a shared login. The API is not published directly.

Follow the [Self-Hosted installation and recovery guide](docs/SELF_HOSTED.md).
Do not expose it to the public Internet or configure router port forwarding.
Use only an image tag or digest published by the project. The
[published release notes](https://github.com/GabrielAlmd/maker-track-studio/releases/latest)
identify the matching multi-platform image and its digest.

## Build from source

For the project map, setup, common change paths, and contributor references, see
the [developer wiki](docs/README.md).

Requirements: Go version from `apps/api/go.mod`, Node 24, a C compiler for
SQLite, and (on Linux desktop) GTK 3 and WebKitGTK 4.1 development packages.

```sh
cd apps/web
npm ci
npm run lint
npm test
npm run build

cd ../api
go test ./...
go vet ./...

cd ../desktop
go run github.com/wailsapp/wails/v2/cmd/wails@v2.12.0 dev -tags webkit2_41
```

On Windows, omit `-tags webkit2_41`. Desktop packaging instructions are in
[`apps/desktop/README.md`](apps/desktop/README.md). The self-hosted Compose
distribution can be built from `deployments/self-hosted` with Docker Buildx;
see its [deployment guide](docs/SELF_HOSTED.md).

## Local data and backups

Desktop data stays on the computer running the app. The default database path
is `~/.local/share/3d-printing-cost-tracker/app.db` on Linux and
`%USERPROFILE%/AppData/Roaming/3d-printing-cost-tracker/app.db` on Windows;
`SQLITE_PATH` can override it. Self-Hosted data stays in its server-side
persistent volume. The two installations do not synchronize. Transfer data
explicitly using the app's ZIP backup export and import, and retain a separate
copy before upgrades or migrations.

CSV and XLSX imports are available under **Settings > Data Migration**. See
[migration guidance](docs/DATA_MIGRATION.md) and
[SQLite recovery](docs/SQLITE_RECOVERY.md).

## Release documentation

Read the [v1.2.0 release notes](docs/RELEASE_NOTES_1.2.0.md) for changes and
upgrade guidance and the [v1.2.0 qualification record](docs/RELEASE_READINESS_1.2.0.md)
for evidence and remaining release decisions. See the
[release procedure](docs/PUBLIC_RELEASE.md) and [roadmap](docs/ROADMAP.md).
The [v1.1.0 notes](docs/RELEASE_NOTES_1.1.0.md) and
[qualification record](docs/RELEASE_READINESS_1.1.0.md) remain available for historical reference.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for development checks, contribution
scope and first-issue guidance. Report vulnerabilities privately as described in
[SECURITY.md](SECURITY.md). The project follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

Submit short-lived contribution PRs to `develop`. Maintainers squash contributions
and use merge commits between the permanent branches. See the
[branching and release guide](docs/development/branching-and-releases.md).

## License

Maker Track Studio is available under the [MIT License](LICENSE). The included
Inter, Sora and JetBrains Mono fonts use SIL OFL 1.1; their notices are in
[`THIRD_PARTY_FONTS_OFL-1.1.txt`](THIRD_PARTY_FONTS_OFL-1.1.txt).
