# Proposed issue · Confirm replacement before restoring a backup

**Proposed title** · `[v1.2.0][UX-12] Confirm workspace replacement before restoring a backup`
**Target** · v1.2.0 · **Suggested priority** · P1 / High
**Owner for review** · Settings and SQLite recovery maintainers
**Status** · Approved and published as [#145](https://github.com/GabrielAlmd/maker-track-studio/issues/145). The live issue is authoritative.

## Goal and implementation plan

A valid backup ZIP can replace the active workspace in one click on Import
Backup. In the disposable UX-01 run, a marker added after export disappeared
from the active workspace. A verified pre-replacement archive was retained.
See [UX01-01](findings.md) and [the before capture](../../screenshots/ux-01/36-restore-ready.png).

Add a confirmation to the shared Desktop and Self-Hosted Settings flow.
Show the selected filename using the existing plain-text rendering helpers.
Explain that restore replaces the entire active workspace and that records
created or changed after the selected backup can disappear from the active
workspace. Explain where to find the verified pre-restore recovery point and
how to use it. Use the existing modal, translation and feedback patterns.
Retain existing archive validation, fail-closed recovery and compatibility.

## Dependencies and order

Use #89 evidence and the existing [recovery contract](../../SQLITE_RECOVERY.md).
Coordinate localized recovery help with #98. Issue #145 has no mandatory blockers and is a prerequisite for #99.

## Acceptance criteria

- [ ] Selecting a ZIP and activating Import Backup opens a keyboard-accessible confirmation showing its filename, replacement consequences and pre-restore recovery guidance in EN and PT-PT.
- [ ] Cancel and Escape leave the active workspace, draft scope and selected file unchanged. They send no import request and return focus to Import Backup.
- [ ] Confirm runs one restore through the existing API. The action stays disabled while pending and shows success or an actionable error. An invalid archive leaves current records intact.
- [ ] A disposable round trip verifies a marker survives cancellation, disappears after confirmed restore, and returns after restoring the retained pre-replacement snapshot.
- [ ] An unusable recovery destination prevents replacement. Existing archive limits, compatibility and on-disk formats are preserved.

## Engineering checklist

- [ ] Reuse shared modal and feedback patterns. Verify focus, Escape, localized copy and both themes, including a narrow browser viewport.
- [ ] Use synthetic SQLite fixtures, test cancellation without an import request and keep existing recovery and regression gates intact.
- [ ] Cover Desktop and Self-Hosted. Obtain an independent consistency review because the implementation changes the recovery workflow.
- [ ] Submit a focused contribution PR to develop. Keep the existing backup format and financial contracts.
