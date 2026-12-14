package budget

import (
	"bytes"
	"sort"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
)

const basisPoints = costing.BasisPoints

type PriceSelection struct {
	Mode  string `json:"mode"`
	Value *int64 `json:"value"`
}

type Discount struct {
	Mode  string `json:"mode,omitempty"`
	Value int64  `json:"value,omitempty"`
}

func priceMultiplier(selection PriceSelection) (numerator, denominator int64, valid bool) {
	if selection.Value == nil || !validMoney(*selection.Value) {
		return 0, 0, false
	}
	value := *selection.Value
	switch selection.Mode {
	case "markup":
		return basisPoints + value, basisPoints, true
	case "margin":
		if value < basisPoints {
			return basisPoints, basisPoints - value, true
		}
	}
	return 0, 0, false
}

func unitPrice(cost int64, selection PriceSelection) (int64, bool) {
	if selection.Mode == "manual" {
		if selection.Value != nil && validMoney(*selection.Value) {
			return *selection.Value, true
		}
		return 0, false
	}
	numerator, denominator, ok := priceMultiplier(selection)
	if !ok || cost <= 0 {
		return 0, false
	}
	return costing.RoundPortion(cost, numerator, denominator)
}

func estimatedUnitPrice(item Item, selection PriceSelection) (int64, bool) {
	if selection.Mode == "manual" || item.Sources.CalculatorVersion == costing.LegacyVersion {
		return unitPrice(item.Estimate.UnitCents, selection)
	}
	numerator, denominator, ok := priceMultiplier(selection)
	if !ok {
		return 0, false
	}
	input, err := costInputs(item.ItemInput, item.Sources)
	if err != nil {
		return 0, false
	}
	estimate, err := exactEstimate(item.ItemInput, item.Sources, input)
	if err != nil {
		return 0, false
	}
	return estimate.Price(numerator, denominator)
}

func appliedDiscount(subtotal int64, discount Discount) (int64, bool) {
	switch discount.Mode {
	case "":
		return 0, discount.Value == 0
	case "fixed":
		return discount.Value, discount.Value >= 0 && discount.Value <= subtotal
	case "percent":
		if discount.Value >= 0 && discount.Value <= basisPoints {
			return costing.RoundPortion(subtotal, discount.Value, basisPoints)
		}
	}
	return 0, false
}

// The sum of the allocations exactly matches the order discount. Allocate
// whole cents first, then the remaining cents by largest proportional remainder.
func allocateOrderDiscount(lines []ProposalLine, subtotal, discount int64) {
	if discount == 0 {
		return
	}
	type share struct {
		index     int
		remainder int64
	}
	shares := make([]share, len(lines))
	leftover := discount
	for i, line := range lines {
		whole, remainder, _ := costing.Portion(line.NetCents, discount, subtotal)
		lines[i].OrderDiscountCents = whole
		leftover -= whole
		shares[i] = share{i, remainder}
	}
	sort.Slice(shares, func(i, j int) bool {
		first, second := shares[i], shares[j]
		if first.remainder != second.remainder {
			return first.remainder > second.remainder
		}
		return bytes.Compare(lines[first.index].BudgetLineID[:], lines[second.index].BudgetLineID[:]) < 0
	})
	for _, share := range shares[:leftover] {
		lines[share.index].OrderDiscountCents++
	}
	for i := range lines {
		lines[i].NetCents -= lines[i].OrderDiscountCents
	}
}

func percentOf(profit, denominator int64) *float64 {
	points, ok := costing.Percent(profit, denominator)
	if !ok {
		return nil
	}
	value := float64(points) / 100
	return &value
}
