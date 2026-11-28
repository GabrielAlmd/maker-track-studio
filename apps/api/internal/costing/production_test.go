package costing

import (
	"math"
	"testing"
)

func TestReferenceUsesExpectedAcceptedUnitsAndExactShares(t *testing.T) {
	config := func(wear float64) map[string]float64 {
		return map[string]float64{"machine_cost_mode": 0, "electricity_cost_kwh": 0, "printer_wear_cost_hour": wear}
	}
	machines := []MachineEstimate{
		{Inputs: Inputs{Minutes: 60, Config: config(1.50)}, MixUnits: 60, Attempted: 1, Accepted: 1},
		{Inputs: Inputs{Minutes: 60, Config: config(1.30)}, MixUnits: 40, Attempted: 1, Accepted: 1},
	}
	got, err := Reference(machines, 100)
	if err != nil || got.Unit.Total != 142 || got.Line.Total != 14200 || got.Line.Machine != 14200 {
		t.Fatalf("reference: %+v, %v", got, err)
	}
	machines[0].Attempted, machines[0].Accepted = 2, 1
	got, err = Reference(machines, 100)
	if err != nil || got.Line.Total != 23200 {
		t.Fatalf("reject overhead: %+v, %v", got, err)
	}
	machines[0].Accepted = 0
	if _, err := Reference(machines, 100); err == nil {
		t.Fatal("reference accepted a positive weight with no accepted output")
	}

	// Two lines use the same €1.50 plate and weights 2:1. The first line
	// accepts two, the second one. Their scaled amounts conserve the plate.
	plate := MachineEstimate{Inputs: Inputs{Minutes: 60, Config: config(1.50)}, MixUnits: 1, Attempted: 3, Accepted: 2, PlateWeight: 2, TotalPlateWeight: 3}
	first, err := Reference([]MachineEstimate{plate}, 2)
	if err != nil || first.Line.Total != 100 {
		t.Fatal(first, err)
	}
	plate.Accepted, plate.PlateWeight = 1, 1
	second, err := Reference([]MachineEstimate{plate}, 1)
	if err != nil || second.Line.Total != 50 {
		t.Fatal(second, err)
	}
}

func TestActualUsesPhysicalPrinterRatesAndDoesNotMultiplyWaste(t *testing.T) {
	waste := 20.0
	actual, err := Actual(Inputs{
		Minutes: 120, LaborHours: 0.5, Materials: []Material{{Grams: 80, WasteGrams: &waste, EurosPerKg: 50}},
		Config: map[string]float64{
			"machine_cost_mode": 1, "electricity_cost_kwh": 0.2, "printer_power_watts": 250,
			"printer_purchase_cost": 8160, "printer_upfront_cost": 600, "printer_annual_maintenance": 438,
			"printer_uptime_percent": 50, "printer_lifetime_years": 2, "printer_buffer_factor": 1.2,
			"labor_cost_hour": 10, "filament_waste_factor": 1.5,
		},
	})
	// 80 g at €50/kg costs €4. Energy is 250 W × 2 h × €0.20 × 1.2 = €0.12.
	// (€8,760 + €876) / 8,760 h × 2 h × 1.2 = €2.64. Labor costs €5.
	want := Breakdown{Material: 400, Energy: 12, Machine: 264, Labor: 500, Total: 1176}
	if err != nil || actual != want {
		t.Fatalf("got %+v, %v; want %+v", actual, err, want)
	}
}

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
