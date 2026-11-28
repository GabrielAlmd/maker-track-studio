package handlers_test

import (
	"net/http"
	"testing"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	salesdto "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/api"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func TestWeightedPrinterReferencePreservesIssuedBasis(t *testing.T) {
	router, db, first := setupTestRouterWithDefaultPrinter(t)
	first = configurePrinter(t, router, first, 0, 1.50, 0)
	second := configurePrinter(t, router, addTestPrinter(t, router, "Identical model on bench two", first.Model), 0, 1.30, 0)
	_, product, _ := createSalesOrderReferences(t, db)
	proposal, _ := seedProposal(t, router, product.ID)
	data := budgetCommand()
	data.CustomerID = &proposal.CustomerID
	data.Items = []budget.ItemInput{{ModelID: &product.ID, Quantity: 100, Assumptions: budget.Assumptions{
		PrinterBasis: "planned_mix", PrinterMix: []budget.PrinterMix{
			{PrinterID: first.ID, Compatible: true, MixUnits: 60, Attempted: 1, Accepted: 1, MinutesPerUnit: 60},
			{PrinterID: second.ID, Compatible: true, MixUnits: 40, Attempted: 1, Accepted: 1, MinutesPerUnit: 60},
		},
	}}}
	record := businessRequest[budget.Record](t, router, "POST", businessBudgets, data, 201)
	item := record.Items[0]
	if item.Estimate.UnitCents != 142 || item.Estimate.TotalCents != 14200 || item.Sources.CalculatorVersion != costing.ReferenceVersion {
		t.Fatal(item)
	}
	proposal.BudgetID, proposal.BudgetRevision = record.ID, record.Revision
	proposal.OrderDiscount = budget.Discount{}
	proposal.Lines = []budget.ProposalLineInput{{
		BudgetLineID: item.ID, Description: "Quoted product",
		Price: budget.PriceSelection{Mode: "markup", Value: new(int64(10000))},
	}}
	draft := businessRequest[budget.Proposal](t, router, "POST", businessProposals, proposal, 201)
	if draft.Lines[0].UnitPriceCents != 284 {
		t.Fatal(draft)
	}
	issued := businessRequest[budget.Proposal](t, router, "POST", businessProposals+"/"+draft.ID.String()+"/issue",
		budget.Command{OperationID: uuid.New(), ExpectedRevision: 1}, 200)
	configurePrinter(t, router, first, 0, 2.50, 0)
	saved := businessRequest[budget.Record](t, router, "GET", businessBudgets+"/"+record.ID.String(), nil, 200)
	if !saved.CostsStale || saved.EstimatedCostCents != 14200 {
		t.Fatal(saved)
	}
	proposal.OperationID = uuid.New()
	businessRequest[apiResponse](t, router, "POST", businessProposals, proposal, 409)
	order := businessRequest[budget.OrderRevision](t, router, "POST", businessOrders, budget.ConfirmationCommand{
		Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision,
	}, 201)
	finance := businessRequest[budget.FinanceSummary](t, router, "GET", businessOrders+"/"+order.ID.String()+"/finance", nil, 200)
	if finance.Payable != 28400 || finance.QuotedProduction == nil || *finance.QuotedProduction != 14200 || finance.ActualProduction != nil {
		t.Fatal(finance)
	}
}

func TestQuickSaleWeightsModelCostAndKeepsManualPrice(t *testing.T) {
	router, _, first := setupTestRouterWithDefaultPrinter(t)
	legacyOrderRequest[map[string]bool](t, router, "PUT", "/features", map[string]bool{"sales_orders": true}, 200)
	first = configurePrinter(t, router, first, 0, 1.49, 0)
	second := configurePrinter(t, router, addTestPrinter(t, router, "Other A1", first.Model), 0, 1.29, 0)
	product := legacyOrderRequest[models.Model](t, router, "POST", "/models", map[string]any{
		"name": "One gram clip", "material_weight": 1, "print_time": 60,
	}, 201)
	material := legacyOrderRequest[models.Filament](t, router, "POST", "/filaments", map[string]any{
		"brand": "Fixture", "type": "PLA", "color": "Blue", "avg_price": 10, "personal_score": 3,
	}, 201)
	cost := budget.QuickSaleEstimateInput{
		Source: "model", PrinterBasis: "planned_mix", LegacyFilamentID: &material.ID,
		Target: &budget.PriceSelection{Mode: "markup", Value: new(int64(10000))},
		PrinterMix: []budget.PrinterMix{
			{PrinterID: first.ID, Compatible: true, MixUnits: 60, Attempted: 1, Accepted: 1, MinutesPerUnit: 60},
			{PrinterID: second.ID, Compatible: true, MixUnits: 40, Attempted: 1, Accepted: 1, MinutesPerUnit: 60},
		},
	}
	request := budget.QuickSaleEstimateRequest{ModelID: product.ID, Quantity: 100, Cost: cost}
	estimate := businessRequest[budget.QuickSaleEstimateResult](t, router, "POST", quickSales+"/estimate", request, 200)
	if estimate.UnitCostCents != 142 || estimate.TotalCostCents != 14200 ||
		estimate.SuggestedUnitCents == nil || *estimate.SuggestedUnitCents != 284 {
		t.Fatal(estimate)
	}
	order := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, budget.QuickSaleCommand{
		Command: budget.Command{OperationID: uuid.New()}, Reference: "Agreed price", ModelID: product.ID,
		Quantity: 100, UnitPriceCents: 300, Cost: &cost, EstimateToken: estimate.Token,
	}, 201)
	configurePrinter(t, router, second, 0, 2.29, 0)
	if estimateAfter := businessRequest[budget.QuickSaleEstimateResult](t, router, "POST", quickSales+"/estimate", request, 200); estimateAfter.TotalCostCents != 18200 {
		t.Fatal(estimateAfter)
	}
	finance := businessRequest[budget.FinanceSummary](t, router, "GET", businessOrders+"/"+order.ID.String()+"/finance", nil, 200)
	if finance.Payable != 30000 || finance.QuotedProduction == nil || *finance.QuotedProduction != 14200 {
		t.Fatal(finance)
	}
}

