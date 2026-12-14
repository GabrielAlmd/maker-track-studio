package costing

import (
	"math"
	"math/big"
)

// LegacyHourlyConfig retains the historical simple/advanced arithmetic.
// Legacy global Budget sources already contain these normalized rates.
func LegacyHourlyConfig(raw map[string]float64) map[string]float64 {
	cfg := make(map[string]float64, len(raw))
	for key, value := range raw {
		cfg[key] = value
	}
	if cfg["filament_waste_factor"] == 0 {
		cfg["filament_waste_factor"] = 1
	}
	if cfg["machine_cost_mode"] == 1 {
		years, uptime := cfg["printer_lifetime_years"], cfg["printer_uptime_percent"]
		if years < 0.001 {
			years = 3
		}
		if uptime < 0.001 || uptime > 100 {
			uptime = 50
		}
		buffer := cfg["printer_buffer_factor"]
		if buffer < 1 {
			buffer = 1.3
		}
		lifetime := cfg["printer_purchase_cost"] + cfg["printer_upfront_cost"] + cfg["printer_annual_maintenance"]*years
		cfg["printer_wear_cost_hour"] = lifetime / (8760 * uptime / 100 * years) * buffer
		cfg["electricity_cost_kwh"] *= cfg["printer_power_watts"] / 1000 * buffer
	}
	return cfg
}

func validLegacyInputs(input Inputs) bool {
	return validInputs(input) && validRates(input.Config,
		"electricity_cost_kwh", "printer_wear_cost_hour", "labor_cost_hour", "filament_waste_factor")
}

func legacyParts(input Inputs) [4]float64 {
	var material float64
	waste := input.Config["filament_waste_factor"]
	for _, row := range input.Materials {
		grams := row.Grams * waste
		if row.WasteGrams != nil {
			grams = (row.Grams-*row.WasteGrams)*waste + *row.WasteGrams
		}
		material += (grams / 1000.0) * row.EurosPerKg
	}
	hours := float64(input.Minutes) / 60.0
	return [4]float64{material, hours * input.Config["electricity_cost_kwh"],
		hours * input.Config["printer_wear_cost_hour"], float64(input.LaborHours) * input.Config["labor_cost_hour"]}
}

// LegacyEstimate reproduces persisted version 1 Budget and Quick Sale inputs.
func LegacyEstimate(input Inputs, quantity int64) (Breakdown, int64, error) {
	if quantity < 1 || !validLegacyInputs(input) {
		return Breakdown{}, 0, ErrInputs
	}
	var cents [4]int64
	total := input.PostProcessCents + input.OtherCents
	for i, euros := range legacyParts(input) {
		value, ok := legacyCents(euros)
		if !ok {
			return Breakdown{}, 0, ErrRange
		}
		cents[i] = value
		total += value
	}
	if total > MaxCents/quantity {
		return Breakdown{}, 0, ErrRange
	}
	unit := Breakdown{cents[0], cents[1], cents[2], cents[3], input.PostProcessCents, input.OtherCents, total}
	return unit, total * quantity, nil
}

// LegacyJob retains the historical rounded job total, including the order of
// floating-point operations used before versioned estimates. Its displayed
// components reconcile to that total.
func LegacyJob(input Inputs) (Breakdown, error) {
	if !validLegacyInputs(input) {
		return Breakdown{}, ErrInputs
	}
	parts := legacyParts(input)
	total, ok := legacyCents(parts[0] + parts[1] + parts[2] + parts[3])
	if !ok {
		return Breakdown{}, ErrRange
	}
	var exact [6]*big.Rat
	for i := range exact {
		exact[i] = ratio(0, 1)
	}
	for i, euros := range parts {
		exact[i].SetFloat64(euros * 100)
	}
	return reconcile(exact, total, true)
}

func legacyCents(euros float64) (int64, bool) {
	cents := math.Round(euros * 100)
	if !nonnegative(cents) || cents > MaxCents {
		return 0, false
	}
	return int64(cents), true
}
