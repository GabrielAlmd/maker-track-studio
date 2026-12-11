package costing

import (
	"errors"
	"math"
	"math/big"
	"sort"
	"strconv"
)

const (
	LegacyVersion    = 1
	EstimateVersion  = 2
	ReferenceVersion = 3
)

var (
	ErrInputs       = errors.New("Production cost inputs are missing or invalid")
	ErrMaterialRate = errors.New("A material price is unavailable")
	ErrRates        = errors.New("Set the applicable cost rates in workspace settings or select a configured printer")
	ErrRange        = errors.New("Calculated cost exceeds the supported range")
)

type Material struct {
	Grams, EurosPerKg float64
	WasteGrams        *float64
}

type Inputs struct {
	Minutes                      int
	LaborHours                   float32
	Materials                    []Material
	Config                       map[string]float64
	PostProcessCents, OtherCents int64
}

type Breakdown struct {
	Material    int64 `json:"material_cents"`
	Energy      int64 `json:"energy_cents"`
	Machine     int64 `json:"wear_cents"`
	Labor       int64 `json:"labor_cents"`
	PostProcess int64 `json:"post_process_cents"`
	Other       int64 `json:"other_cents"`
	Total       int64 `json:"total_cents"`
}

type EstimateResult struct {
	Unit, Line Breakdown
	unitCost   *big.Rat
}

// MachineEstimate describes one reviewed scenario. Costs use the supplied
// common per-attempt assumptions with this machine's time and rates.
type MachineEstimate struct {
	Inputs
	MixUnits, Attempted, Accepted int64
	PlateWeight, TotalPlateWeight int64
}

// Price rounds the target selling price from the exact unit cost.
func (result EstimateResult) Price(numerator, denominator int64) (int64, bool) {
	if result.unitCost == nil || result.unitCost.Sign() <= 0 || numerator <= 0 || denominator <= 0 {
		return 0, false
	}
	price, ok := roundedCents(mul(result.unitCost, ratio(numerator, denominator)))
	return price, ok && price > 0
}

func Estimate(input Inputs, quantity int64) (EstimateResult, error) {
	parts, err := exactParts(input, false)
	if err != nil {
		return EstimateResult{}, err
	}
	return scaleEstimate(parts, quantity)
}

func Reference(machines []MachineEstimate, quantity int64) (EstimateResult, error) {
	if len(machines) == 0 || len(machines) > 20 {
		return EstimateResult{}, ErrInputs
	}
	var parts [6]*big.Rat
	for i := range parts {
		parts[i] = new(big.Rat)
	}
	var units int64
	for _, machine := range machines {
		if machine.MixUnits < 1 || machine.MixUnits > 1000000 || machine.Accepted < 1 || machine.Attempted < machine.Accepted || machine.Attempted > 1000000 {
			return EstimateResult{}, ErrInputs
		}
		cost, err := exactParts(machine.Inputs, false)
		if err != nil {
			return EstimateResult{}, err
		}
		units += machine.MixUnits
		factor := ratio(machine.Attempted, machine.Accepted)
		if machine.TotalPlateWeight != 0 || machine.PlateWeight != 0 {
			if machine.PlateWeight < 1 || machine.PlateWeight > machine.TotalPlateWeight || machine.TotalPlateWeight > 1_000_000_000 {
				return EstimateResult{}, ErrInputs
			}
			// Plate inputs already include all attempts. Divide the model's
			// portion of that plate by its own accepted yield.
			factor = mul(ratio(machine.PlateWeight, machine.TotalPlateWeight), ratio(1, machine.Accepted))
		}
		factor.Mul(factor, ratio(machine.MixUnits, 1))
		for i, component := range cost {
			parts[i].Add(parts[i], mul(component, factor))
		}
	}
	for i := range parts {
		parts[i].Quo(parts[i], ratio(units, 1))
	}
	return scaleEstimate(parts, quantity)
}

// Actual counts measured physical grams once, including measured waste.
func Actual(input Inputs) (Breakdown, error) {
	parts, err := exactParts(input, true)
	if err != nil {
		return Breakdown{}, err
	}
	result, err := scaleEstimate(parts, 1)
	return result.Line, err
}

