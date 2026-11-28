package budget

import (
	"errors"
	"fmt"
	"reflect"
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
		len(a.Materials) > maxMaterials || !validPrinterBasis(input) {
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

func validPrinterBasis(input ItemInput) bool {
	a := input.Assumptions
	switch a.PrinterBasis {
	case "":
		return len(a.PrinterMix) == 0
	case "global":
		return a.PrinterID == nil && len(a.PrinterMix) == 0
	case "planned_mix":
		if a.PrinterID != nil || input.ModelID == nil || len(a.PrinterMix) < 1 || len(a.PrinterMix) > 20 {
			return false
		}
		seen := make(map[uuid.UUID]bool, len(a.PrinterMix))
		perPlate := a.PrinterMix[0].PlateWeight > 0
		for _, row := range a.PrinterMix {
			if row.PrinterID == uuid.Nil || seen[row.PrinterID] || !row.Compatible ||
				row.MixUnits < 1 || row.MixUnits > maxInput || row.MinutesPerUnit < 1 || row.MinutesPerUnit > maxInput ||
				row.Accepted < 1 || row.Attempted < row.Accepted || row.Attempted > maxInput ||
				row.PlateWeight < 0 || row.TotalPlateWeight < row.PlateWeight || row.TotalPlateWeight > 1_000_000_000 ||
				(row.PlateWeight == 0) != (row.TotalPlateWeight == 0) || (row.PlateWeight > 0) != perPlate {
				return false
			}
			seen[row.PrinterID] = true
		}
		return true
	}
	return false
}

func validID(id *uuid.UUID) bool { return id == nil || *id != uuid.Nil }

func validMoney(cents int64) bool { return costing.ValidCents(cents) }

func captureSources(tx *gorm.DB, a Assumptions) (Sources, error) {
	source := Sources{
		CalculatorVersion: costing.EstimateVersion,
		CapturedAt:        time.Now().UTC(),
		Materials:         make([]MaterialSource, 0, len(a.Materials)),
	}
	switch {
	case a.PrinterBasis == "planned_mix":
		source.CalculatorVersion = costing.ReferenceVersion
		for _, member := range a.PrinterMix {
			printer, err := activeEstimatePrinter(tx, member.PrinterID)
			if err != nil {
				return source, err
			}
			source.Printers = append(source.Printers, PrinterSource{ID: printer.ID, Name: printer.Name, Config: printer.CostConfig})
		}
	case a.PrinterID == nil:
		if a.PrinterBasis != "global" {
			return source, invalid("printer_id", "Select a printer, a compatible printer mix or the workspace cost scenario")
		}
		config, err := productioncost.LoadEstimateConfig(tx)
		if errors.Is(err, costing.ErrRates) {
			return source, conflict("cost_settings_unavailable", err.Error())
		}
		if err != nil {
			return source, err
		}
		source.Config = config
	default:
		printer, err := activeEstimatePrinter(tx, *a.PrinterID)
		if err != nil {
			return source, err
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

func activeEstimatePrinter(tx *gorm.DB, id uuid.UUID) (models.Printer, error) {
	var printer models.Printer
	if err := tx.First(&printer, "id = ?", id).Error; err != nil {
		return printer, missing(err, "printer_id", "Printer was not found")
	}
	if printer.IsArchived {
		return printer, invalid("printer_id", "Select an active printer")
	}
	return printer, nil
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
		if input.Assumptions.PrinterBasis != "" || len(source.Printers) != 0 {
			return Estimate{}, invalid("printer_id", "Invalid calculator provenance")
		}
		unit, total, err = costing.LegacyEstimate(parts, input.Quantity)
	case costing.EstimateVersion, costing.ReferenceVersion:
		var newEstimate costing.EstimateResult
		newEstimate, err = exactEstimate(input, source, parts)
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

func exactEstimate(item ItemInput, source Sources, base costing.Inputs) (costing.EstimateResult, error) {
	if item.Assumptions.PrinterBasis != "planned_mix" {
		if len(source.Printers) != 0 || source.CalculatorVersion != costing.EstimateVersion {
			return costing.EstimateResult{}, invalid("printer_id", "Invalid printer provenance")
		}
		return costing.Estimate(base, item.Quantity)
	}
	if source.CalculatorVersion != costing.ReferenceVersion || !validPrinterBasis(item) || len(source.Printers) != len(item.Assumptions.PrinterMix) ||
		len(source.Config) != 0 || source.PrinterName != "" {
		return costing.EstimateResult{}, invalid("printer_id", "Invalid printer mix provenance")
	}
	machines := make([]costing.MachineEstimate, 0, len(source.Printers))
	for i, member := range item.Assumptions.PrinterMix {
		printer := source.Printers[i]
		snapshot := &models.PrinterCostSnapshot{Version: 1, PrinterName: printer.Name, CapturedAt: source.CapturedAt, Config: printer.Config}
		if printer.ID != member.PrinterID || models.ValidatePrinterCostSnapshot(snapshot) != nil {
			return costing.EstimateResult{}, invalid("printer_id", "Invalid cost settings for a printer in the mix")
		}
		machine := base
		machine.Config, machine.Minutes = printer.Config, member.MinutesPerUnit
		machines = append(machines, costing.MachineEstimate{
			Inputs: machine, MixUnits: member.MixUnits, Attempted: member.Attempted, Accepted: member.Accepted,
			PlateWeight: member.PlateWeight, TotalPlateWeight: member.TotalPlateWeight,
		})
	}
	return costing.Reference(machines, item.Quantity)
}

func mixCostsStale(tx *gorm.DB, record Record) (bool, error) {
	for _, item := range record.Items {
		if item.Assumptions.PrinterBasis != "planned_mix" {
			continue
		}
		current, err := captureSources(tx, item.Assumptions)
		if err != nil {
			var p *problem
			if errors.As(err, &p) {
				return true, nil
			}
			return false, err
		}
		frozen := item.Sources
		current.CapturedAt = frozen.CapturedAt
		if !reflect.DeepEqual(current, frozen) {
			return true, nil
		}
	}
	return false, nil
}

func requireCurrentMix(tx *gorm.DB, record Record) error {
	stale, err := mixCostsStale(tx, record)
	if err != nil {
		return err
	}
	if stale {
		return conflict("printer_mix_stale", "Review the printer mix and refresh the budget costs before using this reference")
	}
	return nil
}