func costedProduction(t *testing.T, router *gin.Engine, plan, actual uuid.UUID, model uuid.UUID, accepted, rejected int64, afterStart func()) (core.ProductionResponse, uuid.UUID) {
	t.Helper()
	input, planned := planProduction(t, router, plan, []models.PrintRunItem{{ModelID: &model, Planned: accepted + rejected}})
	path := productionJobs + "/" + planned.ID.String()
	input.OperationID = uuid.New()
	input.ActualPrinterID = &actual
	input.Runs[0].Status = "in_progress"
	started := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	if started.Runs[0].Cost == nil || started.Runs[0].Cost.PrinterID != actual {
		t.Fatal(started)
	}
	if afterStart != nil {
		afterStart()
	}
	input.OperationID, input.ExpectedRevision = uuid.New(), started.Revision
	input.ActualPrinterID = nil
	run := &input.Runs[0]
	run.Status, run.PrintTimeMinutes, run.LaborRecorded, run.MaterialsComplete = "completed", new(int(60)), true, true
	run.Items[0].Attempted, run.Items[0].Accepted, run.Items[0].Rejected = accepted+rejected, accepted, rejected
	result := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	return result, result.Runs[0].Items[0].ID
}

func TestActualPrinterCostsAcrossOrderAndStockSale(t *testing.T) {
	router, db, first := setupTestRouterWithDefaultPrinter(t)
	legacyOrderRequest[map[string]bool](t, router, "PUT", "/features", map[string]bool{"sales_orders": true}, 200)
	first = configurePrinter(t, router, first, 0, 1.50, 0)
	second := configurePrinter(t, router, addTestPrinter(t, router, "Second A1", first.Model), 0, 1.30, 0)
	_, product, _ := createSalesOrderReferences(t, db)
	job, one := costedProduction(t, router, second.ID, first.ID, product.ID, 2, 1, func() {
		configurePrinter(t, router, first, 0, 3, 0)
		legacyOrderRequest[models.Printer](t, router, "PUT", "/printers/"+second.ID.String()+"/default", nil, 200)
		legacyOrderRequest[models.Printer](t, router, "PUT", "/printers/"+first.ID.String()+"/archive", nil, 200)
	})
	secondJob, two := costedProduction(t, router, second.ID, second.ID, product.ID, 3, 0, nil)
	if job.Runs[0].ActualCost == nil || job.Runs[0].ActualCost.Components.Total != 150 ||
		secondJob.Runs[0].ActualCost == nil || secondJob.Runs[0].ActualCost.Components.Total != 130 {
		t.Fatal(job, secondJob)
	}
	got := legacyOrderRequest[dto.PrintJobDTO](t, router, "GET", "/print-jobs/"+job.ID.String(), nil, 200)
	if got.ActualPrinterID == nil || *got.ActualPrinterID != first.ID || *got.PrinterID != second.ID || got.Cost.Basis != "actual" {
		t.Fatal(got)
	}
	order := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, budget.QuickSaleCommand{
		Command: budget.Command{OperationID: uuid.New()}, Reference: "Made to order", ModelID: product.ID, Quantity: 3, UnitPriceCents: 250,
	}, 201)
	line := getSalesOrderDTO(t, router, order.ID).Items[0].ID
	path := businessOrders + "/" + order.ID.String() + "/production"
	linkA := salesdto.OrderProductionLinkInput{SalesOrderItemID: line, PrintRunItemID: one, UnitsAllocated: 2}
	linkB := salesdto.OrderProductionLinkInput{SalesOrderItemID: line, PrintRunItemID: two, UnitsAllocated: 1}
	if change := businessRequest[salesdto.OrderProduction](t, router, "PUT", path, productionChange(0, linkA), 200); change.Revision != 1 {
		t.Fatal(change)
	}
	if partial := getSalesOrderDTO(t, router, order.ID).Profitability; partial.ProductionCostCents != nil {
		t.Fatal(partial)
	}
	links := businessRequest[salesdto.OrderProduction](t, router, "PUT", path, productionChange(1, linkA, linkB), 200)
	if full := getSalesOrderDTO(t, router, order.ID).Profitability; full.ProductionCostCents == nil || *full.ProductionCostCents != 194 || full.RevenueCents != 750 {
		t.Fatal(full)
	}
	finance := businessRequest[budget.FinanceSummary](t, router, "GET", businessOrders+"/"+order.ID.String()+"/finance", nil, 200)
	if finance.ActualProduction == nil || *finance.ActualProduction != 194 || finance.ActualUnit == nil || *finance.ActualUnit != 65 ||
		finance.ActualMargin == nil || *finance.ActualMargin != 7413 {
		t.Fatal(finance)
	}
	allocations := make(map[uuid.UUID]uuid.UUID)
	for _, link := range links.Items[0].Links {
		allocations[link.PrintRunItemID] = *link.AllocationID
	}
	fulfil := func(kind string, lot, ref uuid.UUID, quantity int64) inventory.Receipt {
		t.Helper()
		balance, err := inventory.OutputAvailability(db, product.ID, lot)
		if err != nil {
			t.Fatal(err)
		}
		command := map[string]any{
			"operation_id": uuid.New(), "allocation_id": allocations[lot], "reference": ref,
			"kind": kind, "reason": "Synthetic cost dispatch", "units": quantity, "expected_revision": balance.Revision,
		}
		path := businessOrders + "/" + order.ID.String() + "/fulfilment"
		result := businessRequest[inventory.Receipt](t, router, "POST", path, command, 200)
		if replay := businessRequest[inventory.Receipt](t, router, "POST", path, command, 200); result.OperationID != replay.OperationID {
			t.Fatal("fulfilment retry changed identity")
		}
		return result
	}
	firstHold := fulfil("reserve", one, allocations[one], 2)
	firstShipment := fulfil("dispatch", one, firstHold.OperationID, 2)
	fulfil("restock", one, firstShipment.OperationID, 1)
	secondHold := fulfil("reserve", two, allocations[two], 1)
	fulfil("dispatch", two, secondHold.OperationID, 1)
	frozen := businessRequest[budget.FinanceSummary](t, router, "GET", businessOrders+"/"+order.ID.String()+"/finance", nil, 200)
	if !frozen.ActualFrozen || frozen.ActualProduction == nil || *frozen.ActualProduction != 194 ||
		frozen.ReturnedCost == nil || *frozen.ReturnedCost != 75 {
		t.Fatal(frozen)
	}
	resale := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, budget.QuickSaleCommand{
		Command: budget.Command{OperationID: uuid.New()}, Reference: "Resold inspection return", ModelID: product.ID, Quantity: 1, UnitPriceCents: 250, StockRunItemID: one,
	}, 201)
	if resaleCost := getSalesOrderDTO(t, router, resale.ID).Profitability.ProductionCostCents; resaleCost == nil || *resaleCost != 75 {
		t.Fatal(resaleCost)
	}
	stock := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, budget.QuickSaleCommand{
		Command: budget.Command{OperationID: uuid.New()}, Reference: "From stock", ModelID: product.ID, Quantity: 2, UnitPriceCents: 250, StockRunItemID: two,
	}, 201)
	stockOrder := getSalesOrderDTO(t, router, stock.ID)
	if stockOrder.Profitability.CostBasis != "actual_frozen" || stockOrder.Profitability.ProductionCostCents == nil ||
		*stockOrder.Profitability.ProductionCostCents != 86 {
		t.Fatal(stockOrder.Profitability)
	}
	archive := performRequest(t, router, http.MethodGet, "/desktop-data/export", nil)
	if archive.Code != 200 {
		t.Fatal(archive.Body.String())
	}
	target, _ := setupDesktopTestRouter(t)
	restore := func(data []byte, expected int) {
		t.Helper()
		response := performMultipartFileRequest(t, target, http.MethodPost, "/desktop-data/import", "file", "production.zip", data)
		if response.Code != expected {
			t.Fatalf("restore returned %d, expected %d: %s", response.Code, expected, response.Body.String())
		}
	}
	restore(rewriteBackupSchemaVersion(t, archive.Body.Bytes(), 24), 400)
	restore(archive.Body.Bytes(), 200)
	if err := db.Model(&storage.SalesOrderAllocation{}).Where("print_run_item_id = ?", two).Update("cost_ordinals", nil).Error; err != nil {
		t.Fatal(err)
	}
	corrupt := performRequest(t, router, http.MethodGet, "/desktop-data/export", nil)
	if corrupt.Code != 200 {
		t.Fatal(corrupt.Body.String())
	}
	restore(corrupt.Body.Bytes(), 400)
	restored := getSalesOrderDTO(t, target, stock.ID)
	if restored.Profitability.ProductionCostCents == nil || *restored.Profitability.ProductionCostCents != 86 {
		t.Fatal(restored.Profitability)
	}
}

