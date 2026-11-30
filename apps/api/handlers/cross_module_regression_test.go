package handlers_test

import (
	"bytes"
	"context"
	"net/http"
	"path/filepath"
	"reflect"
	"strconv"
	"testing"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/desktopruntime"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	salesdto "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/api"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	"github.com/google/uuid"
)

func openRegressionWorkspace(t *testing.T, path string) *desktopruntime.Runtime {
	t.Helper()
	runtime, err := desktopruntime.New(desktopruntime.Config{SQLitePath: path})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stopRegressionWorkspace(t, runtime) })
	return runtime
}

func stopRegressionWorkspace(t *testing.T, runtime *desktopruntime.Runtime) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := runtime.Shutdown(ctx); err != nil {
		t.Fatal(err)
	}
}

func setFixtureBusiness(t *testing.T, router http.Handler, enabled bool) {
	t.Helper()
	got := legacyOrderRequest[map[string]bool](t, router, "PUT", "/features", map[string]bool{"sales_orders": enabled}, 200)
	if got["sales_orders"] != enabled {
		t.Fatalf("Business feature = %t, want %t", got["sales_orders"], enabled)
	}
}

func TestRuntimeCrossModuleCostAndStockConservation(t *testing.T) {
	path := filepath.Join(t.TempDir(), "costing.db")
	runtime := openRegressionWorkspace(t, path)
	router := runtime.Server.Handler
	setFixtureBusiness(t, router, true)

	first := addTestPrinter(t, router, "Fixture printer A", "Shared profile model")
	first.CostConfig["filament_waste_factor"] = 1
	first = configurePrinter(t, router, first, 0.105, 1.005, 0.4)
	second := addTestPrinter(t, router, "Fixture printer B", first.Model)
	for key, value := range map[string]float64{
		"filament_waste_factor": 1, "machine_cost_mode": 1, "printer_power_watts": 500,
		"printer_purchase_cost": 3000, "printer_upfront_cost": 0, "printer_annual_maintenance": 525.9,
		"printer_lifetime_years": 1, "printer_uptime_percent": 50, "printer_buffer_factor": 1,
	} {
		second.CostConfig[key] = value
	}
	second = configurePrinter(t, router, second, 0.21, 0, 0.4)
	if first.ID == second.ID {
		t.Fatal("same-model machines have the same physical identity")
	}

	batch := map[string]any{
		"operation_id": uuid.New(), "purchase_date": "2026-09-01T12:00:00Z",
		"items": []map[string]any{
			{"new_filament": map[string]any{"brand": "Fixture", "type": "PLA", "color": "Blue"}, "amount": 0.1, "price": 1},
			{"new_filament": map[string]any{"brand": "Fixture", "type": "PETG", "color": "White"}, "amount": 0.1, "price": 2},
		},
	}
	purchases := legacyOrderRequest[[]dto.FilamentPurchaseDTO](t, router, "POST", "/filament-purchases/batch", batch, 201)
	model := legacyOrderRequest[dto.ModelDTO](t, router, "POST", "/models", map[string]any{
		"name": "Fixture assembly", "print_time": 60, "is_multicolor": true,
		"material_requirements": []map[string]any{
			{"material_type": "PLA", "color": "Blue", "part_weight_g": 8, "waste_weight_g": 2, "source_tool": 1},
			{"material_type": "PETG", "color": "White", "part_weight_g": 5, "source_tool": 2},
		},
	}, 201)
	other := legacyOrderRequest[dto.ModelDTO](t, router, "POST", "/models", map[string]any{"name": "Fixture coupon", "print_time": 60, "material_weight": 0}, 201)
	if len(purchases) != 2 || len(model.MaterialRequirements) != 2 {
		t.Fatalf("fixture inputs are incomplete: purchases=%+v model=%+v", purchases, model)
	}
	blue, white := purchases[0].FilamentID, purchases[1].FilamentID
	mix := []budget.PrinterMix{
		{PrinterID: first.ID, Compatible: true, MixUnits: 60, Attempted: 1, Accepted: 1, MinutesPerUnit: 60},
		{PrinterID: second.ID, Compatible: true, MixUnits: 40, Attempted: 1, Accepted: 1, MinutesPerUnit: 60},
	}
	assumptions := budget.Assumptions{
		PrinterID: &first.ID, PrintTimeMinutes: 60, LaborHours: 0.5,
		Materials: []budget.MaterialInput{{FilamentID: blue, WeightG: 10, WasteG: new(float64(2))}, {FilamentID: white, WeightG: 5}},
	}
	reference := assumptions
	reference.PrinterID, reference.PrinterBasis, reference.PrinterMix = nil, "planned_mix", mix
	customer := businessRequest[budget.Customer](t, router, "POST", businessCustomers, budget.CustomerCommand{
		Command: budget.Command{OperationID: uuid.New()}, CustomerInput: budget.CustomerInput{Name: "Fixture buyer"},
	}, 201)
	record := businessRequest[budget.Record](t, router, "POST", businessBudgets, budget.BudgetCommand{
		Command: budget.Command{OperationID: uuid.New()},
		Header:  budget.Header{Title: "Mixed-material comparison", CustomerID: &customer.ID},
		Items: []budget.ItemInput{
			{ModelID: &model.ID, Quantity: 1, Assumptions: assumptions},
			{ModelID: &model.ID, Quantity: 3, Assumptions: reference},
		},
	}, 201)
	wantFirst := costing.Breakdown{Material: 20, Energy: 11, Machine: 100, Labor: 20, Total: 151}
	wantSecond := costing.Breakdown{Material: 20, Energy: 11, Machine: 80, Labor: 20, Total: 131}
	if len(record.Items) != 2 {
		t.Fatalf("budget items: %+v", record.Items)
	}
	selected, weighted := record.Items[0], record.Items[1]
	if selected.Sources.CalculatorVersion != 2 || selected.Estimate.LineComponents == nil ||
		*selected.Estimate.LineComponents != wantFirst || weighted.Sources.CalculatorVersion != 3 ||
		weighted.Estimate.TotalCents != 429 || weighted.Estimate.UnitCents != 143 {
		t.Fatalf("budget estimates: selected=%+v weighted=%+v", selected, weighted)
	}

	markup := budget.PriceSelection{Mode: "markup", Value: new(int64(10000))}
	margin := budget.PriceSelection{Mode: "margin", Value: new(int64(2000))}
	quickCost := budget.QuickSaleEstimateInput{
		Source: "model", PrinterBasis: "planned_mix", PrinterMix: mix, LaborPerUnit: 0.5,
		FilamentMapping: map[uuid.UUID]uuid.UUID{
			model.MaterialRequirements[0].ID: blue, model.MaterialRequirements[1].ID: white,
		},
	}
	for _, test := range []struct {
		price budget.PriceSelection
		want  int64
	}{{markup, 286}, {margin, 179}} {
		quickCost.Target = &test.price
		quote := businessRequest[budget.QuickSaleEstimateResult](t, router, "POST", quickSales+"/estimate",
			budget.QuickSaleEstimateRequest{ModelID: model.ID, Quantity: 3, Cost: quickCost}, 200)
		if quote.TotalCostCents != 429 || quote.UnitCostCents != 143 || quote.Production == nil ||
			quote.Production.Sources.CalculatorVersion != 3 || quote.SuggestedUnitCents == nil || *quote.SuggestedUnitCents != test.want {
			t.Fatalf("Quick Sale %s price: %+v", test.price.Mode, quote)
		}
	}
	proposal := businessRequest[budget.ProposalView](t, router, "POST", businessProposals, budget.ProposalCommand{
		Command:  budget.Command{OperationID: uuid.New()},
		BudgetID: record.ID, BudgetRevision: record.Revision, CustomerID: customer.ID,
		Terms: budget.ProposalTerms{Title: "Fixture quote", ValidUntil: time.Now().UTC().AddDate(0, 0, 7).Format(time.DateOnly)},
		Lines: []budget.ProposalLineInput{
			{BudgetLineID: selected.ID, Description: "Separate prototype", Price: margin},
			{BudgetLineID: weighted.ID, Description: "Three assemblies", Price: markup, Discount: budget.Discount{Mode: "percent", Value: 1000}},
		},
		OrderDiscount: budget.Discount{Mode: "fixed", Value: 7},
	}, 201)
	// The prototype is another line in the same quote, with separate demand.
	if len(proposal.Lines) != 2 || proposal.Lines[0].UnitPriceCents != 189 || proposal.Lines[1].UnitPriceCents != 286 ||
		proposal.EstimatedCostCents != 580 || proposal.GrossCents != 1047 || proposal.LineDiscountCents != 86 ||
		proposal.NetCents != 954 || proposal.ProfitCents != 374 || proposal.MarginPercent == nil || *proposal.MarginPercent != 39.2 ||
		proposal.MarkupPercent == nil || *proposal.MarkupPercent != 64.48 ||
		proposal.Lines[0].OrderDiscountCents != 1 || proposal.Lines[1].OrderDiscountCents != 6 {
		t.Fatalf("proposal: %+v", proposal)
	}
	proposalPath := businessProposals + "/" + proposal.ID.String()
	issued := businessRequest[budget.Proposal](t, router, "POST", proposalPath+"/issue",
		budget.Command{OperationID: uuid.New(), ExpectedRevision: proposal.Revision}, 200)
	confirmation := budget.ConfirmationCommand{
		Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision,
	}
	order := businessRequest[budget.OrderRevision](t, router, "POST", businessOrders, confirmation, 201)

	materials := []core.PrintJobMaterialInput{
		{FilamentID: blue, WeightUsed: 10, WasteWeightG: new(float64(2)), MeasurementState: "verified"},
		{FilamentID: white, WeightUsed: 5, MeasurementState: "verified"},
	}
	onFirst, firstRun := recordRegressionRun(t, router, second.ID, first.ID, materials, []models.PrintRunItem{
		{ModelID: &model.ID, Planned: 3, Attempted: 3, Accepted: 2, Rejected: 1, CostWeight: 2},
		{ModelID: &other.ID, Planned: 1, Attempted: 1, Accepted: 1, CostWeight: 1},
	}, func() { configurePrinter(t, router, first, 0, 9, 0) })
	onSecond, secondRun := recordRegressionRun(t, router, second.ID, second.ID, materials, []models.PrintRunItem{
		{ModelID: &model.ID, Planned: 3, Attempted: 3, Accepted: 3},
	}, nil)
	checkFirst := firstRun.ActualCost
	checkSecond := secondRun.ActualCost
	if checkFirst == nil || checkSecond == nil || checkFirst.Components != wantFirst || checkSecond.Components != wantSecond ||
		firstRun.Cost.Version != 1 || secondRun.Cost.Version != 1 {
		t.Fatalf("run cost evidence: first=%+v second=%+v", firstRun, secondRun)
	}
	var assembly, coupon uuid.UUID
	for _, item := range firstRun.Items {
		if *item.ModelID == model.ID {
			assembly = item.ID
		} else {
			coupon = item.ID
		}
	}
	if checkFirst.Items[assembly].Cents != 101 || checkFirst.Items[assembly].Accepted != 2 ||
		checkFirst.Items[coupon].Cents != 50 || checkSecond.Items[secondRun.Items[0].ID].Cents != 131 {
		t.Fatalf("mixed plate or run costs: first=%+v second=%+v", checkFirst.Items, checkSecond.Items)
	}

	orderPath := businessOrders + "/" + order.ID.String()
	salesOrder := getSalesOrderDTO(t, router, order.ID)
	var prototypeLine, assemblyLine uuid.UUID
	for _, line := range salesOrder.Items {
		if line.Quantity == 1 {
			prototypeLine = line.ID
		} else {
			assemblyLine = line.ID
		}
	}
	links := []salesdto.OrderProductionLinkInput{
		{SalesOrderItemID: prototypeLine, PrintRunItemID: secondRun.Items[0].ID, UnitsAllocated: 1},
		{SalesOrderItemID: assemblyLine, PrintRunItemID: assembly, UnitsAllocated: 2},
		{SalesOrderItemID: assemblyLine, PrintRunItemID: secondRun.Items[0].ID, UnitsAllocated: 1},
	}
	businessRequest[salesdto.OrderProduction](t, router, "PUT", orderPath+"/production", productionChange(0, links[1:]...), 200)
	partial := businessRequest[budget.FinanceSummary](t, router, "GET", orderPath+"/finance", nil, 200)
	if partial.ActualProduction != nil {
		t.Fatalf("partially covered order reported a complete cost: %+v", partial)
	}
	businessRequest[apiResponse](t, router, "PUT", orderPath+"/production", productionChange(0, links...), 409)
	businessRequest[salesdto.OrderProduction](t, router, "PUT", orderPath+"/production", productionChange(1, links...), 200)
	stockSale := budget.QuickSaleCommand{
		Command: budget.Command{OperationID: uuid.New()}, Reference: "Fixture remaining stock", ModelID: model.ID,
		Quantity: 1, UnitPriceCents: 250, StockRunItemID: secondRun.Items[0].ID,
	}
	// Cancel a hold on the last B ordinal, then verify it can be sold for its original cost.
	cancelledSale := stockSale
	cancelledSale.OperationID, cancelledSale.StockRunItemID = uuid.New(), uuid.Nil
	cancelled := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, cancelledSale, 201)
	cancelledPath := businessOrders + "/" + cancelled.ID.String()
	cancelledOrder := getSalesOrderDTO(t, router, cancelled.ID)
	candidate := salesdto.OrderProductionLinkInput{
		SalesOrderItemID: cancelledOrder.Items[0].ID, PrintRunItemID: stockSale.StockRunItemID, UnitsAllocated: 1,
	}
	businessRequest[salesdto.OrderProduction](t, router, "PUT", cancelledPath+"/production", productionChange(0, candidate), 200)
	holds := businessRequest[regressionFulfilment](t, router, "GET", cancelledPath+"/fulfilment", nil, 200)
	if len(holds.Lines) != 1 {
		t.Fatalf("expected one allocation to reserve: %+v", holds)
	}
	allocation := holds.Lines[0].AllocationID
	postRegressionFulfilment(t, router, cancelledPath+"/fulfilment", allocation, allocation, "reserve", 1)
	for range 2 {
		if response := businessRequest[map[string]bool](t, router, "PUT", cancelledPath+"/cancel-remainder", nil, 200); !response["cancelled"] {
			t.Fatalf("cancellation response: %+v", response)
		}
	}
	stock := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, stockSale, 201)
	overdraw := stockSale
	overdraw.OperationID = uuid.New()
	businessRequest[apiResponse](t, router, "POST", quickSales, overdraw, 409)

	fulfilmentPath := orderPath + "/fulfilment"
	fulfilment := businessRequest[regressionFulfilment](t, router, "GET", fulfilmentPath, nil, 200)
	if len(fulfilment.Lines) != 3 {
		t.Fatalf("expected three independently dispatchable allocations: %+v", fulfilment)
	}
	var assemblyAllocation, shipment uuid.UUID
	for _, line := range fulfilment.Lines {
		quantity := int64(1)
		if line.RunItemID == assembly {
			quantity = 2
		}
		hold := postRegressionFulfilment(t, router, fulfilmentPath, line.AllocationID, line.AllocationID, "reserve", quantity)
		dispatch := postRegressionFulfilment(t, router, fulfilmentPath, line.AllocationID, hold.OperationID, "dispatch", quantity)
		if line.RunItemID == assembly {
			assemblyAllocation, shipment = line.AllocationID, dispatch.OperationID
		}
	}
	postRegressionFulfilment(t, router, fulfilmentPath, assemblyAllocation, shipment, "restock", 1)
	returnedSale := stockSale
	returnedSale.OperationID, returnedSale.StockRunItemID = uuid.New(), assembly
	returned := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, returnedSale, 201)
	overdraw = returnedSale
	overdraw.OperationID = uuid.New()
	businessRequest[apiResponse](t, router, "POST", quickSales, overdraw, 409)

	checkWorkspace := func(router http.Handler) {
		t.Helper()
		for _, job := range []struct {
			id   uuid.UUID
			want costing.Breakdown
		}{{onFirst, wantFirst}, {onSecond, wantSecond}} {
			cost := legacyOrderRequest[dto.PrintJobCostDTO](t, router, "GET", "/print-jobs/"+job.id.String()+"/cost", nil, 200)
			if cost.Basis != "actual" || cost.CalculatorVersion != 1 || cost.ComponentsCents == nil || *cost.ComponentsCents != job.want ||
				cost.TotalCents == nil || *cost.TotalCents != job.want.Total {
				t.Fatalf("job cost: %+v", cost)
			}
		}
		dashboard := legacyOrderRequest[dto.DashboardSummaryDTO](t, router, "GET", "/print-jobs/dashboard-summary", nil, 200)
		if dashboard.CostStats.ActualCostCents == nil || *dashboard.CostStats.ActualCostCents != 282 || dashboard.TotalPurchases != 2 {
			t.Fatalf("dashboard totals: %+v", dashboard)
		}
		finance := businessRequest[budget.FinanceSummary](t, router, "GET", orderPath+"/finance", nil, 200)
		if finance.Payable != 954 || finance.QuotedProduction == nil || *finance.QuotedProduction != 580 ||
			finance.ActualProduction == nil || *finance.ActualProduction != 189 || finance.ActualUnits != 4 ||
			finance.ActualUnit == nil || *finance.ActualUnit != 47 || finance.ActualMargin == nil || *finance.ActualMargin != 8019 ||
			finance.CostVariance == nil || *finance.CostVariance != -391 || !finance.ActualFrozen ||
			finance.ReturnedCost == nil || *finance.ReturnedCost != 50 {
			t.Fatalf("order finance: %+v", finance)
		}
		var stockCosts int64
		for _, sale := range []struct {
			id   uuid.UUID
			cost int64
		}{{stock.ID, 43}, {returned.ID, 50}} {
			cost := getSalesOrderDTO(t, router, sale.id).Profitability
			if cost.ProductionCostCents == nil || *cost.ProductionCostCents != sale.cost || cost.CostBasis != "actual_frozen" {
				t.Fatalf("stock sale %s cost: %+v", sale.id, cost)
			}
			stockCosts += *cost.ProductionCostCents
		}
		// A return credits the first dispatch once and charges the same ordinal on resale.
		// The coupon still owns the 50¢ left in stock from the 282¢ produced.
		if got := *finance.ActualProduction - *finance.ReturnedCost + stockCosts + checkFirst.Items[coupon].Cents; got != *dashboard.CostStats.ActualCostCents {
			t.Fatalf("production costs were lost or charged twice: %d¢", got)
		}
		if repeated := legacyOrderRequest[[]dto.FilamentPurchaseDTO](t, router, "POST", "/filament-purchases/batch", batch, 201); !reflect.DeepEqual(purchases, repeated) {
			t.Fatalf("purchase replay: %+v", repeated)
		}
		if repeated := businessRequest[budget.OrderRevision](t, router, "POST", businessOrders, confirmation, 201); !reflect.DeepEqual(order, repeated) {
			t.Fatalf("confirmation replay: %+v", repeated)
		}
		proposalRevision := proposalPath + "?revision=" + strconv.FormatInt(issued.Revision, 10)
		frozenProposal := businessRequest[budget.Proposal](t, router, "GET", proposalRevision, nil, 200)
		if !reflect.DeepEqual(issued, frozenProposal) {
			t.Fatalf("original issued proposal changed: %+v", frozenProposal)
		}
		if repeated := businessRequest[budget.OrderRevision](t, router, "POST", quickSales, stockSale, 201); !reflect.DeepEqual(stock, repeated) {
			t.Fatalf("stock sale replay: %+v", repeated)
		}
		for _, stock := range []struct {
			kind   string
			id     uuid.UUID
			onHand int64
		}{
			{"filament", blue, 80000}, {"filament", white, 90000}, {"model", model.ID, 0}, {"model", other.ID, 1},
		} {
			balance := legacyOrderRequest[inventory.Balance](t, router, "GET", "/v2/inventory/balances/"+stock.kind+"/"+stock.id.String(), nil, 200)
			if balance.OnHand != stock.onHand || balance.Reserved != 0 || balance.Available != stock.onHand || balance.Negative {
				t.Fatalf("%s %s inventory: %+v", stock.kind, stock.id, balance)
			}
		}
		report := performRequest(t, router, "GET", "/reports/export?mode=report&period=month&date=2026-09-01&categories=print_jobs,materials", nil)
		if report.Code != 200 {
			t.Fatalf("report: %d %s", report.Code, report.Body)
		}
		summary := reportEntries(t, report.Body.Bytes())["summary.csv"]
		for _, line := range []string{"actual_production_cost,2.82,EUR,actual", "consumed:PLA,20,g,recorded", "consumed:PETG,10,g,recorded"} {
			if !bytes.Contains(summary, []byte(line)) {
				t.Fatalf("missing %q in report: %s", line, summary)
			}
		}
	}
	checkWorkspace(router)

	stopRegressionWorkspace(t, runtime)
	reopened := openRegressionWorkspace(t, path)
	checkWorkspace(reopened.Server.Handler)
	archive := performRequest(t, reopened.Server.Handler, "GET", "/desktop-data/export", nil)
	if archive.Code != 200 {
		t.Fatalf("export: %d %s", archive.Code, archive.Body)
	}
	restored := openRegressionWorkspace(t, filepath.Join(t.TempDir(), "restore.db"))
	result := performMultipartFileRequest(t, restored.Server.Handler, "POST", "/desktop-data/import", "file", "fixture.zip", archive.Body.Bytes())
	if result.Code != 200 {
		t.Fatalf("restore: %d %s", result.Code, result.Body)
	}
	checkWorkspace(restored.Server.Handler)
	badArchive := rewriteBackupSchemaVersion(t, archive.Body.Bytes(), 24)
	if failed := performMultipartFileRequest(t, restored.Server.Handler, "POST", "/desktop-data/import", "file", "fixture.zip", badArchive); failed.Code != 400 {
		t.Fatalf("restore with incompatible cost evidence: %d %s", failed.Code, failed.Body)
	}
	setFixtureBusiness(t, restored.Server.Handler, false)
	businessRequest[apiResponse](t, restored.Server.Handler, "POST", quickSales+"/estimate",
		budget.QuickSaleEstimateRequest{ModelID: model.ID, Quantity: 3, Cost: quickCost}, 409)
	if count := legacyOrderRequest[[]dto.ModelDTO](t, restored.Server.Handler, "GET", "/models", nil, 200); len(count) != 2 {
		t.Fatalf("core Catalogue unavailable with Business disabled: %+v", count)
	}
	setFixtureBusiness(t, restored.Server.Handler, true)
	checkWorkspace(restored.Server.Handler)
}