func exactParts(input Inputs, actual bool) ([6]*big.Rat, error) {
	var empty [6]*big.Rat
	if !validInputs(input) {
		return empty, ErrInputs
	}
	hasMaterial := false
	for _, row := range input.Materials {
		if row.Grams == 0 {
			continue
		}
		if row.EurosPerKg == 0 {
			return empty, ErrMaterialRate
		}
		hasMaterial = true
	}
	if !validEstimateRates(input, hasMaterial && !actual) {
		return empty, ErrRates
	}
	energy, machine, labor, waste := exactRates(input.Config)
	hours := ratio(int64(input.Minutes), 60)
	material := ratio(0, 1)
	for _, row := range input.Materials {
		grams := decimal(row.Grams, 64)
		if actual {
			material.Add(material, materialCents(grams, row.EurosPerKg))
			continue
		}
		explicit := ratio(0, 1)
		if row.WasteGrams != nil {
			explicit = decimal(*row.WasteGrams, 64)
		}
		charged := add(mul(new(big.Rat).Sub(grams, explicit), waste), explicit)
		material.Add(material, materialCents(charged, row.EurosPerKg))
	}
	return [6]*big.Rat{
		material, mul(mul(hours, energy), ratio(100, 1)), mul(mul(hours, machine), ratio(100, 1)),
		mul(mul(decimal(float64(input.LaborHours), 32), labor), ratio(100, 1)),
		ratio(input.PostProcessCents, 1), ratio(input.OtherCents, 1),
	}, nil
}

func scaleEstimate(unit [6]*big.Rat, quantity int64) (EstimateResult, error) {
	if quantity < 1 {
		return EstimateResult{}, ErrInputs
	}
	var line [6]*big.Rat
	unitCost := ratio(0, 1)
	for i, value := range unit {
		unitCost.Add(unitCost, value)
		line[i] = mul(value, ratio(quantity, 1))
	}
	unitCents, ok := roundedCents(unitCost)
	if !ok {
		return EstimateResult{}, ErrRange
	}
	lineCents, ok := roundedCents(mul(unitCost, ratio(quantity, 1)))
	if !ok {
		return EstimateResult{}, ErrRange
	}
	unitParts, err := reconcile(unit, unitCents, false)
	if err != nil {
		return EstimateResult{}, err
	}
	lineParts, err := reconcile(line, lineCents, false)
	return EstimateResult{Unit: unitParts, Line: lineParts, unitCost: unitCost}, err
}

func exactRates(cfg map[string]float64) (energy, machine, labor, waste *big.Rat) {
	rate := func(key string) *big.Rat { return decimal(cfg[key], 64) }
	energy, machine, labor, waste = rate("electricity_cost_kwh"), rate("printer_wear_cost_hour"), rate("labor_cost_hour"), rate("filament_waste_factor")
	if waste.Sign() == 0 {
		waste = ratio(1, 1)
	}
	if cfg["machine_cost_mode"] == 1 {
		years := rate("printer_lifetime_years")
		uptime := mul(rate("printer_uptime_percent"), ratio(1, 100))
		buffer := rate("printer_buffer_factor")
		lifetime := add(add(rate("printer_purchase_cost"), rate("printer_upfront_cost")), mul(rate("printer_annual_maintenance"), years))
		machine = mul(new(big.Rat).Quo(lifetime, mul(mul(ratio(8760, 1), uptime), years)), buffer)
		energy = mul(mul(energy, mul(rate("printer_power_watts"), ratio(1, 1000))), buffer)
	}
	return
}

func validInputs(input Inputs) bool {
	if input.Minutes < 0 || !nonnegative(float64(input.LaborHours)) ||
		!ValidCents(input.PostProcessCents) || !ValidCents(input.OtherCents) {
		return false
	}
	for _, row := range input.Materials {
		if !nonnegative(row.Grams) || !nonnegative(row.EurosPerKg) ||
			(row.WasteGrams != nil && (!nonnegative(*row.WasteGrams) || *row.WasteGrams > row.Grams)) {
			return false
		}
	}
	return true
}

func validRates(config map[string]float64, keys ...string) bool {
	for _, key := range keys {
		value, exists := config[key]
		if !exists || !nonnegative(value) {
			return false
		}
	}
	return true
}

