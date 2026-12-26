# Reproducible task baselines

Use acceptably fresh disposable workspaces for each session. The actions below
are audit observations with synthetic values. Count each intentional
activation of a control or committed field edit as one action. Opening and
choosing from a picker are separate when both are necessary. Count a search
edit as one field entry. Report navigation, scrolling, errors, retries and
assistance separately. The counts below are **observed subflow counts** or
specified checkpoints with explicit start and end. They exclude fixture setup,
focus-only steps, inspection and browser harness operations. They supply
consistent points for comparing #90 and #99. No participant timings or
success rates have been collected.

## Build and isolate the fixtures

1. Check out the commit in the [release baseline](release-baseline.md) in a
   disposable development checkout or build from its matching source tree.
   Use [local setup](../../DEVELOPMENT.md) and the existing dependencies.
2. Build the browser frontend using `npm run build` in `apps/web`. Build
   `./cmd/server` and `./cmd/selfhostctl` in `apps/api` into a temporary directory.
   Run the existing HTTPS/SQLite walkthrough from the checkout root.

   ```sh
   python3 scripts/test_lan_proxy.py --api /path/to/temp/api \
     --helper /path/to/temp/selfhostctl --web-root apps/web/dist --browser
   ```

   The harness provisions a private CA, test credentials, Nginx,
   the production browser build and disposable SQLite. It reuses the Nginx
   template shipped with the Self-Hosted distribution.
   The browser test is [lan-proxy.mjs](../../../apps/web/integration/lan-proxy.mjs).
   The audit added capture checkpoints in a temporary copy and used a
   separate narrow PT-PT run. No fixture server dependency was added.
3. For Linux Desktop, run `node apps/desktop/scripts/build-frontend.mjs`, then
   build from `apps/desktop` with
   `go build -tags 'desktop,production,webkit2_41' -o /path/to/temp/studio .`.
   Launch in an isolated graphical session with a disposable user profile,
   config directories and `SQLITE_PATH`. Ensure port 8080 is unused first and
   verify the window identifies the local build as `dev`. Never point this
   exercise at an existing workspace. The audit used Xvfb at 1280×800.
4. Supplement real runs with `MAKER_TRACK_PREBUILT_WEB=1 npm run screenshots:check`
   in `apps/web`, after both frontend builds. The [visual spec](../../../apps/web/visual/catalog.screenshots.spec.js)
   uses known frontend fixtures. Use it for theme, responsive, migration,
   updater and restore variants that need deterministic responses.

## Task cards

The numbered captures are indexed in the [screenshot catalogue](../../screenshots/ux-01/README.md).

