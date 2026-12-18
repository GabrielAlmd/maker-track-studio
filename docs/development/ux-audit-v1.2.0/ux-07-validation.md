# UX-07 cost transparency and profitability

[#95](https://github.com/GabrielAlmd/maker-track-studio/issues/95) addresses
[UX01-08](findings.md) using [Direction C](../../architecture/VISUAL_FOUNDATION.md)
and the existing [costing contracts](../../architecture/CANONICAL_CONTRACTS_V1_1.md).

The authorized stacked branch starts at
`fb2e7b2c7e60b81718e3cee388b8b74850470aa8` (`feat/94-contextual-help`).
[#93](https://github.com/GabrielAlmd/maker-track-studio/issues/93) is integrated in
`develop` at `b957ce6f2394ef31030e0f119c3d0efd7e9835d8` via PR #150.
[PR #151](https://github.com/GabrielAlmd/maker-track-studio/pull/151)
remains open awaiting the patched Alpine ARM64 runtime packages.
The [before catalogue](https://github.com/GabrielAlmd/maker-track-studio/tree/fb2e7b2c7e60b81718e3cee388b8b74850470aa8/docs/screenshots)
uses this exact parent.

| View | Cost source and explanation | After |
| --- | --- | --- |
| Print Job and recorded production run | Job cost DTO, captured run configuration, measured material rates, canonical component and item shares, accepted and rejected quantities. Legacy jobs retain current-average material valuation. Estimated-only material is shown as unrecorded in the recorded-use metric. | [Job](../../screenshots/print-job-actual-costs-light.png), [run light](../../screenshots/production-run-cost-provenance-light.png), [run dark](../../screenshots/production-run-cost-provenance-dark.png), [PT-PT narrow](../../screenshots/print-jobs-production-pt-dark.png) |
| Saved Budget and Quick Sale | Budget item assumptions, captured sources, calculator version, per-unit or line components according to version, and weighted printer mix. The canonical total is retained when a displayed unit average is rounded. Manual estimates carry the entered cost basis. | [Weighted light](../../screenshots/business-quick-sale-weighted-printers-light.png), [weighted dark](../../screenshots/business-quick-sale-weighted-printers-dark.png) |
| Internal proposal and financials | Saved proposal revision and calculated discounts, estimated profit, actual allocated or frozen dispatched production cost, returned stock, coverage and variance. Margin/markup and discount guidance use shared help topics. | [PT-PT proposal](../../screenshots/business-proposal-draft-pt-dark.png), [finance light](../../screenshots/business-order-finance-light.png), [finance dark](../../screenshots/business-order-finance-dark.png) |

The shared native disclosure preserves the current form, uses existing semantic
tokens and formatters, and receives existing API results. Calculation services,
write requests, stable identities, snapshots, schema and backup formats are
unchanged. Individual machine cost subtotals are unavailable in the estimate
projection; the explanation uses captured mix quantities, configuration and
combined components. Customer proposal documents and PDFs continue to use
the existing document contract and renderer. No internal disclosure is
mounted on the document route.

## Numerical verification

The HTTP-backed `TestWeightedPrinterReferencePreservesIssuedBasis` and
`TestQuickSaleWeightsModelCostAndKeepsManualPrice` verify 60 units at €1.50
and 40 at €1.30, producing €142.00 total for 100 and €1.42 per unit.
The tests also verify captured calculator versions, subsequent configuration
changes, preserved agreed price and unavailable actual cost before production.
The existing cross-module suite checks rounding, pricing, rejects, allocation,
inventory and backup/restore. The real LAN Quick Sale fixture independently
asserts €5.70 displayed unit cost, €11.39 canonical line total, €9.49 suggested
price and the two captured printers, with unsaved selling price and reference
preserved when opening the disclosure.
