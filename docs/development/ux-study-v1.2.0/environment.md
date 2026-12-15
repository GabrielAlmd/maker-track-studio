# Prepare and reset the study workspace

## Pin the application

Use v1.1.0 at commit `698295943285ed9dfe09ece11b5ca39ef949946e`, tree
`97bbacea97b7d911492f050d1187a1e6cf8ba1da` from the
[UX-01 baseline](../ux-audit-v1.2.0/release-baseline.md). Keep a separate source
checkout and built artifacts for the study. Keep the study branch available
for the launcher and materials. Rebuilding against a moving develop tip can
invalidate comparisons.

### Authenticated local browser (Linux)

Follow [local setup](../../DEVELOPMENT.md) for Go, Node, Chromium and native
dependencies. The study also uses Python 3, OpenSSL and Nginx. Build API and
web artifacts from the pinned source checkout, using absolute paths for
`BASE` (source) and `LAB` (a new temporary directory from `mktemp -d`).

```sh
cd "$BASE/apps/api"
go build -o "$LAB/api" ./cmd/server
go build -o "$LAB/selfhostctl" ./cmd/selfhostctl

cd "$BASE/apps/web"
npm ci
npm run build
```

From the **study checkout root**, install the lockfile's dependencies in
`apps/web` and install the pinned Playwright Chromium with
`npm run screenshots:install` in that directory. Launch from the study root:

```sh
UX02_LOCALE=en UX02_THEME=dark UX02_VIEWPORT=1440x960 \
  python3 scripts/test_lan_proxy.py --api "$LAB/api" --helper "$LAB/selfhostctl" \
  --web-root "$BASE/apps/web/dist" --study headed
```

Run it with your graphical session available. It opens Dashboard after
verifying a fresh printer list. The launcher binds to loopback, uses the
existing disposable HTTPS/SQLite harness with generated authentication,
trusts only its certificate key in Chromium, and owns the temporary browser
profile. It starts before automated integration fixture mutations. Close
the study tab/window to stop the workspace. `--study smoke` uses headless
Chromium, checks the start and writes a synthetic marker before shutdown.
Run it twice to check that the next launch again sees an empty printer list.
The browser defaults to 1440×960, EN and dark. Set locale to `en` or `pt-PT`,
theme to `dark` or `light`, and viewport to `1440x960`, `900x900` or
`390x844`. Keep browser zoom at 100% and record the actual viewport used.

### Eligible Desktop (Linux AMD64 portable)