type regressionFulfilment struct {
	Lines []struct {
		AllocationID uuid.UUID `json:"allocation_id"`
		RunItemID    uuid.UUID `json:"run_item_id"`
		Revision     int64     `json:"revision"`
	} `json:"lines"`
}

func postRegressionFulfilment(t *testing.T, router http.Handler, path string, allocation, reference uuid.UUID, kind string, units int64) inventory.Receipt {
	t.Helper()
	document := businessRequest[regressionFulfilment](t, router, "GET", path, nil, 200)
	for _, line := range document.Lines {
		if line.AllocationID != allocation {
			continue
		}
		command := map[string]any{
			"operation_id": uuid.New(), "allocation_id": allocation, "reference": reference,
			"kind": kind, "reason": "Synthetic fulfilment", "units": units, "expected_revision": line.Revision,
		}
		receipt := businessRequest[inventory.Receipt](t, router, "POST", path, command, 200)
		retry := businessRequest[inventory.Receipt](t, router, "POST", path, command, 200)
		if receipt.OperationID == uuid.Nil || !reflect.DeepEqual(receipt, retry) {
			t.Fatalf("%s retry changed the receipt: %+v / %+v", kind, receipt, retry)
		}
		return receipt
	}
	t.Fatalf("fulfilment is missing allocation %s", allocation)
	return inventory.Receipt{}
}

