# Optional first-run setup guidance

The Dashboard suggests setup while the canonical Dashboard cost summary reports
zero calculated print jobs. Workspaces with calculated jobs start with a compact
Open setup guidance action. The same action resumes skipped guidance. No setup
step blocks navigation, production or migration.

## Completion criteria

| Step | Evidence |
| --- | --- |
| Configure a printer | The existing active-printers endpoint returns at least one machine. An archived-only fleet does not establish an available printer. |
| Review production costs | An explicit review acknowledgement on the existing Costs & Calculations page after successful loading, with no pending edits, or at least one calculated job reported by the canonical Dashboard summary. A historic calculation demonstrates usable cost inputs at the time of calculation, without attesting to a prior manual review. Default settings alone are insufficient. |
| Register filament or a purchase | A positive filament or purchase count from the Dashboard summary. This establishes registration, without implying available stock or a purchase price on every filament. |
| Add or import a model | A positive model count in the Dashboard summary. Import and manual creation use the same criterion. |
| Calculate a print job | A positive `cost_stats.calculated_jobs` count. A saved job without a calculated cost is insufficient. |
| Explore Business Operations | Optional link to Orders and its help article when the feature is available and enabled. Excluded from the five-step progress count. |

Only known nonnegative integer counts establish progress. Missing or failed
reads are unavailable. The checklist refreshes when returning to the Dashboard,
on window focus, on a workspace-scope change notification and on retry.
The first-run migration entry follows its existing empty-workspace rule.

## Preferences and lifecycle

The browser stores one optional `maker-track-studio-onboarding` preference record
with the existing workflow-draft workspace scope, `dismissed` and `reviewed`.
The scope is rotated by database replacement and restored backups, so a previous
workspace's preference cannot establish progress in a replacement. Spreadsheet
imports add real records and are reflected by the next Dashboard read. Reset
clears the local preference; it has no effect on authoritative data. Absence of
browser storage does not prevent navigation or calculation. Review confirmation
requires a known workspace scope. No business records, config values, sample
records, backup files or calculation logic are changed by the guidance.

The implementation is shared by the Desktop and Self-Hosted React renderers.
All help is bundled locally, and the checklist uses existing read-only API calls.
