// Package costing implements production costing and checked monetary arithmetic.
// It operates on supplied inputs and has no database or HTTP dependencies.
package costing

import (
	"math/big"
	"math/bits"
)

const (
	MaxCents    = 1<<53 - 1
	BasisPoints = 10_000
)

func ValidCents(value int64) bool { return value >= 0 && value <= MaxCents }

// Portion returns the quotient and remainder of a nonnegative proportion.
func Portion(amount, numerator, denominator int64) (int64, int64, bool) {
	if amount < 0 || numerator < 0 || denominator <= 0 {
		return 0, 0, false
	}
	hi, lo := bits.Mul64(uint64(amount), uint64(numerator))
	if hi >= uint64(denominator) {
		return 0, 0, false
	}
	whole, remainder := bits.Div64(hi, lo, uint64(denominator))
	if whole > MaxCents {
		return 0, 0, false
	}
	return int64(whole), int64(remainder), true
}

func RoundPortion(amount, numerator, denominator int64) (int64, bool) {
	whole, remainder, ok := Portion(amount, numerator, denominator)
	if remainder >= denominator-remainder && ok {
		whole++
	}
	return whole, ok && ValidCents(whole)
}

// Percent rounds a signed ratio to basis points, with ties away from zero.
// The caller chooses whether the denominator is net revenue or cost.
func Percent(profit, denominator int64) (int64, bool) {
	if denominator <= 0 {
		return 0, false
	}
	ratio := new(big.Rat).SetFrac64(profit, denominator)
	ratio.Mul(ratio, new(big.Rat).SetInt64(BasisPoints))
	points := rounded(ratio)
	return points.Int64(), points.IsInt64()
}

func DisplayPercent(profit, denominator int64) (int64, bool) {
	value, ok := Percent(profit, denominator)
	return value, ok && value >= -MaxCents && value <= MaxCents
}

func rounded(value *big.Rat) *big.Int {
	numerator := new(big.Int).Abs(value.Num())
	quotient, remainder := new(big.Int), new(big.Int)
	quotient.QuoRem(numerator, value.Denom(), remainder)
	if remainder.Lsh(remainder, 1).Cmp(value.Denom()) >= 0 {
		quotient.Add(quotient, big.NewInt(1))
	}
	if value.Sign() < 0 {
		quotient.Neg(quotient)
	}
	return quotient
}

func roundedCents(value *big.Rat) (int64, bool) {
	cents := rounded(value)
	return cents.Int64(), cents.IsInt64() && ValidCents(cents.Int64())
}

// ParseEuroCents parses decimal euros and rounds to a signed cent, with ties
// away from zero. It also preserves exact cent amounts in report formatting.
func ParseEuroCents(value string) (int64, bool) {
	amount, valid := new(big.Rat).SetString(value)
	if !valid {
		return 0, false
	}
	cents := rounded(amount.Mul(amount, new(big.Rat).SetInt64(100)))
	return cents.Int64(), cents.IsInt64()
}
