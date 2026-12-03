package productioncost

import (
	"cmp"
	"errors"
	"math"
	"slices"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const RunCostVersion = 1

var ErrRunCostUnavailable = errors.New("Actual run cost evidence is incomplete")

type ItemCost struct {
	Cents    int64 `json:"cents"`
	Accepted int64 `json:"accepted"`
}

type RunCost struct {
	Components costing.Breakdown      `json:"components"`
	Items      map[uuid.UUID]ItemCost `json:"items"`
	Expense    int64                  `json:"zero_output_expense_cents"`
}

// CaptureMaterialRates records the current catalogue average for measured
// consumption, including an explicit unknown where no valuation exists.
func CaptureMaterialRates(tx *gorm.DB, run *models.PrintRun) error {
	now := time.Now().UTC()
	run.Cost.ValuedAt = &now
	for _, row := range run.Materials {
		if row.MeasurementState != "verified" {
			continue
		}
		var filament models.Filament
		if err := tx.Select("id", "avg_price").Take(&filament, "id = ?", row.FilamentID).Error; err != nil {
			return err
		}
		rate := models.RunMaterialRate{MaterialID: row.ID, FilamentID: row.FilamentID}
		if filament.AvgPrice > 0 && filament.AvgPrice <= 1e9 {
			rate.EurosPerKg = &filament.AvgPrice
		}
		run.Cost.Rates = append(run.Cost.Rates, rate)
	}
	return nil
}

func ValidateRunSnapshot(run models.PrintRun) error {
	captured := run.Cost
	if captured == nil {
		return nil
	}
	if captured.Version != RunCostVersion || captured.PrinterID == uuid.Nil ||
		models.ValidatePrinterCostSnapshot(&captured.Printer) != nil || run.Provenance != "verified" || run.Status == "planned" {
		return costing.ErrInputs
	}
	if run.Status == "in_progress" {
		if captured.ValuedAt != nil || len(captured.Rates) != 0 || captured.LaborRecorded || captured.MaterialsComplete || captured.EqualAttempted {
			return costing.ErrInputs
		}
		return nil
	}
	if captured.ValuedAt == nil || captured.ValuedAt.Before(captured.Printer.CapturedAt) {
		return costing.ErrInputs
	}
	measured := make(map[uuid.UUID]uuid.UUID)
	for _, row := range run.Materials {
		if row.MeasurementState == "verified" {
			measured[row.ID] = row.FilamentID
		}
	}
	for _, rate := range captured.Rates {
		if rate.FilamentID == uuid.Nil || measured[rate.MaterialID] != rate.FilamentID ||
			rate.EurosPerKg != nil && !(*rate.EurosPerKg > 0 && *rate.EurosPerKg <= 1e9) {
			return costing.ErrInputs
		}
		delete(measured, rate.MaterialID)
	}
	if len(measured) > 0 {
		return costing.ErrInputs
	}
	return nil
}

func Run(run models.PrintRun) (RunCost, error) {
	captured := run.Cost
	if captured == nil || captured.ValuedAt == nil || !captured.LaborRecorded || !captured.MaterialsComplete || run.PrintTimeMinutes == nil {
		return RunCost{}, ErrRunCostUnavailable
	}
	if err := ValidateRunSnapshot(run); err != nil {
		return RunCost{}, err
	}
	input := costing.Inputs{Minutes: *run.PrintTimeMinutes, LaborHours: run.LaborHours, Config: captured.Printer.Config}
	rates := make(map[uuid.UUID]*float64, len(captured.Rates))
	for _, rate := range captured.Rates {
		rates[rate.MaterialID] = rate.EurosPerKg
	}
	for _, row := range run.Materials {
		rate := rates[row.ID]
		if row.MeasurementState != "verified" || row.WeightUsed > 0 && rate == nil {
			return RunCost{}, ErrRunCostUnavailable
		}
		material := costing.Material{Grams: row.WeightUsed, WasteGrams: row.WasteWeightG}
		if rate != nil {
			material.EurosPerKg = *rate
		}
		input.Materials = append(input.Materials, material)
	}
	breakdown, err := costing.Actual(input)
	if err != nil {
		return RunCost{}, err
	}
	items, expense, err := allocateRun(breakdown.Total, run.Items, captured.EqualAttempted)
	return RunCost{Components: breakdown, Items: items, Expense: expense}, err
}

func allocateRun(total int64, items []models.PrintRunItem, equalAttempted bool) (map[uuid.UUID]ItemCost, int64, error) {
	type share struct {
		id                                 uuid.UUID
		accepted, weight, cents, remainder int64
	}
	var weights int64
	shares := make([]share, 0, len(items))
	for _, item := range items {
		weight := item.CostWeight
		if len(items) == 1 {
			weight = 1
		} else if equalAttempted {
			weight = item.Attempted
		} else if weight <= 0 {
			if !slices.ContainsFunc(items, func(item models.PrintRunItem) bool { return item.Accepted > 0 }) {
				return map[uuid.UUID]ItemCost{}, total, nil
			}
			return nil, 0, ErrRunCostUnavailable
		}
		if weight < 0 || weights > math.MaxInt64-weight {
			return nil, 0, costing.ErrRange
		}
		weights += weight
		shares = append(shares, share{id: item.ID, accepted: item.Accepted, weight: weight})
	}
	out := make(map[uuid.UUID]ItemCost, len(shares))
	if weights == 0 {
		return out, total, nil
	}
	left := total
	for i := range shares {
		var ok bool
		shares[i].cents, shares[i].remainder, ok = costing.Portion(total, shares[i].weight, weights)
		if !ok {
			return nil, 0, costing.ErrRange
		}
		left -= shares[i].cents
	}
	slices.SortFunc(shares, func(a, b share) int {
		if a.remainder != b.remainder {
			return cmp.Compare(b.remainder, a.remainder)
		}
		return slices.Compare(a.id[:], b.id[:])
	})
	var expense int64
	for i, item := range shares {
		if int64(i) < left {
			item.cents++
		}
		out[item.id] = ItemCost{Cents: item.cents, Accepted: item.accepted}
		if item.accepted == 0 {
			expense += item.cents
		}
	}
	return out, expense, nil
}

// OrdinalCents returns the stable cost of a contiguous range of accepted
// items, with any remainder assigned to the earliest ordinals.
func (cost ItemCost) OrdinalCents(start, count int64) (int64, bool) {
	if !costing.ValidCents(cost.Cents) || start < 1 || count < 1 || start > cost.Accepted || count > cost.Accepted-start+1 {
		return 0, false
	}
	base, remainder := cost.Cents/cost.Accepted, cost.Cents%cost.Accepted
	extra := max(0, min(count, remainder-start+1))
	return base*count + extra, true
}
