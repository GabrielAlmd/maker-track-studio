package handlers_test

import (
	"context"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/desktopruntime"
	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	salesdto "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/api"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type productionHandoff struct {
	OrderID     uuid.UUID           `json:"order_id"`
	LineID      uuid.UUID           `json:"line_id"`
	ModelID     uuid.UUID           `json:"model_id"`
	Revision    int64               `json:"revision"`
	UnitsToPlan int64               `json:"units_to_plan"`
	Assumptions *budget.Assumptions `json:"assumptions"`
}

type handoffRequest struct {
	ExpectedRevision int64                `json:"expected_revision"`
	Production       core.ProductionInput `json:"production"`
}

func handoffRun(model uuid.UUID, planned int64, perUnit int, filament uuid.UUID) core.ProductionRunInput {
	total := int(planned) * perUnit
	grams := float64(12 * planned)
	return core.ProductionRunInput{
		Status: "planned", EstimatedTimeBasis: "model", EstimatedTimeMinutes: &total,
		Items: []models.PrintRunItem{{ModelID: &model, Planned: planned, ModelMinutesPerUnit: &perUnit}},
		Materials: []core.PrintJobMaterialInput{{
			FilamentID: filament, WeightUsed: grams, EstimatedWeightG: &grams, WasteWeightG: new(float64(0)),
			MeasurementState: "estimated", ModelEstimateSources: &[]models.ModelMaterialEstimate{{
				ModelID: model, GramsPerUnit: 12, WastePerUnit: new(float64(0)),
			}},
		}},
	}
}

func TestConfirmedProposalProductionHandoffSplitsRetriesAndRestores(t *testing.T) {
	router, db, printer := setupTestRouterWithDefaultPrinter(t)
	seedKnownGlobalMachineAndWasteRates(t, db)
	otherPrinter := addTestPrinter(t, router, "Second physical printer", "P1S")
	filament := models.Filament{Brand: "Synthetic", Type: "PLA", Color: "Blue", AvgPrice: 50}
	if err := db.Create(&filament).Error; err != nil {
		t.Fatal(err)
	}
	_, product, other := createSalesOrderReferences(t, db)
	proposal, baseline := seedProposal(t, router, product.ID, other.ID)
	assumptions := budget.Assumptions{
		PrinterID: &printer.ID, PrintTimeMinutes: 17,
		Materials: []budget.MaterialInput{{FilamentID: filament.ID, WeightG: 12, WasteG: new(float64(0))}},
	}
	items := []budget.ItemInput{baseline.Items[0].ItemInput, baseline.Items[1].ItemInput}
	items[0].Assumptions, items[0].Quantity = assumptions, 4
	budgetPath := businessBudgets + "/" + baseline.ID.String()
	change := budget.BudgetCommand{
		Command: budget.Command{OperationID: uuid.New(), ExpectedRevision: 1}, Header: baseline.Header, Items: items,
	}
	frozen := businessRequest[budget.Record](t, router, "PUT", budgetPath, change, 200)
	proposal.BudgetRevision = frozen.Revision
	proposal.Lines[0].Price = budget.PriceSelection{Mode: "manual", Value: new(int64(1200))}
	draft := businessRequest[budget.Proposal](t, router, "POST", businessProposals, proposal, 201)
	issued := businessRequest[budget.Proposal](t, router, "POST", businessProposals+"/"+draft.ID.String()+"/issue",
		budget.Command{OperationID: uuid.New(), ExpectedRevision: 1}, 200)

	// Later estimates and catalogue edits do not change the accepted handoff.
	change.OperationID, change.ExpectedRevision = uuid.New(), frozen.Revision
	change.Items[0].Assumptions.PrintTimeMinutes = 99
	businessRequest[budget.Record](t, router, "PUT", budgetPath, change, 200)
	if err := db.Model(&product).Update("print_time", 55).Error; err != nil {
		t.Fatal(err)
	}
	accepted := businessRequest[budget.OrderRevision](t, router, "POST", businessOrders, budget.ConfirmationCommand{
		Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision,
	}, 201)
	order := getSalesOrderDTO(t, router, accepted.ID)
	var line uuid.UUID
	for _, item := range order.Items {
		if item.ModelID != nil && *item.ModelID == product.ID {
			line = item.ID
		}
	}
	root := businessOrders + "/" + accepted.ID.String()
	path := root + "/production"
	linePath := path + "/lines/" + line.String()
	finance := businessRequest[budget.FinanceSummary](t, router, "GET", root+"/finance", nil, 200)
	handoff := businessRequest[productionHandoff](t, router, "GET", linePath+"/plan", nil, 200)
	if handoff.OrderID != order.ID || handoff.LineID != line || handoff.ModelID != product.ID ||
		handoff.Revision != 0 || handoff.UnitsToPlan != 4 || !reflect.DeepEqual(handoff.Assumptions, &assumptions) {
		t.Fatalf("wrong confirmed source: %+v, %+v", handoff, handoff.Assumptions)
	}

	input := handoffRequest{Production: core.ProductionInput{
		OperationID: uuid.New(), PrinterID: &printer.ID, PrintDate: time.Now().UTC(),
		Runs: []core.ProductionRunInput{handoffRun(product.ID, 1, 17, filament.ID), handoffRun(product.ID, 2, 17, filament.ID)},
	}}
	over := input
	over.Production.Runs = []core.ProductionRunInput{handoffRun(product.ID, 5, 17, filament.ID)}
	businessRequest[apiResponse](t, router, "POST", linePath+"/jobs", over, 409)
	wrong := input
	wrong.Production.Runs = []core.ProductionRunInput{handoffRun(other.ID, 1, 17, filament.ID)}
	businessRequest[apiResponse](t, router, "POST", linePath+"/jobs", wrong, 409)
	businessRequest[apiResponse](t, router, "GET", path+"/lines/"+uuid.NewString()+"/plan", nil, 404)

	// Force a link write to fail after the job and runs are written.
	if err := db.Exec(`CREATE TRIGGER reject_handoff BEFORE INSERT ON sales_production_plans
		BEGIN SELECT RAISE(ABORT, 'injected'); END`).Error; err != nil {
		t.Fatal(err)
	}
	businessRequest[apiResponse](t, router, "POST", linePath+"/jobs", input, 500)
	for _, table := range []any{&models.PrintJob{}, &models.PrintRun{}, &models.ProductionOperation{}, &storage.SalesProductionPlan{}, &inventory.Movement{}} {
		var count int64
		if err := db.Model(table).Count(&count).Error; err != nil || count != 0 {
			t.Fatalf("failed plan left %d %T records: %v", count, table, err)
		}
	}
	if err := db.Exec("DROP TRIGGER reject_handoff").Error; err != nil {
		t.Fatal(err)
	}

	first := businessRequest[core.ProductionResponse](t, router, "POST", linePath+"/jobs", input, 201)
	if len(first.Runs) != 2 || *first.PrinterID != printer.ID {
		t.Fatal(first)
	}
	if replay := businessRequest[core.ProductionResponse](t, router, "POST", linePath+"/jobs", input, 201); !reflect.DeepEqual(first, replay) {
		t.Fatal("retry created different production")
	}
	businessRequest[apiResponse](t, router, "POST", linePath+"/jobs", over, 409)
	plan := businessRequest[salesdto.OrderProduction](t, router, "GET", path, nil, 200)
	planned := productionLine(t, plan, line)
	if plan.Revision != 1 || planned.UnitsToPlan != 1 || planned.UnitsPlanned != 3 ||
		planned.UnitsOutstanding != 4 || planned.UnitsAccepted != 0 || planned.UnitsAllocated != 0 {
		t.Fatalf("plans changed physical demand coverage: %+v", planned)
	}
	secondInput := handoffRequest{ExpectedRevision: 1, Production: core.ProductionInput{
		OperationID: uuid.New(), PrinterID: &otherPrinter.ID, PrintDate: input.Production.PrintDate,
		Runs: []core.ProductionRunInput{handoffRun(product.ID, 1, 17, filament.ID)},
	}}
	stale := secondInput
	stale.ExpectedRevision = 0
	businessRequest[apiResponse](t, router, "POST", linePath+"/jobs", stale, 409)
	second := businessRequest[core.ProductionResponse](t, router, "POST", linePath+"/jobs", secondInput, 201)
	if second.ID == first.ID || *second.PrinterID != otherPrinter.ID {
		t.Fatal("the second machine must have its own job", second)
	}
	businessRequest[apiResponse](t, router, "GET", linePath+"/plan", nil, 409)
	var movements int64
	if err := db.Model(&inventory.Movement{}).Count(&movements).Error; err != nil || movements != 0 {
		t.Fatalf("planning posted stock: %d %v", movements, err)
	}

	// Confirm the actual machine when starting, then record only one accepted
	// piece from the two-piece plate. Another planned plate remains pending.
	execution := core.ProductionInput{OperationID: uuid.New(), ExpectedRevision: first.Revision,
		PrinterID: first.PrinterID, ActualPrinterID: &otherPrinter.ID, PrintDate: input.Production.PrintDate}
	var measuredIndex int
	for i, run := range first.Runs {
		status := run.Status
		if run.Items[0].Planned == 2 {
			status, measuredIndex = "in_progress", i
		}
		execution.Runs = append(execution.Runs, core.ProductionRunInput{
			ID: &run.ID, Status: status, Items: slices.Clone(run.Items), EstimatedTimeBasis: run.EstimatedTimeBasis,
			EstimatedTimeMinutes: run.EstimatedTimeMinutes, Materials: run.Materials,
		})
	}
	jobPath := productionJobs + "/" + first.ID.String()
	started := legacyOrderRequest[core.ProductionResponse](t, router, "PUT", jobPath, execution, 200)
	if cost := started.Runs[measuredIndex].Cost; cost == nil || cost.PrinterID != otherPrinter.ID {
		t.Fatalf("actual printer was not captured: %+v", cost)
	}
	execution.OperationID, execution.ExpectedRevision, execution.ActualPrinterID = uuid.New(), started.Revision, nil
	measured := &execution.Runs[measuredIndex]
	measured.Status, measured.PrintTimeMinutes = "completed", new(25)
	measured.Items[0].Attempted, measured.Items[0].Accepted, measured.Items[0].Rejected = 2, 1, 1
	legacyOrderRequest[core.ProductionResponse](t, router, "PUT", jobPath, execution, 200)
	source := measured.Items[0].ID
	if balance, err := inventory.OutputAvailability(db, product.ID, source); err != nil || balance.OnHand != 1 || balance.Reserved != 0 {
		t.Fatalf("completed output must be physically measured and unreserved: %+v %v", balance, err)
	}
	plan = businessRequest[salesdto.OrderProduction](t, router, "GET", path, nil, 200)
	if progress := productionLine(t, plan, line); progress.UnitsAccepted != 0 || progress.UnitsOutstanding != 4 || progress.UnitsToPlan != 2 {
		t.Fatalf("accepted supply was credited before allocation: %+v", progress)
	}
	var links []salesdto.OrderProductionLinkInput
	for _, link := range productionLine(t, plan, line).Links {
		input := link.OrderProductionLinkInput
		if input.PrintRunItemID == source {
			input.UnitsAllocated = 1
		}
		links = append(links, input)
	}
	allocated := businessRequest[salesdto.OrderProduction](t, router, "PUT", path, productionChange(plan.Revision, links...), 200)
	if progress := productionLine(t, allocated, line); progress.UnitsAccepted != 1 || progress.UnitsOutstanding != 3 || progress.UnitsToPlan != 1 {
		t.Fatalf("allocation did not credit only accepted output: %+v", progress)
	}
	if current := businessRequest[budget.FinanceSummary](t, router, "GET", root+"/finance", nil, 200); current.Payable != finance.Payable {
		t.Fatal("production changed the accepted payable", current.Payable, finance.Payable)
	}

	config := desktopruntime.Config{SQLitePath: filepath.Join(t.TempDir(), "handoff.db")}
	open := func() *desktopruntime.Runtime {
		t.Helper()
		runtime, err := desktopruntime.New(config)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if err := runtime.Shutdown(context.Background()); err != nil {
				t.Error(err)
			}
		})
		return runtime
	}
	runtime := open()
	target := runtime.Server.Handler.(*gin.Engine)
	archive := performRequest(t, router, "GET", "/desktop-data/export", nil)
	restored := performMultipartFileRequest(t, target, "POST", "/desktop-data/import", "file", "synthetic.zip", archive.Body.Bytes())
	if archive.Code != 200 || restored.Code != 200 {
		t.Fatalf("handoff backup: %d %d %s", archive.Code, restored.Code, restored.Body)
	}
	if err := runtime.Shutdown(context.Background()); err != nil {
		t.Fatal(err)
	}
	target = open().Server.Handler.(*gin.Engine)
	if replay := businessRequest[core.ProductionResponse](t, target, "POST", linePath+"/jobs", input, 201); !reflect.DeepEqual(first, replay) {
		t.Fatal("restored operation did not recover the original result")
	}
	if saved := businessRequest[salesdto.OrderProduction](t, target, "GET", path, nil, 200); !reflect.DeepEqual(allocated, saved) {
		t.Fatal("restore changed production links", saved)
	}
}