func TestCancelledRunRecordsMaterialAndCostWithoutOutput(t *testing.T) {
	router, db, machine := setupTestRouterWithDefaultPrinter(t)
	machine = configurePrinter(t, router, machine, 0, 1.30, 0)
	fixture := createModernCostFixture(t, router)
	modelID, filamentID := uuid.MustParse(fixture.ModelID), uuid.MustParse(fixture.FilamentID)
	input, job := planProduction(t, router, machine.ID, []models.PrintRunItem{{ModelID: &modelID, Planned: 1}})
	path := productionJobs + "/" + job.ID.String()
	run := &input.Runs[0]
	input.OperationID, input.ActualPrinterID = uuid.New(), &machine.ID
	run.Status = "in_progress"
	started := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	input.OperationID, input.ExpectedRevision, input.ActualPrinterID = uuid.New(), started.Revision, nil
	run.Status, run.PrintTimeMinutes = "cancelled", new(int(60))
	run.LaborRecorded, run.MaterialsComplete = true, true
	run.Items[0].Attempted, run.Items[0].Rejected = 1, 1
	run.Materials = []core.PrintJobMaterialInput{{FilamentID: filamentID, WeightUsed: 100, MeasurementState: "verified"}}
	completed := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	cost := completed.Runs[0].ActualCost
	if cost == nil || cost.Components.Material != 250 || cost.Components.Total != 380 || cost.Expense != 380 {
		t.Fatal(cost)
	}
	sourceID := completed.Runs[0].Materials[0].ID
	var movements []inventory.Movement
	if err := db.Where("source_key = ?", "material:"+sourceID.String()).Find(&movements).Error; err != nil {
		t.Fatal(err)
	}
	if len(movements) != 1 || movements[0].Quantity != -100000 {
		t.Fatal(movements)
	}
	if completed.Runs[0].Items[0].Accepted != 0 {
		t.Fatal("a cancelled execution recorded accepted output")
	}
}
