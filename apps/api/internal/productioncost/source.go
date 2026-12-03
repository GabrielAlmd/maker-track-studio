// Package productioncost adapts core persisted inputs to the cost calculator.
package productioncost

import (
	"errors"
	"math"
	"strconv"
	"strings"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func LoadConfig(db *gorm.DB) (map[string]float64, error) {
	rows, err := loadConfigRows(db)
	if err != nil {
		return nil, err
	}
	return models.PrinterCostConfigFromAppConfig(rows), nil
}

func loadConfigRows(db *gorm.DB) ([]models.AppConfig, error) {
	var rows []models.AppConfig
	err := db.Find(&rows).Error
	return rows, err
}

// LoadEstimateConfig preserves configured zero and missing base rates. The
// Advanced fields have workspace defaults exposed by the settings API.
func LoadEstimateConfig(db *gorm.DB) (map[string]float64, error) {
	rows, err := loadConfigRows(db)
	if err != nil {
		return nil, err
	}
	template := models.PrinterCostConfigFromAppConfig(nil)
	config := make(map[string]float64, len(template))
	for key := range models.AdvancedConfigDefaults {
		config[key] = template[key]
	}
	for _, row := range rows {
		if _, known := template[row.Key]; !known {
			continue
		}
		value, err := strconv.ParseFloat(strings.TrimSpace(row.Value), 64)
		if err != nil || math.IsNaN(value) || value < 0 || value > 1e9 {
			return nil, costing.ErrRates
		}
		config[row.Key] = value
	}
	return config, nil
}

// Job estimates the historical job-level projection. Printer inputs may be
// captured, while material prices can still come from today's catalogue.
func Job(job models.PrintJob, globalConfig map[string]float64) (costing.Breakdown, error) {
	if job.WorkflowVersion == 2 {
		return actualJob(job.Runs)
	}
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

func WithRuns(db *gorm.DB) *gorm.DB {
	return db.Preload("Runs", "provenance = ?", "verified").Preload("Runs.Items").Preload("Runs.Materials")
}

// PhysicalPrinterSQL uses the print_jobs table name as its scope.
const PhysicalPrinterSQL = `COALESCE((SELECT json_extract(run.cost, '$.printer_id')
	FROM print_runs run WHERE run.print_job_id = print_jobs.id AND run.cost IS NOT NULL
	ORDER BY run.id LIMIT 1), print_jobs.printer_id)`

func ActualPrinter(job models.PrintJob) (id *uuid.UUID, name string) {
	for _, run := range job.Runs {
		if run.Cost != nil {
			return &run.Cost.PrinterID, run.Cost.Printer.PrinterName
		}
	}
	return nil, ""
}

func actualJob(runs []models.PrintRun) (costing.Breakdown, error) {
	var total costing.Breakdown
	any := false
	for _, run := range runs {
		if run.Status == "planned" || run.Status == "cancelled" && run.Cost == nil && run.PrintTimeMinutes == nil && run.LaborHours == 0 {
			continue
		}
		actual, err := Run(run)
		if err != nil {
			return costing.Breakdown{}, err
		}
		cost := actual.Components
		if cost.Total > costing.MaxCents-total.Total {
			return costing.Breakdown{}, costing.ErrRange
		}
		total.Total += cost.Total
		total.Material += cost.Material
		total.Energy += cost.Energy
		total.Machine += cost.Machine
		total.Labor += cost.Labor
		any = true
	}
	if !any {
		return costing.Breakdown{}, ErrRunCostUnavailable
	}
	return total, nil
}
