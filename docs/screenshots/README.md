# Product screenshots

This directory contains the curated screenshots intended for customer-facing
documentation, including the future project README.

For component and interaction standards, see the
[shared UI catalogue](../architecture/SHARED_UI_CATALOGUE.md).

The images are generated from deterministic fixture data, not from a developer's
local database. File names follow `<page-or-state>-<theme>.png`, so documentation
can use stable links such as `dashboard-light.png` or `models-add-dark.png`.
Model details, G-code review and catalogue suggestions use
`models-material-details-*.png`, `models-material-review-*.png` and
`models-material-suggestions-*.png` with synthetic catalogue data.

The catalogue covers:

- every primary page in light and dark mode;
- offline Help Center article search and expanded material-consumption task steps in desktop English and narrow Portuguese (Portugal);
- every Settings section, including Features, the language selector and Simple and Advanced calculation modes;
- the Portuguese (Portugal) Settings screen and calculation-defaults guidance in both themes;
- create forms, filters (including Print Jobs model search), filament type management and inline cost details;
- the paginated material inventory, finished-goods balances, and Portuguese lifecycle and movement history on a narrow viewport;
- the contextual purchase editor with purchase history, including Portuguese (Portugal) at 390px with fractional amounts and focus on the copied price, and a physical count with a remembered operator and an empty reason;
- the low-stock filter using verified physical balances, excluding unknown stock;
- Inventory lifecycle controls for an archived filament with tracking paused on desktop and narrow screens;
- physical printer profiles, default/archive states and printer-specific costs;
- the Dashboard's production cost composition and recorded-expense breakdown, including a 390 px PT-PT view with Business disabled, first-run migration entry point, optional setup checklist and partial Portuguese setup, and the feature-gated Business Dashboard with completed-order financial metrics and recent Orders;
- the Business Operations overview and pending actions, Portuguese model search on a narrow Quick Sale form, the mobile Proposals list, issued proposal actions, a declined proposal on a narrow Portuguese (Portugal) screen, and attachments and activity on a proposal-backed order;
- the Orders list at wide and compact desktop widths, its active-filter menu, the new Order form at wide, compact and narrow widths, active production allocations, completed locked history and inline Sales Channel creation;
- Quick Sale with an explicit workspace cost basis and a weighted reference from two physical printers, actual costs for a Print Job and expanded recorded-run provenance, and dispatched costs and returned stock in order Finance;
- the Dashboard and Print Jobs list at 390px width, plus the narrow Add Print Job dialog;
- the Portuguese (Portugal) new Order workflow, including the optional Sales Channel state;
- the narrow Portuguese (Portugal) Purchase form with keyboard filament selection and a focused price validation error;
- Budget model defaults and a confirmed default printer, Production model and slicer estimates, and Quick Sale model-based markup that retains a chosen filament across quantity changes;
- a narrow Portuguese (Portugal) Production card alongside a legacy Print Job, and invalid slicer file guidance in both languages;
- Quick Sale stock dispatch with a manual cost and a stale applied price after a quantity change;
- a confirmed proposal order with accepted terms, a customer PO and discounted revenue, plus the order-linked editor seeded from the accepted estimate and a Portuguese conflict that retains the draft;
- the order workflow summary with recorded accepted versus required units, two same-name fulfilment lots, a partially refunded payment, a Portuguese proposal draft using euros and percentages, and the expanded narrow Portuguese navigation;
- standalone Production draft recovery at 390px, including Escape, reload, explicit restore and no production writes;
- backup restore confirmation in Desktop and Self-Hosted, both themes, English and narrow Portuguese (Portugal), plus recovery size-limit feedback and successful restoration;
- the Reports & Data Export page with period, category, and PDF format controls;
- the spreadsheet migration wizard with automatic mapping and validated preview;
- keyboard focus and pointer hover in the primary navigation.

The calculation-settings images intentionally capture the complete scrollable
form. Most remaining images use the standard desktop viewport; the Sales compact
scenarios use a 900px-wide viewport to verify laptop reflow. Selected narrow
scenarios use a 390px-wide viewport to verify smaller-window navigation, forms,
cards and dashboard record summaries.

To regenerate them after a visible product change:

```bash
cd apps/web
npm ci
npm run screenshots:install
npm run screenshots
```

Review the affected images in both themes before committing them. Playwright's temporary reports and test
artifacts are ignored; the PNG files in this directory are intentionally tracked.
When adding a page or a meaningful interaction, add its scenario to
`apps/web/visual/catalog.screenshots.spec.js` in the same change.

Run `npm run screenshots:check` to verify the catalogue without updating it (the
same command runs in CI). Playwright waits for consecutive stable captures and
compares pixels with a bounded tolerance for rendering noise and antialiasing
as defined in the [Playwright configuration](../../apps/web/playwright.screenshots.config.js).
Missing images and differences outside the tolerance fail the check. CI uploads
expected, actual and diff images in the `desktop-visual-differences` artifact
on failure. The separate
`npm run screenshots` command explicitly updates the tracked PNGs for review.
The fixture applies its theme before React mounts and waits for bundled fonts,
avoiding an initial dark-theme paint in light-theme captures.


Desktop Software Updates uses a synthetic Wails bridge in the packaged desktop frontend. English [light](software-updates-light.png) and [dark](software-updates-dark.png) and Portuguese [light](software-updates-pt-light.png) and [dark](software-updates-pt-dark.png) show an eligible release candidate. The verified NSIS manual installer copy is shown in English [light](software-updates-nsis-verified-light.png) and [dark](software-updates-nsis-verified-dark.png), and Portuguese [light](software-updates-nsis-verified-pt-light.png) and [dark](software-updates-nsis-verified-pt-dark.png).

The release-channel help popover is also captured at 390 px in English
([light](software-updates-help-narrow-light.png), [dark](software-updates-help-narrow-dark.png))
and Portuguese (Portugal)
([light](software-updates-pt-help-narrow-light.png), [dark](software-updates-pt-help-narrow-dark.png)).
