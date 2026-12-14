package handlers_test

import (
	"net/http"
	"testing"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
)

func TestPurchaseBatch(t *testing.T) {
	r, db := setupTestRouter(t)
	existing := models.Filament{Brand: "Existing", Type: "PLA", Color: "Black", AvgPrice: 20}
	if err := db.Create(&existing).Error; err != nil {
		t.Fatal(err)
	}
	payload := map[string]any{
		"purchase_date": "2026-04-01T00:00:00Z",
		"items": []map[string]any{
			{"filament_id": existing.ID, "price": 20, "amount": 1},
			{"new_filament": map[string]any{"brand": " New ", "type": "PETG", "color": "White"}, "price": 30, "amount": 2},
		},
	}
	w := performRequest(t, r, http.MethodPost, "/filament-purchases/batch", payload)
	if w.Code != 201 {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	var purchases []apiResponse
	decodeBody(t, w, &purchases)
	if len(purchases) != 2 {
		t.Fatalf("expected two purchases: %v", purchases)
	}
	var filament models.Filament
	if err := db.Where("brand = ?", "New").First(&filament).Error; err != nil {
		t.Fatal(err)
	}
	if filament.AvgPrice != 15 {
		t.Fatalf("expected 15 per kg, got %v", filament.AvgPrice)
	}
}

func TestPurchaseBatchReusesExistingBrandCasing(t *testing.T) {
	r, db := setupTestRouter(t)
	existing := models.Filament{Brand: "Prusament", Type: "PLA", Color: "Black", AvgPrice: 20}
	if err := db.Create(&existing).Error; err != nil {
		t.Fatal(err)
	}
	w := performRequest(t, r, http.MethodPost, "/filament-purchases/batch", map[string]any{
		"purchase_date": "2026-04-01T00:00:00Z",
		"items":         []map[string]any{{"new_filament": map[string]any{"brand": " prusament ", "type": "PETG", "color": "White"}, "price": 30, "amount": 1}},
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	var created models.Filament
	if err := db.Where("type = ?", "PETG").First(&created).Error; err != nil {
		t.Fatal(err)
	}
	if created.Brand != "Prusament" {
		t.Fatalf("brand = %q, want Prusament", created.Brand)
	}
}

func TestPurchaseBatchRollback(t *testing.T) {
	r, db := setupTestRouter(t)
	w := performRequest(t, r, http.MethodPost, "/filament-purchases/batch", map[string]any{
		"purchase_date": "2026-04-01T00:00:00Z",
		"items": []map[string]any{
			{"new_filament": map[string]any{"brand": "New", "type": "PLA", "color": "White"}, "price": 20, "amount": 1},
			{"filament_id": uuid.New(), "price": 20, "amount": 1},
		},
	})
	if w.Code != 404 {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	for _, model := range []any{&models.Filament{}, &models.FilamentPurchase{}} {
		var count int64
		if err := db.Model(model).Count(&count).Error; err != nil {
			t.Fatal(err)
		}
		if count != 0 {
			t.Fatalf("partial records persisted: %d", count)
		}
	}
}

func TestPurchaseBatchValidation(t *testing.T) {
	for _, items := range []any{
		[]any{},
		[]map[string]any{{"filament_id": uuid.New(), "price": -1, "amount": 1}},
		[]map[string]any{{"filament_id": uuid.New(), "price": 20, "amount": 0}},
		[]map[string]any{{"price": 20, "amount": 1}},
		[]map[string]any{{"new_filament": map[string]any{"brand": " ", "type": "PLA", "color": "White"}, "price": 20, "amount": 1}},
		[]map[string]any{{"filament_id": uuid.New(), "new_filament": map[string]any{"brand": "New", "type": "PLA", "color": "White"}, "price": 20, "amount": 1}},
	} {
		r, _ := setupTestRouter(t)
		w := performRequest(t, r, http.MethodPost, "/filament-purchases/batch", map[string]any{"purchase_date": "2026-04-01T00:00:00Z", "items": items})
		if w.Code != 400 {
			t.Fatalf("expected 400, got %d: %s", w.Code, w.Body.String())
		}
	}
}

func TestPurchaseBatchRetryKeepsStockAndIDsThroughRestore(t *testing.T) {
	r, db := setupTestRouter(t)
	filament := models.Filament{Brand: "Fixture", Type: "PLA", Color: "Gray"}
	if err := db.Create(&filament).Error; err != nil {
		t.Fatal(err)
	}
	path := "/filament-purchases/batch"
	line := map[string]any{"filament_id": filament.ID, "price": 20, "amount": 0.5}
	payload := map[string]any{
		"operation_id": uuid.New(), "purchase_date": "2026-04-01T00:00:00Z",
		"items": []any{line},
	}
	first := performRequest(t, r, http.MethodPost, path, payload)
	if first.Code != 201 {
		t.Fatalf("initial batch: %d %s", first.Code, first.Body)
	}
	retry := performRequest(t, r, http.MethodPost, path, payload)
	if retry.Code != 201 || retry.Body.String() != first.Body.String() {
		t.Fatalf("retry changed the purchase response: %d %s", retry.Code, retry.Body)
	}
	assertStock(t, db, filament.ID, 500000)
	line["price"] = 21
	if conflict := performRequest(t, r, http.MethodPost, path, payload); conflict.Code != 409 {
		t.Fatalf("operation ID with changed payload: %d %s", conflict.Code, conflict.Body)
	}
	line["price"] = 20
	archive := performRequest(t, r, http.MethodGet, "/desktop-data/export", nil)
	target, targetDB := setupTestRouter(t)
	restored := performMultipartFileRequest(t, target, http.MethodPost, "/desktop-data/import", "file", "fixture.zip", archive.Body.Bytes())
	if restored.Code != 200 {
		t.Fatalf("restore: %d %s", restored.Code, restored.Body)
	}
	postRestore := performRequest(t, target, http.MethodPost, path, payload)
	if postRestore.Code != 201 || postRestore.Body.String() != first.Body.String() {
		t.Fatalf("retry after restore changed the purchase response: %d %s", postRestore.Code, postRestore.Body)
	}
	assertStock(t, targetDB, filament.ID, 500000)
}

func TestPurchaseBatchRejectsArchivedFilamentAndRollsBack(t *testing.T) {
	r, db := setupTestRouter(t)
	filaments := []models.Filament{
		{Brand: "Workshop", Type: "PLA", Color: "Blue"},
		{Brand: "Workshop", Type: "PETG", Color: "Blue", Archived: true},
	}
	if err := db.Create(&filaments).Error; err != nil {
		t.Fatal(err)
	}
	w := performRequest(t, r, http.MethodPost, "/filament-purchases/batch", map[string]any{
		"purchase_date": "2026-11-30T00:00:00Z",
		"items": []map[string]any{
			{"filament_id": filaments[0].ID, "price": 20, "amount": 1},
			{"filament_id": filaments[1].ID, "price": 30, "amount": 2},
		},
	})
	if w.Code != http.StatusConflict {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	var count int64
	if err := db.Model(&models.FilamentPurchase{}).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("purchase count = %d, err = %v", count, err)
	}
	assertStock(t, db, filaments[0].ID, 0)
	assertStock(t, db, filaments[1].ID, 0)
}