func TestRuntimeCapturedZeroCostIsAvailable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "zero.db")
	runtime := openRegressionWorkspace(t, path)
	router := runtime.Server.Handler
	printer := configurePrinter(t, router, addTestPrinter(t, router, "Zero-rate fixture", "Fixture"), 0, 0, 0)
	model := legacyOrderRequest[dto.ModelDTO](t, router, "POST", "/models", map[string]any{
		"name": "Zero-cost fixture", "print_time": 60, "material_weight": 0,
	}, 201)
	job, run := recordRegressionRun(t, router, printer.ID, printer.ID, nil, []models.PrintRunItem{
		{ModelID: &model.ID, Planned: 1, Attempted: 1, Accepted: 1},
	}, nil)
	if run.ActualCost == nil || run.ActualCost.Components != (costing.Breakdown{}) {
		t.Fatalf("captured zero should be a known actual cost: %+v", run)
	}
	stopRegressionWorkspace(t, runtime)
	reopened := openRegressionWorkspace(t, path)
	cost := legacyOrderRequest[dto.PrintJobCostDTO](t, reopened.Server.Handler, "GET", "/print-jobs/"+job.String()+"/cost", nil, 200)
	if cost.TotalCents == nil || *cost.TotalCents != 0 || cost.Basis != "actual" || cost.State != "calculated" {
		t.Fatalf("zero cost became unavailable after restart: %+v", cost)
	}
}