| ID · persona | Route, fixture and repeatable action | Baseline and success check |
| --- | --- | --- |
| T01 · First-time maker | Desktop fresh launch → English → Dashboard. Locate Printers. In LAN Printers add Bench A1 from Bambu Lab A1 example, apply values, enter nickname, create, open Edit costs, set electricity €0.25/kWh and save. | **Preset segment** took six actions from the printer list (open form, search, choose with Enter, apply, enter nickname, submit). Manufacturer and Model come from the preset. The mode is 1 in preset review and Advanced after save. At €0.20/kWh the initial Advanced preview was €0.0809/h. Core costs remain usable with Business disabled. Captures 01–02 and 06–08. |
| T02 · Operator | Inventory → Details on Synthetic PLA Copper → pause, resume, count 12.5 g. In Purchases record 1 kg for €22.50 dated 20 November 2026 with supplier/reference. Repeat at 390 px and select Copper by Enter. Use previous details, date and price, then change total to €23.75 and save. | **Repeat segment after opening the dialog** uses seven actions (search, Enter, apply details and quantity, apply date, apply price, edit price, save). Focus stays on combobox after Enter. Optional clipboard repetition is avoided. Price stays blank until explicitly reused. Reload shows €23.75 and the original source supplier ref COPPER-2. Capture 09 shows the pre-apply state. Capture 10 shows verified count. |
| T03 · Maker or operator | Models → Add New Model. Inspect both synthetic plate files from `apps/web/visual/fixtures/`, then inspect plate-b alone in a fresh editor. Add draft requirements, select PLA, specify 8 g per finished unit and leave waste blank. Print Jobs → Plan production. Select Synthetic housing shell and 2 planned units to obtain model estimates. Keep a draft, close, reload and reopen. Restore the draft, import plate-a and plate-b, remove the original empty row, enter both quantities, map the three material rows and save. | One-file model import leaves source usage of 8.75 g for review and preserves unknown waste. Two files append two editable runs with 63/25 min and 12.50/4.25/8.75 g. **Two-plate segment** after planner is open had one file selection, one row removal, two quantity edits, three filament searches and three selections, one save. At 900×900 the dialog had 3,272 px of content in an 805 px scroll area after removing the initial row. Model defaults reproduce 50 min and 43 g for two units in a standalone plan. Restoring a draft revived the date without creating a job. Captures 11–19. |
| T04 · Small business | Business → Orders → Quick Sale with Synthetic clamp. Set two units and a €12.99 unit price. Test zero first for validation, restore 2, enable Estimate cost and price, choose planned mix and confirm 60/40 expected output at 30/60 min. Select the corresponding verified printer profiles, choose Forest at €50/kg and set 40% margin. Calculate, apply and then override the suggestion to €12.99, confirm and inspect Financials. | **Mix only** required two add controls, two searches, two selections, four numeric edits, two confirmations. Saved model reused 30 min baseline with no initial time re-entry. API returned €5.70 displayed unit cost, €11.39 total and €9.49 suggested price. Revenue €25.98 and estimated profit €14.59 persisted after reload. Actual production cost was unavailable. Captures 31–32. |
| T05 · Small business | Enable Business under Settings → Features. Add Synthetic workshop. Create Synthetic housing budget with two Housing units from Synthetic housing shell, global rates and 250 cents post-processing per unit. Create proposal, set validity and 1200 cents unit price, save revision, issue, view document and confirm with SYNTH-PO-1. Open Production. Create one job per physical fixture printer, start each with verified assignment, complete one accepted unit per job at 30 and 60 min, record 21.5 g measured and zero verified labour on each, allocate both, reserve and ship both, open Financials. | Budget reused 25 min and 21.5 g per unit and estimated €6.18. Proposal €24.00. Two plan saves, two start saves, two completion saves, one allocation save, four fulfilment writes. Each reserve/ship uses the same reason/reference control again. Both dispatches consume stock from the intended allocations in the test. Actual snapshot €0.57 + €0.71 = €1.28, agreed €24, unpaid, no reserved or finished stock after dispatch. Load failure recovered with Try again. Captures 20–30. |
| T06 · Small business | Reports & Export → Period report → Monthly for order month → Generate ZIP. Switch to PDF report → Generate PDF. With the synthetic formal order dispatched and Quick Sale awaiting actual cost, inspect coverage and profit. | **Entry to PDF from Reports** requires Period report, PDF report and Generate PDF for the default month, plus a month edit when needed. The PDF downloaded, and the CSV showed 2 V2 orders, 1 covered, €24 covered payable, €1.28 covered cost and €22.72 covered profit. PDF pagination/content was covered by existing fixtures and release checks. Captures 34–35 and 41. |
| T07 · Operator | Settings → Data & Backups. Export Data, add a synthetic marker filament, select the earlier ZIP and Import Backup. Then select a malformed ZIP. | **Restore from backup tab** takes file selection and one activation. Earlier ZIP suppresses the newer marker in the active DB, records 4 → 3, and a pre-replacement archive appears. Invalid ZIP surfaces a clear inline error without changing the count. Captures 36–38. Only run this exercise on disposable data. |
| T08 · All personas | Desktop → Settings → Software Updates → Release channel → Beta → cancel. Repeat navigation in Portuguese after choosing Light and Português (Portugal) on Appearance. Compare browser Settings. | Two navigation activations from core sidebar to Software Updates. Channel changes show Stable, Release Candidate, Beta and Alpha. Cancel retains Stable. Dev shows unsupported distribution. The official eligible Linux v1.1.0 package also exposed all four channels. Selecting Beta displayed the warning, and Cancel retained Stable. With an unreachable HTTPS proxy scoped to the process, Check for updates reported that the release source could not be reached, retained Never checked and left Dashboard accessible. LAN lacks Software Updates. Captures 03–05, 39 and 44–49. |
| T09 · Maker without Business | Disable Business in Settings → Features. Try a previously valid order route. Open core Inventory and Print Jobs. Use 390×844 light PT-PT with a new profile and open Settings, Reports, Inventory. | Business navigation disappears, the old route returns to Dashboard, core inventory remains reachable, and re-enabling exposes existing records. At 390 px selected pages fit body width, with horizontally scrollable top navigation. A disconnected browser could not reload the LAN origin, as expected. Captures 33 and 39–42. |
| T10 · Small business | Confirm a Quick Sale for two Synthetic finance sample units at €12. Go to Financials. Record a €24 invoice and €24 payment using different references, then record a €5 refund linked to that payment. Reload. | Three entry writes and one original-entry selection. Ledger totals €24 invoiced, €19 net received, €5 outstanding. Refund references receipt revision 2. Compare the receipt state shown in detail and the order heading. Capture 43. |

## Hand-off to #90

Recruit approximately 3–5 consenting participants if available. Include
first-time makers, experienced operators and small-business operators.
Use task intent and desired outcomes without disclosing the control labels
in the task card. Use fresh synthetic workspaces reset for the participant's
starting scenario. Include locale and runtime preferences. Allow participants
to stop or skip and record only anonymized session notes unless separate
consent covers recording. Avoid gathering customer data.

Use T01, T02, T03, T04, T05, T06 and T08 in role-appropriate groups. Treat T07
as a disposable recovery exercise and T09 as a configuration variant.
For T05 a pre-issued proposal can isolate production and fulfilment, but
record that start separately. Collect completion without help, aided
completion or incomplete, elapsed time from task presentation to success
criterion, control activations, edits, retries, backtracks, help requests,
first action, repeated fields, and observed quote or shipment mistakes.
Record task ID, locale, theme, viewport and build. Retain verbatim feedback
only if consent permits. Compare results by task and role without inferring
population-level rates.

## Final comparison for #99

Replay the same source fixtures, task starts and outcome checks on the final
integrated candidate. Compare operator steps and #90 observations against the
same denominators. Recheck keyboard focus and names, screen reader smoke
checks, theme contrast, narrow layout, runtime parity, disabled Business,
offline help, packaged updater behavior and restorable backups. Include
dispatch cost, report coverage and legacy compatibility checks. Keep release
gates independent of subjective preferences and report missing human data.
