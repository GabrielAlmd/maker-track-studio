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

Use the [development guide](docs/DEVELOPMENT.md) for requirements, local setup
and checks. Browse the [documentation index](docs/README.md) for implementation
contracts and operations guides.

## Local data and backups

Each installation has its own SQLite database. To transfer a workspace, use the
[ZIP backup and restore guide](docs/SUPPORT.md). Use
[Data Migration](docs/DATA_MIGRATION.md) to import CSV and XLSX records.

## Release documentation

See the [release records](docs/ROADMAP.md#release-records) for changes, upgrade
instructions and qualification evidence by version.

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