func recordRegressionRun(t *testing.T, router http.Handler, planned, actual uuid.UUID, materials []core.PrintJobMaterialInput,
	outcomes []models.PrintRunItem, afterStart func()) (uuid.UUID, core.ProductionRunResponse) {
	t.Helper()
	items := make([]models.PrintRunItem, 0, len(outcomes))
	for _, item := range outcomes {
		items = append(items, models.PrintRunItem{ModelID: item.ModelID, Planned: item.Planned, CostWeight: item.CostWeight})
	}
	input := core.ProductionInput{
		OperationID: uuid.New(), PrinterID: &planned,
		PrintDate: time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC),
		Runs:      []core.ProductionRunInput{{Status: "planned", Items: items}},
	}
	job := legacyOrderRequest[core.ProductionResponse](t, router, "POST", productionJobs, input, 201)
	if len(job.Runs) != 1 || len(job.Runs[0].Items) != len(outcomes) {
		t.Fatalf("planned run or items missing: %+v", job)
	}
	path := productionJobs + "/" + job.ID.String()
	run := &input.Runs[0]
	run.ID, run.Items, run.Status = &job.Runs[0].ID, job.Runs[0].Items, "in_progress"
	input.OperationID, input.ExpectedRevision, input.ActualPrinterID = uuid.New(), job.Revision, &actual
	started := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	if len(started.Runs) != 1 || started.Runs[0].ActualCost != nil || started.Runs[0].Cost == nil || started.Runs[0].Cost.PrinterID != actual {
		t.Fatalf("in-progress cost: %+v", started)
	}
	if afterStart != nil {
		afterStart()
	}
	input.OperationID, input.ExpectedRevision, input.ActualPrinterID = uuid.New(), started.Revision, nil
	run.Status, run.PrintTimeMinutes, run.LaborHours = "completed", new(int(60)), 0.5
	run.LaborRecorded, run.MaterialsComplete, run.Materials = true, true, materials
	for i := range run.Items {
		for _, item := range outcomes {
			if *run.Items[i].ModelID == *item.ModelID {
				run.Items[i].Attempted, run.Items[i].Accepted, run.Items[i].Rejected = item.Attempted, item.Accepted, item.Rejected
			}
		}
	}
	complete := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200)
	if len(complete.Runs) != 1 || len(complete.Runs[0].Items) != len(outcomes) {
		t.Fatalf("completed run or items missing: %+v", complete)
	}
	if repeated := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", path, input, 200); !reflect.DeepEqual(complete, repeated) {
		t.Fatalf("production replay: %+v", repeated)
	}
	return job.ID, complete.Runs[0]
}
