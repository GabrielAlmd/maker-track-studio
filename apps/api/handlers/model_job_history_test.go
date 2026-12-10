package handlers_test

import (
	"net/url"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
)

func TestModelJobHistory(t *testing.T) {
	router, db, printer := setupTestRouterWithDefaultPrinter(t)
	printer = configurePrinter(t, router, printer, 0.20, 0.08, 15)
	createModel := func(name string) uuid.UUID {
		return requestModel(t, router, "POST", "/models", map[string]any{
			"name": "History " + name, "print_time": 30, "material_weight": 10,
		}, 201).ID
	}
	anchor, bracket, unused := createModel("Anchor"), createModel("Bracket"), createModel("Unused")
	filament := legacyOrderRequest[models.Filament](t, router, "POST", "/filaments", map[string]any{
		"brand": "History Workshop", "type": "PLA", "color": "Slate", "avg_price": 20,
	}, 201)
	legacy := legacyOrderRequest[dto.PrintJobDTO](t, router, "POST", "/print-jobs", map[string]any{
		"model_id": anchor, "printer_id": printer.ID, "print_date": "2026-09-10T12:00:00Z",
		"units_printed": 1, "labor_hours": 0.5, "print_time_minutes": 60,
	}, 201).ID
	single := legacyOrderRequest[core.ProductionResponse](t, router, "POST", productionJobs, core.ProductionInput{
		OperationID: uuid.New(), PrinterID: &printer.ID,
		PrintDate: time.Date(2026, 9, 20, 12, 0, 0, 0, time.UTC),
		Runs:      []core.ProductionRunInput{{Status: "planned", Items: []models.PrintRunItem{{ModelID: &bracket, Planned: 1}}}},
	}, 201).ID
	anchorItem := models.PrintRunItem{ModelID: &anchor, Planned: 2, Attempted: 2, Accepted: 2, CostWeight: 1}
	bracketItem := models.PrintRunItem{ModelID: &bracket, Planned: 1, Attempted: 1, Accepted: 1, CostWeight: 1}
	mixed, completed := recordRegressionRun(t, router, printer.ID, printer.ID,
		[]core.PrintJobMaterialInput{{FilamentID: filament.ID, WeightUsed: 15, MeasurementState: "verified"}},
		[]models.PrintRunItem{anchorItem, anchorItem, bracketItem}, nil)
	if completed.ActualCost == nil || len(completed.Items) != 3 {
		t.Fatalf("fixture requires captured cost and three distinct run items: %+v", completed)
	}

	snapshot := func() []string {
		var out []string
		for _, path := range []string{
			productionJobs + "/" + single.String(), productionJobs + "/" + mixed.String(),
			"/print-jobs/" + legacy.String() + "/cost",
			"/print-jobs/" + mixed.String() + "/cost",
			"/v2/inventory/balances/filament/" + filament.ID.String(),
			"/v2/inventory/balances/model/" + anchor.String(),
		} {
			response := performRequest(t, router, "GET", path, nil)
			if response.Code != 200 {
				t.Fatalf("snapshot %s: %d %s", path, response.Code, response.Body)
			}
			out = append(out, response.Body.String())
		}
		return out
	}
	before := snapshot()
	all := legacyOrderRequest[[]dto.PrintJobDTO](t, router, "GET", "/print-jobs", nil, 200)
	if len(all) != 3 {
		t.Fatalf("unfiltered job count = %d, want 3", len(all))
	}
	tiedSort := []uuid.UUID{anchor, bracket}
	slices.SortFunc(tiedSort, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
	for _, tc := range []struct {
		query string
		want  []uuid.UUID
		total int64
	}{
		{"model_id=" + anchor.String(), []uuid.UUID{legacy, mixed}, 2},
		{"model_id=" + bracket.String(), []uuid.UUID{mixed, single}, 2},
		{"model_id=" + unused.String(), nil, 0},
		{"search=" + url.QueryEscape(" HISTORY Bracket "), []uuid.UUID{mixed, single}, 2},
		{"search=Anchor", []uuid.UUID{legacy, mixed}, 2},
		{"search=Slate", []uuid.UUID{mixed}, 1},
		{"search=Unused", nil, 0},
		{"model_id=" + bracket.String() + "&search=Anchor&printer_id=" + printer.ID.String(), []uuid.UUID{mixed}, 1},
		{"model_id=" + anchor.String() + "&date_from=2026-09-11&date_to=2026-09-15", []uuid.UUID{mixed}, 1},
		{"model_id=" + bracket.String() + "&direction=desc&pageSize=1&page=1", []uuid.UUID{single}, 2},
		{"model_id=" + bracket.String() + "&direction=desc&pageSize=1&page=2", []uuid.UUID{mixed}, 2},
		{"model_id=" + bracket.String() + "&direction=desc&pageSize=1&page=3", nil, 2},
		{"legacy_model_id=" + anchor.String() + "&direction=desc&pageSize=1&page=1", []uuid.UUID{legacy}, 1},
		{"legacy_model_id=" + anchor.String() + "&direction=desc&pageSize=1&page=2", nil, 1},
		{"legacy_model_id=" + bracket.String(), nil, 0},
	} {
		t.Run("jobs/"+tc.query, func(t *testing.T) {
			page := legacyOrderRequest[core.PageResponse[dto.PrintJobDTO]](t, router, "GET", "/print-jobs?"+tc.query, nil, 200)
			var ids []uuid.UUID
			for _, job := range page.Items {
				ids = append(ids, job.ID)
			}
			if !slices.Equal(ids, tc.want) || page.Total != tc.total {
				t.Errorf("job IDs and total = %v, %d; want %v, %d", ids, page.Total, tc.want, tc.total)
			}
		})
	}
	legacyOrderRequest[map[string]string](t, router, "GET", "/print-jobs?legacy_model_id=invalid", nil, 400)

	wantJobs := map[uuid.UUID][]uuid.UUID{anchor: {legacy, mixed}, bracket: {mixed, single}, unused: nil}
	checkUsage := func(t *testing.T, model dto.ModelDTO) {
		t.Helper()
		var ids []uuid.UUID
		for _, job := range model.PrintJobs {
			ids = append(ids, job.ID)
			if job.ID != legacy && job.ModelID != nil {
				t.Errorf("v2 job %s exposes a singular model ID", job.ID)
			}
		}
		want := wantJobs[model.ID]
		if model.PrintJobCount != len(want) || len(ids) != len(want) {
			t.Errorf("model %s: count %d and job IDs %v; want %v", model.Name, model.PrintJobCount, ids, want)
		}
		for _, id := range want {
			if !slices.Contains(ids, id) {
				t.Errorf("model %s: job IDs %v missing %s", model.Name, ids, id)
			}
		}
	}
	for _, tc := range []struct {
		query string
		want  []uuid.UUID
		total int64
	}{
		{"print_jobs=has", []uuid.UUID{anchor, bracket}, 2},
		{"print_jobs=none", []uuid.UUID{unused}, 1},
		{"print_jobs=has&search=History&multicolor=false&pageSize=1&page=2", []uuid.UUID{bracket}, 2},
		{"print_jobs=has&sort=print_time&pageSize=1&page=1", tiedSort[:1], 2},
		{"print_jobs=has&sort=print_time&pageSize=1&page=2", tiedSort[1:], 2},
		{"print_jobs=none&search=Bracket", nil, 0},
	} {
		t.Run("models/"+tc.query, func(t *testing.T) {
			page := legacyOrderRequest[core.PageResponse[dto.ModelDTO]](t, router, "GET", "/models?"+tc.query, nil, 200)
			var ids []uuid.UUID
			for _, model := range page.Items {
				ids = append(ids, model.ID)
				checkUsage(t, model)
			}
			if !slices.Equal(ids, tc.want) || page.Total != tc.total {
				t.Errorf("model IDs and total = %v, %d; want %v, %d", ids, page.Total, tc.want, tc.total)
			}
		})
	}
	for _, model := range legacyOrderRequest[[]dto.ModelDTO](t, router, "GET", "/models", nil, 200) {
		checkUsage(t, model)
	}
	for _, id := range []uuid.UUID{anchor, bracket, unused} {
		checkUsage(t, requestModel(t, router, "GET", "/models/"+id.String(), nil, 200))
	}
	var v2Jobs []models.PrintJob
	if err := db.Where("id IN ?", []uuid.UUID{single, mixed}).Find(&v2Jobs).Error; err != nil {
		t.Fatal(err)
	}
	if len(v2Jobs) != 2 {
		t.Fatalf("stored v2 job count = %d, want 2", len(v2Jobs))
	}
	for _, job := range v2Jobs {
		if job.ModelID != nil || job.WorkflowVersion != 2 {
			t.Errorf("stored v2 job changed: %+v", job)
		}
	}
	if after := snapshot(); !reflect.DeepEqual(before, after) {
		t.Error("history queries changed production state, IDs, captured cost or inventory")
	}

	t.Run("legacy picker excludes v2 with a retained legacy link", func(t *testing.T) {
		if err := db.Model(&models.PrintJob{}).Where("id = ?", mixed).
			UpdateColumn("model_id", anchor).Error; err != nil {
			t.Fatal(err)
		}
		filter := "/print-jobs?legacy_model_id=" + anchor.String()
		page := legacyOrderRequest[core.PageResponse[dto.PrintJobDTO]](t, router, "GET", filter, nil, 200)
		if page.Total != 1 || len(page.Items) != 1 || page.Items[0].ID != legacy {
			t.Fatalf("legacy picker should return only the legacy job, got %+v", page)
		}
		checkUsage(t, requestModel(t, router, "GET", "/models/"+anchor.String(), nil, 200))
	})
}
