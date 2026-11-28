package costing

import (
	"math"
	"testing"
)

func TestEstimateReconcilesLineBeforeRounding(t *testing.T) {
	input := Inputs{
		Minutes: 60, LaborHours: 1, PostProcessCents: 1,
		Config:    map[string]float64{"electricity_cost_kwh": .004, "printer_wear_cost_hour": .004, "labor_cost_hour": .004, "filament_waste_factor": 1},
		Materials: []Material{{Grams: 1, EurosPerKg: 4}},
	}
	result, err := Estimate(input, 3)
	if err != nil {
		t.Fatal(err)
	}
	// Four components at 0.4¢ per unit × 3 yield 4.8¢ plus 3¢ extras.
	// The residual cent goes to material, the first among tied components.
	want := Breakdown{Material: 2, Energy: 1, Machine: 1, Labor: 1, PostProcess: 3, Total: 8}
	if result.Line != want || result.Unit.Total != 3 {
		t.Fatalf("line %+v, unit %+v", result.Line, result.Unit)
	}
	price, ok := result.Price(2, 1)
	if !ok || price != 5 { // 2.6¢ × 2 = 5.2¢
		t.Fatalf("price %d, ok %t", price, ok)
	}
}

func TestEstimateAdvancedRatesAndExplicitWaste(t *testing.T) {
	waste := 20.0
	input := Inputs{
		Minutes: 120, LaborHours: 0.1, OtherCents: 25,
		Materials: []Material{{Grams: 120, WasteGrams: &waste, EurosPerKg: 20}},
		Config: map[string]float64{"machine_cost_mode": 1, "electricity_cost_kwh": .4,
			"printer_wear_cost_hour": 100, "labor_cost_hour": 10, "filament_waste_factor": 1.5,
			"printer_purchase_cost": 500, "printer_upfront_cost": 128, "printer_annual_maintenance": 124,
			"printer_lifetime_years": 2, "printer_uptime_percent": 50, "printer_power_watts": 250,
			"printer_buffer_factor": 1.25},
	}
	result, err := Estimate(input, 2)
	// Per unit, 170g at €20/kg is €3.40, energy €0.25, wear €0.25,
	// labor €1.00, extras €0.25. Neither time nor labor is multiplied twice.
	want := Breakdown{Material: 680, Energy: 50, Machine: 50, Labor: 200, Other: 50, Total: 1030}
	if err != nil || result.Line != want {
		t.Fatalf("got %+v, %v", result.Line, err)
	}
}

func TestEstimateRejectsInvalidAndOverflowButRetainsKnownZero(t *testing.T) {
	config := map[string]float64{"electricity_cost_kwh": 0, "printer_wear_cost_hour": 0, "labor_cost_hour": 0, "filament_waste_factor": 1}
	input := Inputs{Config: config}
	if result, err := Estimate(input, 1); err != nil || result.Line.Total != 0 {
		t.Fatalf("known zero: %+v, %v", result, err)
	}
	input.Materials = []Material{{Grams: 1}}
	if _, err := Estimate(input, 1); err == nil {
		t.Fatal("missing material rate accepted")
	}
	input.Materials = nil
	input.OtherCents = MaxCents
	if _, err := Estimate(input, 2); err == nil {
		t.Fatal("overflow accepted")
	}
	input.OtherCents = 0
	config["labor_cost_hour"] = math.NaN()
	if _, err := Estimate(input, 1); err == nil {
		t.Fatal("non-finite rate accepted")
	}
	delete(config, "labor_cost_hour")
	input.LaborHours = 1
	if _, err := Estimate(input, 1); err == nil {
		t.Fatal("missing labor rate accepted")
	}
}

func TestLegacyEstimateReplaysUnitRounding(t *testing.T) {
	input := Inputs{
		Minutes: 60, LaborHours: 1, PostProcessCents: 1,
		Config:    map[string]float64{"electricity_cost_kwh": .004, "printer_wear_cost_hour": .004, "labor_cost_hour": .004, "filament_waste_factor": 1},
		Materials: []Material{{Grams: 1, EurosPerKg: 4}},
	}
	unit, total, err := LegacyEstimate(input, 3)
	// Each 0.4¢ component rounded to zero before line scaling.
	if err != nil || unit.Total != 1 || total != 3 {
		t.Fatalf("legacy unit %+v, total %d, err %v", unit, total, err)
	}
}

func TestLegacyJobRetainsHistoricalTotalNearSafeCentLimit(t *testing.T) {
	job, err := LegacyJob(Inputs{
		Minutes: 60, LaborHours: 1,
		Config:    map[string]float64{"electricity_cost_kwh": .02, "printer_wear_cost_hour": .02, "labor_cost_hour": .02, "filament_waste_factor": 1},
		Materials: []Material{{Grams: 1000, EurosPerKg: 89_999_999_999_990}},
	})
	// The historical binary sum rounded below the component floors by 1¢.
	if err != nil || job.Total != 8_999_999_999_999_005 ||
		job.Material+job.Energy+job.Machine+job.Labor != job.Total {
		t.Fatalf("legacy job %+v, err %v", job, err)
	}
}
