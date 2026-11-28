// Package productioncost adapts core persisted inputs to the cost calculator.
package productioncost

import (
	"errors"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func LoadConfig(db *gorm.DB) (map[string]float64, error) {
	var rows []models.AppConfig
	if err := db.Find(&rows).Error; err != nil {
		return nil, err
	}
	return models.PrinterCostConfigFromAppConfig(rows), nil
}

// Job estimates the historical job-level projection. Printer inputs may be
// captured, while material prices can still come from today's catalogue.
func Job(job models.PrintJob, globalConfig map[string]float64) (costing.Breakdown, error) {
	config := globalConfig
	if job.PrinterCost != nil || job.PrinterID != nil {
		if models.ValidatePrinterCostSnapshot(job.PrinterCost) != nil {
			return costing.Breakdown{}, errors.New("Printer cost snapshot is unavailable or invalid")
		}
		config = job.PrinterCost.Config
	}
	input := costing.Inputs{Config: costing.LegacyHourlyConfig(config), LaborHours: job.LaborHours}
	switch {
	case job.PrintTimeMinutes != nil:
		input.Minutes = *job.PrintTimeMinutes
	case job.Model != nil && job.Model.ID != uuid.Nil && job.Model.PrintTime > 0:
		input.Minutes = job.Model.PrintTime
	default:
		return costing.Breakdown{}, errors.New("Print time is not available")
	}
	for _, row := range job.Filaments {
		if row.Filament.ID == uuid.Nil {
			return costing.Breakdown{}, errors.New("A referenced filament is unavailable")
		}
		if row.WeightUsed > 0 && row.Filament.AvgPrice == 0 {
			return costing.Breakdown{}, costing.ErrMaterialRate
		}
		input.Materials = append(input.Materials, costing.Material{
			Grams: row.WeightUsed, WasteGrams: row.WasteWeightG, EurosPerKg: row.Filament.AvgPrice,
		})
	}
	return costing.LegacyJob(input)
}