func validEstimateRates(input Inputs, hasMaterial bool) bool {
	cfg := input.Config
	for _, value := range cfg {
		if !nonnegative(value) || value > 1e9 {
			return false
		}
	}
	if (input.LaborHours > 0 && !validRates(cfg, "labor_cost_hour")) ||
		(hasMaterial && !validRates(cfg, "filament_waste_factor")) {
		return false
	}
	switch cfg["machine_cost_mode"] {
	case 0:
		return input.Minutes == 0 || validRates(cfg, "electricity_cost_kwh", "printer_wear_cost_hour")
	case 1:
		// Advanced settings are always needed to normalize the rates, even
		// when a line has no duration.
		return (input.Minutes == 0 || validRates(cfg, "electricity_cost_kwh")) &&
			validRates(cfg, "printer_lifetime_years", "printer_uptime_percent", "printer_buffer_factor",
				"printer_purchase_cost", "printer_upfront_cost", "printer_annual_maintenance", "printer_power_watts") &&
			cfg["printer_lifetime_years"] >= .001 && cfg["printer_uptime_percent"] >= .001 &&
			cfg["printer_uptime_percent"] <= 100 && cfg["printer_buffer_factor"] >= 1
	default:
		return false
	}
}

// MaterialValuation accumulates recorded grams at current catalogue prices.
// It has no financial waste factor, and rounds the reported subtotal once.
type MaterialValuation struct {
	cents big.Rat
}

func (valuation *MaterialValuation) Add(grams, eurosPerKg float64) bool {
	if !nonnegative(grams) || !nonnegative(eurosPerKg) || (grams > 0 && eurosPerKg == 0) {
		return false
	}
	valuation.cents.Add(&valuation.cents, materialCents(decimal(grams, 64), eurosPerKg))
	return true
}

func (valuation *MaterialValuation) Cents() (int64, bool) {
	return roundedCents(&valuation.cents)
}

func materialCents(grams *big.Rat, eurosPerKg float64) *big.Rat {
	return mul(mul(grams, decimal(eurosPerKg, 64)), ratio(1, 10))
}

func nonnegative(value float64) bool { return value >= 0 && !math.IsInf(value, 0) }

func decimal(value float64, bits int) *big.Rat {
	exact, _ := new(big.Rat).SetString(strconv.FormatFloat(value, 'g', -1, bits))
	return exact
}

func ratio(numerator, denominator int64) *big.Rat {
	return new(big.Rat).SetFrac64(numerator, denominator)
}

func add(a, b *big.Rat) *big.Rat { return new(big.Rat).Add(a, b) }
func mul(a, b *big.Rat) *big.Rat { return new(big.Rat).Mul(a, b) }

func reconcile(parts [6]*big.Rat, total int64, legacy bool) (Breakdown, error) {
	var cents [6]int64
	var residual [6]*big.Rat
	order := []int{0, 1, 2, 3, 4, 5}
	left := total
	for i, value := range parts {
		floor := new(big.Int).Quo(value.Num(), value.Denom())
		if !floor.IsInt64() || !ValidCents(floor.Int64()) {
			return Breakdown{}, ErrRange
		}
		cents[i] = floor.Int64()
		left -= cents[i]
		residual[i] = new(big.Rat).Sub(value, ratio(cents[i], 1))
	}
	if left > int64(len(parts)) || left < -int64(len(parts)) || (left < 0 && !legacy) {
		return Breakdown{}, ErrRange
	}
	sort.SliceStable(order, func(i, j int) bool { return residual[order[i]].Cmp(residual[order[j]]) > 0 })
	if left >= 0 {
		for _, i := range order[:left] {
			cents[i]++
		}
	} else {
		// A legacy floating sum can round below the component floors at
		// large magnitudes. Preserve its total and deduct from the smallest
		// remaining fractions first, reversing the tie order.
		for position := len(order) - 1; position >= 0 && left < 0; position-- {
			i := order[position]
			if cents[i] > 0 {
				cents[i]--
				left++
			}
		}
		if left != 0 {
			return Breakdown{}, ErrRange
		}
	}
	return Breakdown{cents[0], cents[1], cents[2], cents[3], cents[4], cents[5], total}, nil
}
