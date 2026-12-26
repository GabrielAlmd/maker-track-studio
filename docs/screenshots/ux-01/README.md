# UX-01 screenshot catalogue

These 48 PNGs were captured from the running v1.1.0 source tree identified in the [release baseline](../../development/ux-audit-v1.2.0/release-baseline.md).
Desktop images show the Linux Wails window in a private X display. LAN images show the production web build through authenticated HTTPS backed by disposable SQLite. Test dates, IDs and display values can vary. Every record, file and operation in these captures is synthetic. Screens use EN and the dark theme unless marked otherwise. Typical LAN viewport is 1440×960.

The screenshots preserve the visible scroll position. The [task baselines](../../development/ux-audit-v1.2.0/tasks.md) identify how to reach each state. The [existing deterministic catalogue](../README.md) complements this set with two-theme and fixture variants.

| Capture | Surface and state |
| --- | --- |
| 01 | [Desktop · 1280×800 · first launch language selection](01-desktop-language.png) |
| 02 | [Desktop · empty dashboard after choosing English](02-desktop-first-run.png) |
| 03 | [Desktop · Stable defaults and unsupported development build status](03-desktop-updates.png) |
| 04 | [Desktop · prerelease selection confirmation](04-desktop-preview-warning.png) |
| 05 | [Desktop · PT-PT and light appearance with wrapped Settings tabs](05-desktop-updates-pt.png) |
| 06 | [LAN · printer catalogue and default machine](06-printers.png) |
| 07 | [LAN · editable assumptions after applying A1 example](07-printer-preset.png) |
| 08 | [LAN · 900×900 · Advanced rate and cost basis](08-printer-costs.png) |
| 09 | [LAN · 390×844 · keyboard-selected filament with purchase history](09-purchase-narrow.png) |
| 10 | [LAN · verified 12.5 g after physical count](10-inventory-count.png) |
| 11 | [LAN · negative weight field validation](11-model-validation.png) |
| 12 | [LAN · 900×900 · model review declines to turn two plates into one unit estimate](12-model-multiple-plates.png) |
| 13 | [LAN · one-plate import review with manually entered part weight](13-model-tool-mapping.png) |
| 14 | [LAN · deliberately held filament catalogue request](14-production-loading.png) |
| 15 | [LAN · two-unit job prefilled from model requirements](15-production-defaults.png) |
| 16 | [LAN · explicit recovered draft offer after reload](16-production-draft.png) |
| 17 | [LAN · 900×900 · Shift+Tab reaches Save after keyboard-open](17-production-focus.png) |
| 18 | [LAN · two real synthetic G-code files appended after existing row](18-production-import.png) |
| 19 | [LAN · second imported plate mapped to real fixture filament](19-production-plate-mapping.png) |
| 20 | [LAN · budget reuses model assumptions and asks for cents](20-budget.png) |
| 21 | [LAN · proposal amount in cents and discount in basis points](21-proposal-price.png) |
| 22 | [LAN · issued €24 proposal and customer decision](22-issued-proposal.png) |
| 23 | [LAN · accepted proposal and order reference](23-order-summary.png) |
| 24 | [LAN · injected loading state with stock actions unavailable](24-order-loading.png) |
| 25 | [LAN · injected read failure with Try again and no data change](25-order-retry.png) |
| 26 | [LAN · two planned job links after assignment](26-order-two-jobs.png) |
| 27 | [LAN · second machine run with actual measurements](27-run-completion.png) |
| 28 | [LAN · both units allocated and shipment controls enabled](28-order-allocated.png) |
| 29 | [LAN · selected Ship operation and visible line references](29-order-ship.png) |
| 30 | [LAN · frozen dispatch cost and unpaid financial summary](30-order-finance.png) |
| 31 | [LAN · weighted estimate and suggestion before confirming](31-quick-sale-mix.png) |
| 32 | [LAN · frozen estimate and unavailable actual cost](32-quick-sale-profit.png) |
| 33 | [LAN · Business route redirects to core Dashboard](33-business-disabled.png) |
| 34 | [LAN · 900×900 · Reports opens to full export](34-report-entry.png) |
| 35 | [LAN · period PDF options and scope text](35-report-period.png) |
| 36 | [LAN · valid ZIP selected and Import Backup available](36-restore-ready.png) |
| 37 | [LAN · restored workspace and success notification](37-restore-completed.png) |
| 38 | [LAN · malformed ZIP rejected](38-restore-invalid.png) |
| 39 | [LAN · 390×844 · light PT-PT settings](39-settings-pt-narrow.png) |
| 40 | [LAN · light PT-PT Business disabled](40-features-pt-narrow.png) |
| 41 | [LAN · light PT-PT report entry](41-reports-pt-narrow.png) |
| 42 | [LAN · light PT-PT empty materials state](42-inventory-pt-empty.png) |
| 43 | [LAN · Quick Sale finance after invoice, payment and linked partial refund](43-finance-posting.png) |

| 44 | [Official Linux v1.1.0 updater showing an unreachable release source](44-package-updates.png) |
| 45 | [Official Linux v1.1.0 Stable, RC, Beta and Alpha options](45-package-channels.png) |
| 46 | [Official Linux v1.1.0 Beta consent warning](46-package-preview.png) |
| 47 | [Official Linux v1.1.0 Stable retained after cancellation](47-package-cancel.png) |
| 49 | [Official Linux v1.1.0 Dashboard after failed update check](49-package-offline-dashboard.png) |

## Selected before states

![Empty Dashboard with migration as the main entry point](02-desktop-first-run.png)

![Order with two planned run items and no allocated actions yet](26-order-two-jobs.png)

![Backup ZIP selected with the Import Backup action available](36-restore-ready.png)
