package handlers_test

import (
	"github.com/GabrielAlmd/maker-track-studio/apps/api/desktopruntime"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/google/uuid"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func TestRuntimeUpgradesV101WithoutInventingStockOrRepricing(t *testing.T) {
	const (
		filamentID = "baf018b1-41d9-4cfe-b7c0-000000000001"
		purchaseID = "baf018b1-41d9-4cfe-b7c0-000000000002"
		modelID    = "baf018b1-41d9-4cfe-b7c0-000000000003"
		jobID      = "baf018b1-41d9-4cfe-b7c0-000000000004"
		orderID    = "baf018b1-41d9-4cfe-b7c0-000000000005"
		lineID     = "baf018b1-41d9-4cfe-b7c0-000000000006"
		usageID    = "baf018b1-41d9-4cfe-b7c0-000000000007"
	)
	path := filepath.Join(t.TempDir(), "legacy.db")
	seedV101Workspace(t, path)
	var runID, itemID uuid.UUID
	check := func(t *testing.T, router http.Handler) {
		t.Helper()
		model := legacyOrderRequest[dto.ModelDTO](t, router, "GET", "/models/"+modelID, nil, 200)
		if model.ID.String() != modelID || model.MaterialWeight != 10 || model.PrintTime != 60 || len(model.MaterialRequirements) != 0 {
			t.Fatalf("legacy model defaults or unknown split changed: %+v", model)
		}
		purchase := legacyOrderRequest[dto.FilamentPurchaseDTO](t, router, "GET", "/filament-purchases/"+purchaseID, nil, 200)
		if purchase.ID.String() != purchaseID || purchase.FilamentID.String() != filamentID || purchase.Amount != 1 || purchase.Price != 20 {
			t.Fatalf("legacy purchase changed: %+v", purchase)
		}
		job := legacyOrderRequest[dto.PrintJobDTO](t, router, "GET", "/print-jobs/"+jobID, nil, 200)
		if job.ID.String() != jobID || job.PrinterID != nil || job.ActualPrinterID != nil ||
			job.PrintTimeMinutes == nil || *job.PrintTimeMinutes != 0 || job.UnitsPrinted != 3 {
			t.Fatalf("legacy job inputs changed: %+v", job)
		}
		production := legacyOrderRequest[core.ProductionResponse](t, router, "GET", productionJobs+"/"+jobID, nil, 200)
		if len(production.Runs) != 1 {
			t.Fatalf("legacy run was lost or duplicated: %+v", production)
		}
		run := production.Runs[0]
		if run.Provenance != "legacy_unverified" || run.Cost != nil || run.ActualCost != nil ||
			len(run.Items) != 1 || len(run.Materials) != 1 {
			t.Fatalf("legacy run evidence changed: %+v", run)
		}
		item, material := run.Items[0], run.Materials[0]
		if item.ModelID == nil || item.ModelID.String() != modelID || item.LegacyReportedUnits != 3 || item.Accepted != 0 ||
			material.ID == nil || material.ID.String() != usageID || material.FilamentID.String() != filamentID || material.WeightUsed != 30 {
			t.Fatalf("legacy item or measurement changed: item=%+v material=%+v", item, material)
		}
		if runID == uuid.Nil {
			runID, itemID = run.ID, item.ID
		}
		if run.ID != runID || item.ID != itemID || item.ID == uuid.Nil {
			t.Fatalf("legacy run/item identity changed: run=%s item=%s", run.ID, item.ID)
		}
		order := getSalesOrderDTO(t, router, uuid.MustParse(orderID))
		if len(order.Items) != 1 || order.Items[0].ID.String() != lineID || order.Items[0].UnitPriceCents != 250 ||
			order.FulfilmentStatus != "completed" || order.PaymentStatus != "paid" {
			t.Fatalf("legacy order terms changed: %+v", order)
		}
		cost := order.Profitability
		if cost.RevenueCents != 750 || cost.ProductionCostCents == nil || *cost.ProductionCostCents != 60 ||
			cost.TotalCostCents == nil || *cost.TotalCostCents != 60 || cost.NetProfitCents == nil || *cost.NetProfitCents != 690 ||
			cost.Margin.Percent == nil || *cost.Margin.Percent != 92 {
			t.Fatalf("legacy frozen profitability changed: %+v", cost)
		}
		for _, path := range []string{"model/" + modelID, "filament/" + filamentID} {
			balance := legacyOrderRequest[inventory.Balance](t, router, "GET", "/v2/inventory/balances/"+path, nil, 200)
			if balance != (inventory.Balance{}) {
				t.Fatalf("%s gained stock or verification from historical rows: %+v", path, balance)
			}
		}
	}

	original := openRegressionWorkspace(t, path)
	t.Run("upgrade", func(t *testing.T) { check(t, original.Server.Handler) })
	stopRegressionWorkspace(t, original)
	reopened := openRegressionWorkspace(t, path)
	t.Run("restart", func(t *testing.T) { check(t, reopened.Server.Handler) })
	archive := performRequest(t, reopened.Server.Handler, "GET", "/desktop-data/export", nil)
	if archive.Code != 200 {
		t.Fatalf("export migrated workspace: %d %s", archive.Code, archive.Body)
	}
	restored := openRegressionWorkspace(t, filepath.Join(t.TempDir(), "legacy-restore.db"))
	imported := performMultipartFileRequest(t, restored.Server.Handler, "POST", "/desktop-data/import", "file", "legacy.zip", archive.Body.Bytes())
	if imported.Code != 200 {
		t.Fatalf("restore migrated workspace: %d %s", imported.Code, imported.Body)
	}
	t.Run("restored", func(t *testing.T) { check(t, restored.Server.Handler) })
}

// SQLite cannot create the new production table when a conflicting view is
// present. Preserve the failed workspace and verify restoration separately.
func TestFailedUpgradeKeepsRecoveryWorkspaceSeparate(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	seedV101Workspace(t, path)
	db, err := gorm.Open(sqlite.Open(path), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err = db.Exec("CREATE VIEW print_runs AS SELECT 1 AS id").Error; err != nil {
		t.Fatal(err)
	}
	pool, _ := db.DB()
	pool.Close()
	runtime, err := desktopruntime.New(desktopruntime.Config{SQLitePath: path})
	if err == nil {
		runtime.Shutdown(t.Context())
		t.Fatal("failed migration reported ready")
	}
	recovered := filepath.Join(t.TempDir(), "recovered.db")
	seedV101Workspace(t, recovered)
	valid := openRegressionWorkspace(t, recovered)
	order := getSalesOrderDTO(t, valid.Server.Handler, uuid.MustParse("baf018b1-41d9-4cfe-b7c0-000000000005"))
	if order.Profitability.NetProfitCents == nil || *order.Profitability.NetProfitCents != 690 {
		t.Fatal("lost financial snapshot")
	}
	if _, err = os.Stat(path); err != nil {
		t.Fatal("failed workspace removed")
	}
}

func seedV101Workspace(t *testing.T, path string) {
	t.Helper()
	source, err := os.ReadFile("testdata/arc11-v1.0.1.sql")
	if err != nil {
		t.Fatal(err)
	}
	db, err := gorm.Open(sqlite.Open(path), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			t.Error(err)
		}
	}()
	// The only SQL executed here is the committed, synthetic schema dump.
	if err := db.Transaction(func(tx *gorm.DB) error { return tx.Exec(string(source)).Error }); err != nil {
		t.Fatal(err)
	}
}
