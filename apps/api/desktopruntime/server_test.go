package desktopruntime

import (
	"path/filepath"
	"testing"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func TestInitDBSQLiteSeedsDefaultsAndSupportsUUIDInserts(t *testing.T) {
	t.Setenv("SQLITE_PATH", filepath.Join(t.TempDir(), "app.db"))

	db, err := initSQLiteDB()
	if err != nil {
		t.Fatalf("failed to init sqlite db: %v", err)
	}

	expectedKeys := []string{
		models.AppFeaturesConfigKey,
		"electricity_cost_kwh",
		"printer_wear_cost_hour",
		"labor_cost_hour",
		"filament_waste_factor",
	}

	for _, key := range expectedKeys {
		var count int64
		if err := db.Model(&models.AppConfig{}).Where("key = ?", key).Count(&count).Error; err != nil {
			t.Fatalf("failed to query app_config key %s: %v", key, err)
		}
		if count != 1 {
			t.Fatalf("expected app_config key %s to be seeded exactly once, got %d", key, count)
		}
	}
	var features models.AppConfig
	if err := db.First(&features, "key = ?", models.AppFeaturesConfigKey).Error; err != nil {
		t.Fatal(err)
	}
	if features.Value != `{"sales_orders":false}` || features.Type != "json" {
		t.Fatalf("unexpected default feature config: %#v", features)
	}

	filament := models.Filament{
		Brand:          "Desktop",
		Type:           "PLA",
		Color:          "White",
		AvgPrice:       20.0,
		PersonalScore:  4,
		TimesUsed:      0,
		TimesPurchased: 0,
	}

	if err := db.Create(&filament).Error; err != nil {
		t.Fatalf("failed to create filament in sqlite db: %v", err)
	}

	if filament.ID == uuid.Nil {
		t.Fatal("expected filament UUID to be generated before insert")
	}
}

func TestInventoryUpgradeFromVersionTwoOnRepeatedStartup(t *testing.T) {
	t.Setenv("SQLITE_PATH", filepath.Join(t.TempDir(), "inventory.db"))
	db, err := initSQLiteDB()
	if err != nil {
		t.Fatal(err)
	}
	f := models.Filament{TimesPurchased: 10}
	if err := db.Create(&f).Error; err != nil {
		t.Fatal(err)
	}
	for _, column := range []string{"counted_quantity", "expected_revision", "units", "reference"} {
		if err := db.Migrator().DropColumn(&inventory.Movement{}, column); err != nil {
			t.Fatal(err)
		}
	}
	for _, column := range []string{"warnings_disabled", "archived"} {
		if err := db.Migrator().DropColumn(&models.Filament{}, column); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Exec("UPDATE module_versions SET version = 2 WHERE id = 'core_inventory'").Error; err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		conn, err := db.DB()
		if err != nil {
			t.Fatal(err)
		}
		if err := conn.Close(); err != nil {
			t.Fatal(err)
		}
		db, err = initSQLiteDB()
		if err != nil {
			t.Fatal(err)
		}
		var restored models.Filament
		if err := db.First(&restored, "id = ?", f.ID).Error; err != nil || restored.Archived || restored.WarningsDisabled || restored.TimesPurchased != 10 {
			t.Fatal(restored, err)
		}
		var version int
		if err := db.Raw("SELECT version FROM module_versions WHERE id = 'core_inventory'").Scan(&version).Error; err != nil || version != 5 {
			t.Fatal(version, err)
		}
		b, err := inventory.Availability(db, "filament", f.ID)
		if err != nil || b != (inventory.Balance{}) {
			t.Fatal(b, err)
		}
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	if err := conn.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestProductionEstimateUpgradeIsAdditiveAndRepeatable(t *testing.T) {
	t.Setenv("SQLITE_PATH", filepath.Join(t.TempDir(), "estimates.db"))
	db, err := initSQLiteDB()
	if err != nil {
		t.Fatal(err)
	}
	job := models.PrintJob{WorkflowVersion: 2, Revision: 1, UnitsPrinted: 0}
	if err = db.Create(&job).Error; err != nil {
		t.Fatal(err)
	}
	run := models.PrintRun{PrintJobID: job.ID, Status: "planned", Provenance: "verified", Revision: 1}
	if err = db.Create(&run).Error; err != nil {
		t.Fatal(err)
	}
	for _, column := range []string{"estimated_time_minutes", "estimated_time_basis", "source_label"} {
		if err = db.Migrator().DropColumn(&models.PrintRun{}, column); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 2; i++ {
		conn, e := db.DB()
		if e != nil {
			t.Fatal(e)
		}
		if e = conn.Close(); e != nil {
			t.Fatal(e)
		}
		db, err = initSQLiteDB()
		if err != nil {
			t.Fatal(err)
		}
		var stored models.PrintRun
		if err = db.First(&stored, "id = ?", run.ID).Error; err != nil {
			t.Fatal(err)
		}
		if i == 0 && (stored.EstimatedTimeMinutes != nil || stored.EstimatedTimeBasis != "" || stored.SourceLabel != "") {
			t.Fatal("upgrade fabricated estimate provenance")
		}
		if i == 1 && (stored.EstimatedTimeMinutes == nil || *stored.EstimatedTimeMinutes != 17 ||
			stored.EstimatedTimeBasis != "slicer" || stored.SourceLabel != "synthetic-plate.gcode") {
			t.Fatal("repeated startup lost estimate provenance")
		}
		if err = db.Model(&stored).Updates(map[string]any{
			"estimated_time_minutes": 17, "estimated_time_basis": "slicer", "source_label": "synthetic-plate.gcode",
		}).Error; err != nil {
			t.Fatal(err)
		}
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	if err = conn.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestPausedFilamentSurvivesRestart(t *testing.T) {
	t.Setenv("SQLITE_PATH", filepath.Join(t.TempDir(), "lifecycle.db"))
	db, err := initSQLiteDB()
	if err != nil {
		t.Fatal(err)
	}
	f := models.Filament{Archived: true, WarningsDisabled: true}
	if err := db.Create(&f).Error; err != nil {
		t.Fatal(err)
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		_, err := inventory.Post(tx, inventory.Posting{OperationID: uuid.New(), SourceID: uuid.New(), ItemType: "filament", ItemID: f.ID, Kind: "tracking_paused", Reason: "shelf unused", Actor: "operator"})
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	pool, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	if err := pool.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = initSQLiteDB()
	if err != nil {
		t.Fatal(err)
	}
	pool, err = db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var stored models.Filament
	if err := db.First(&stored, "id = ?", f.ID).Error; err != nil || !stored.Archived || !stored.WarningsDisabled {
		t.Fatal(stored, err)
	}
	b, err := inventory.Availability(db, "filament", f.ID)
	if err != nil || !b.TrackingPaused || b.Verified {
		t.Fatal(b, err)
	}
}

func TestDraftScopePersistsAcrossSQLiteRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "draft-scope.db")
	read := func(path string) string {
		t.Helper()
		t.Setenv("SQLITE_PATH", path)
		db, err := initSQLiteDB()
		if err != nil {
			t.Fatal(err)
		}
		sqlDB, err := db.DB()
		if err != nil {
			t.Fatal(err)
		}
		defer sqlDB.Close()
		var config models.AppConfig
		if err := db.Take(&config, "key = ?", models.DraftScopeKey).Error; err != nil {
			t.Fatal(err)
		}
		if uuid.Validate(config.Value) != nil {
			t.Fatalf("invalid scope: %q", config.Value)
		}
		return config.Value
	}
	first, restarted := read(path), read(path)
	if first != restarted {
		t.Fatal("reopening the same SQLite store changed its draft scope")
	}
	if first == read(filepath.Join(t.TempDir(), "other.db")) {
		t.Fatal("different SQLite stores shared a draft scope")
	}
}