Download the Linux AMD64 archive and SHA256SUMS from the
[official v1.1.0 release](https://github.com/GabrielAlmd/maker-track-studio/releases/tag/v1.1.0)
and verify the archive digest against the published entry and UX-01
(`da66d15776ebe6dc51630a39066ad4bebc3a53eb1a83270edf32f0781b271b65`).
Extract the original layout. Verify that the extracted executable's
`--version` reports v1.1.0 and the pinned commit. Use a disposable Linux VM
or study machine with a graphical session (or a private X display); confirm
`127.0.0.1:8080` is free and the participant has no production Desktop
instance open. Use a new directory from `mktemp -d` for `DESK` and retain the
original `DISPLAY` and graphical session settings.

```sh
env XDG_DATA_HOME="$DESK/data" XDG_CONFIG_HOME="$DESK/config" \
  XDG_CACHE_HOME="$DESK/cache" XDG_STATE_HOME="$DESK/state" SQLITE_PATH="$DESK/study.db" \
  "$PORTABLE/Maker Track Studio"
```

Use a 1280×800 app window and record OS/WebView, locale and theme. For
T01 start before the language choice. For T08 set locale/theme in advance,
verify Stable and return to Dashboard. For the optional offline variant,
first ensure the selected loopback port (e.g. 9) is unused, then launch with
process-scoped `HTTPS_PROXY=http://127.0.0.1:9` and
`NO_PROXY=127.0.0.1,localhost`. Cancel the Beta switch and leave Stable.
Keep any updater installation actions outside the study. Use a new Desktop
directory for each participant or independent Desktop start.

## Stage the task starts

These are moderator preparations. Use the existing
[real LAN integration fixture](../../../apps/web/integration/lan-proxy.mjs)
and [UX-01 walkthrough](../ux-audit-v1.2.0/tasks.md) for control names and
assertions. Stage each selected start out of sight of the participant. Open
the described surface before handing over. Defaults below match the UX-01
comparison wherever applicable. If you substitute a locale, size, state or
runtime, log it as a variant and use the same conditions at #99.

**Common seeds for T03b–T06.** Add `Proxy fixture` and `Browser fixture`
with manufacturer `Test`, model `Fixture`, default Simple rates (€0.28/h)
and global waste factor 1.10. Create `Synthetic PETG Blue` through a
0.1 kg purchase for €2 dated 1 September 2026. Create `Synthetic PLA Copper`
at €20/kg where required. For `Synthetic housing shell` use a 25-minute print
time, one PETG Blue requirement of 21.5 g per part and leave waste blank.
Enable Business only for commercial starts. At staging time record any
different seeded values and check their effects before handing over.

| Start ID | Runtime and moderator preparation |
| --- | --- |
| A01 | Packaged Desktop fresh language choice and empty Dashboard for discovery. In a separate fresh browser workspace with Business disabled, seed only `Proxy fixture` (manufacturer `Test`, model `Fixture`) as in UX-01. Start on Printers for the measured preset segment. |
| A02a / b / c | LAN. Create only Copper with brand Synthetic, PLA, average €20/kg. Pause then resume tracking for a, with no count yet. For b, record the 12.5 g count if not carried from a. For c, also seed the first 1 kg / €22.50 purchase (20 November 2026, COPPER-2, Synthetic supplier). Start a on Inventory, b and c on Purchases, and use 390×844 for c. |
| A03a / b | LAN at 900×900. Start a on Models with Copper in catalogue, without the imported model. Give the participant plate-b. Start b on Print Jobs with the common seeds, no unfinished planning draft, and no existing study job. Supply both original G-code files individually from `apps/web/visual/fixtures/` at the pinned commit. At planner-open verify one blank run before import. |
| A04 | LAN Business enabled on the orders list. Seed both printers and `Synthetic PLA Forest` at €50/kg. `Synthetic clamp` uses 30 min and one PLA Deep Green requirement of 100 g and known zero waste. No existing counter sale. Use Forest as the intentional substitution and keep catalogue price €50/kg. |
| A05a / b / c | LAN Business enabled, common seeds and customer `Synthetic workshop`. Start a on Business with no study budget; start b on the accepted order summary by completing T05a beforehand. Start c from the Production view after completing T05b beforehand, with zero allocated/reserved/shipped. For the c check, identify both run-item references in private notes and verify one shipment per source. Skip the integration suite's injected failures, stale-tab check and correction when staging. |
| A06 | At 900×900 open Reports. Complete the formal order and dispatch using T05. Set up T04 in the same workspace and confirm the sale without dispatch or cost capture. Keep exactly two study V2 orders. Set the brief to their common order month and record the actual date range. If recreating the start in a different month, use the same month-relative grouping and log it, or reuse the same pinned fixture backup at #99 after checking compatibility. |
| A07 | LAN. Seed three plainly named synthetic filament records in an otherwise disposable workspace. Export a backup ZIP and copy it to a disposable file folder as `earlier-workspace.zip`. Add a fourth filament, `Synthetic recovery marker`. Create a plain text file containing `synthetic invalid archive` and name it `second-copy.zip`. Give the participant only these files and start at Dashboard, or use the backup tab as a separately logged segment start. |
| A08 | Packaged Desktop from Dashboard, Stable and no prior check. Pick regular or offline variant before the session and record which. |
| A09 | Fresh LAN with Business disabled, PT-PT and light at 390×844 by default, Dashboard and no prior nav scroll. Start at Dashboard again for each standalone destination probe. |
| A10 | LAN with Business enabled. Create a catalogue model named `Synthetic finance part` and select it for a made-to-order Quick Sale. Use `Synthetic finance sample` as the sale reference, two units at €12 each and no cost estimate. Confirm the sale with no prior invoice, receipt or refund. Start on its Summary. Use the same day for all three events and retain the date on the moderator brief. |

Use the [moderator outcome checks](moderator.md) to verify each staged start
and distinguish intended setup from participant actions. For T05 and T06
consider exporting private **synthetic-only** checkpoint ZIPs after staging
so moderators can restore instead of rebuilding complex starts. Record their
checksums and seed revisions. Keep checkpoint ZIPs private with the lab files.
Backups are workspace data. Browser locale, theme and workflow drafts are
separate. Reapply locale/viewport and start with a new browser session even
when reusing a checkpoint.

For T07, verify the pre-replacement archive while the launcher is still
running. It is in `test.db.recovery` inside the private temporary directory
named in the launcher's Nginx configuration check. The launcher removes that
directory at shutdown.

## Reset and record

Close each launcher and check it returned. Verify the Desktop process
stopped before opening another and create a fresh temporary profile. Create
a new LAN workspace and seed only the next assigned tasks, or import a
verified synthetic checkpoint into the new disposable workspace before
handing over. For T07 keep the recovery folder distinct from the participant
downloads. Remove session files following the study lead's retention policy.
Never move old participant browser or desktop profiles into the next
workspace. Keep only the study recipe and any clean synthetic master fixture
for #99.

Copy this manifest per start. Update the study card or the manifest if you
change the goal, fixture or boundary, and record the variant in the notes.

| Field | Record |
| --- | --- |
| Task / checkpoint ID / card revision / independent or carried-over | |
| App commit / runtime / package or build identity | |
| OS / browser or WebView / locale / theme / inner viewport / zoom | |
| Model, material and customer seeds / Business enabled? | |
| G-code or synthetic checkpoint file identities and hashes, if applicable | |
| Starting page / draft status / previous task influence | |
| Fixed dates, report period / optional offline variant / input method | |
| Reset performed, verification and deviations | |
