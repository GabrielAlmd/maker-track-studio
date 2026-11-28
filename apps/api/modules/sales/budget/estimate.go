package budget

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	maxSafeInteger = costing.MaxCents
	maxItems       = 100
	maxMaterials   = 20
	maxInput       = 1_000_000
)

func within(value, maximum float64) bool { return value >= 0 && value <= maximum }

func validItem(input ItemInput) bool {
	a := input.Assumptions
	if !validID(input.ModelID) || !validID(a.PrinterID) ||
		input.Quantity < 1 || input.Quantity > maxInput ||
		a.PrintTimeMinutes < 0 || a.PrintTimeMinutes > maxInput ||
		!within(float64(a.LaborHours), maxInput) ||
		!validMoney(a.PostProcessCents) || !validMoney(a.OtherCents) ||
		len(a.Materials) > maxMaterials {
		return false
	}
	seen := make(map[uuid.UUID]bool, len(a.Materials))
	for _, material := range a.Materials {
		if material.FilamentID == uuid.Nil || seen[material.FilamentID] ||
			!within(material.WeightG, maxInput) || material.WeightG == 0 ||
			(material.WasteG != nil && !within(*material.WasteG, material.WeightG)) {
			return false
		}
		seen[material.FilamentID] = true
	}
	return true
}

func validID(id *uuid.UUID) bool { return id == nil || *id != uuid.Nil }

func validMoney(cents int64) bool { return costing.ValidCents(cents) }

func captureSources(tx *gorm.DB, a Assumptions) (Sources, error) {
	source := Sources{
		CalculatorVersion: costing.EstimateVersion,
		CapturedAt:        time.Now().UTC(),
		Materials:         make([]MaterialSource, 0, len(a.Materials)),
	}
	if a.PrinterID == nil {
		config, err := productioncost.LoadEstimateConfig(tx)
		if errors.Is(err, costing.ErrRates) {
			return source, conflict("cost_settings_unavailable", err.Error())
		}
		if err != nil {
			return source, err
		}
		source.Config = config
	} else {
		var printer models.Printer
		if err := tx.First(&printer, "id = ?", *a.PrinterID).Error; err != nil {
			return source, missing(err, "printer_id", "Printer was not found")
		}
		if printer.IsArchived {
			return source, invalid("printer_id", "Select an active printer")
		}
		source.PrinterName, source.Config = printer.Name, printer.CostConfig
	}

	for _, material := range a.Materials {
		var filament models.Filament
		if err := tx.First(&filament, "id = ?", material.FilamentID).Error; err != nil {
			return source, missing(err, "filament_id", "Filament was not found")
		}
		source.Materials = append(source.Materials, MaterialSource{
			Name:       strings.TrimSpace(fmt.Sprintf("%s %s %s", filament.Brand, filament.Type, filament.Color)),
			PricePerKg: filament.AvgPrice,
		})
	}
	return source, nil
}

func costInputs(input ItemInput, source Sources) (costing.Inputs, error) {
	a := input.Assumptions
	if source.CapturedAt.IsZero() || len(source.Materials) != len(a.Materials) {
		return costing.Inputs{}, invalid("items", "Invalid calculator provenance")
	}
	config := source.Config
	if a.PrinterID != nil {
		profile := &models.PrinterCostSnapshot{
			Version: 1, PrinterName: source.PrinterName, CapturedAt: source.CapturedAt, Config: config,
		}
		if err := models.ValidatePrinterCostSnapshot(profile); err != nil {
			return costing.Inputs{}, invalid("printer_id", "Printer cost settings are invalid")
		}
		if source.CalculatorVersion == costing.LegacyVersion {
			config = costing.LegacyHourlyConfig(config)
		}
	}
	result := costing.Inputs{
		Minutes: a.PrintTimeMinutes, LaborHours: a.LaborHours, Config: config,
		PostProcessCents: a.PostProcessCents, OtherCents: a.OtherCents,
		Materials: make([]costing.Material, 0, len(a.Materials)),
	}
	for i, material := range a.Materials {
		result.Materials = append(result.Materials, costing.Material{
			Grams: material.WeightG, WasteGrams: material.WasteG, EurosPerKg: source.Materials[i].PricePerKg,
		})
	}
	return result, nil
}

func calculate(input ItemInput, source Sources) (Estimate, error) {
	parts, err := costInputs(input, source)
	if err != nil {
		return Estimate{}, err
	}
	var unit costing.Breakdown
	var total int64
	var line *costing.Breakdown
	switch source.CalculatorVersion {
	case costing.LegacyVersion:
		unit, total, err = costing.LegacyEstimate(parts, input.Quantity)
	case costing.EstimateVersion:
		var newEstimate costing.EstimateResult
		newEstimate, err = costing.Estimate(parts, input.Quantity)
		unit, total, line = newEstimate.Unit, newEstimate.Line.Total, &newEstimate.Line
	default:
		return Estimate{}, invalid("items", "Invalid calculator provenance")
	}
	if errors.Is(err, costing.ErrRates) {
		return Estimate{}, conflict("cost_settings_unavailable", err.Error())
	}
	if err != nil {
		return Estimate{}, invalid("items", err.Error())
	}
	return Estimate{
		MaterialCents: unit.Material, EnergyCents: unit.Energy, WearCents: unit.Machine, LaborCents: unit.Labor,
		PostProcessCents: unit.PostProcess, OtherCents: unit.Other, UnitCents: unit.Total, TotalCents: total,
		LineComponents: line,
	}, nil
}
