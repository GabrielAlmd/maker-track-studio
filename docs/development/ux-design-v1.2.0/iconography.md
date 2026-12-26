# Direction C iconography proposal

[Light comparison sheet](screenshots/c-icons-light.png) · [Dark comparison sheet](screenshots/c-icons-dark.png) · [Print Jobs in context](screenshots/c-production-dark-en.png) · [Materials in context](screenshots/c-dashboard-light-en.png)

The sheets render current and proposed icons in actual 16, 20 and 24 px sizes. View the PNGs at 100% to assess the smallest treatment. The selected and disabled samples use the existing semantic badge and button styles.

The installed Lucide React version is **0.525.0**. [Layout](../../../apps/web/src/components/layout/Layout.jsx), [PageHeader](../../../apps/web/src/components/ui/PageHeader.jsx), KpiCard and PageState use icon component slots or JSX with size and class props. These slots provide the application conventions for placement. The preview uses Lucide’s own `createLucideIcon` helper to give the two custom candidates the same 24 × 24 viewBox, 2 px stroke, rounded caps and joins, and currentColor support. The vector geometry lives in [archived prototype DomainIcons.jsx](https://github.com/GabrielAlmd/maker-track-studio/blob/df4c1aa1de2f5a97003846e551eff56e8fcd9809/apps/web/visual/ux-03/DomainIcons.jsx).

| Concept | Current icon and location | Assessment | Proposal and priority |
| --- | --- | --- | --- |
| FDM printer | `Printer` in Layout’s Printers destination and printer cards | It reads as a paper printer and currently overlaps with the Print Jobs icon. | **High.** Test the frame, gantry/nozzle and bed candidate with a visible equipment label. |
| Filament spool / material | `Package` in Filaments rows, Dashboard material navigation/summary and general Inventory | Suitable for generic stock. It gives little information about a spool and repeats the Inventory metaphor. | **High.** Test the spool candidate beside material type and color. Keep Package for generic stock. |
| Build plate | Labelled run and plate review in [ProductionModal](../../../apps/web/src/components/ProductionModal.jsx). No dedicated plate glyph in this flow. | The label identifies the entity. A plate shape alone can resemble layers or a tray. | **Low.** Keep explicit plate labels. Revisit only if an actual plate selection needs scanning support. |
| 3D model | `Boxes` in Layout’s Models entry and the Models empty state | The icon reads as a model collection when labelled. It is also used for finished goods. | **Low.** Retain with the Models label. Evaluate a single Lucide Box only if the two entries compete in one view. |
| Print job | `Printer` in Layout’s Print Jobs entry, Dashboard job KPI and job empty states | The physical printer metaphor obscures the production-record meaning. | **High.** Use labelled Lucide `ClipboardList` in navigation and headings. |
| Multi-plate production | Text in the Production planner’s run fieldsets, imported plates and mixed-plate helper | Group size and plate relationships come from records and labels. | **Low.** Keep text and count. Lucide Layers is a possible grouping accent where the label names the group. |
| Production batch | Quantities in production planning and acceptance; Dashboard’s `Layers` accompanies printed unit counts | There is no need to imply a separate batch entity from a stack glyph. | **Low.** Keep labelled quantities and the existing grouping metaphor where applicable. |
| Material consumption | Labelled quantity and source details in [MaterialEstimateDetails](../../../apps/web/src/components/MaterialEstimateDetails.jsx) and Production fields | Spool means material identity. It cannot distinguish estimated use from recorded consumption. | **Low.** Keep mass, unit and basis labels. Generic Lucide Weight can supplement a mass metric. |

At 16 px the printer’s square gantry and lower bed differ from the spool’s oval flange and hub. The ClipboardList has a distinct tab silhouette, though it still needs its Print Jobs label to distinguish the record type. The spool could read as a reel or cylinder in isolation. Related run, plate and batch concepts remain labelled. This is a visual inspection of rendered specimens. Recognition by representative users remains unverified.

Use Lucide for generic actions, settings, exports and commercial operations. Pass `aria-hidden="true"` for decorative symbols, retain visible domain labels and name controls that use only an icon. The candidates are provisional preview assets.
