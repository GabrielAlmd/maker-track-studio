package saleshandlers

import (
	"errors"
	"fmt"
	"math"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	salesdto "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/api"
	salesmodels "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

var errSalesMoneyOverflow = errors.New("Sales monetary calculation exceeds supported range")

func calculateSalesOrderProfitability(db *gorm.DB, order salesmodels.SalesOrder, cfg map[string]float64) (salesdto.SalesOrderProfitabilityDTO, error) {
	if order.FulfilmentStatus == salesmodels.SalesOrderFulfilmentCompleted {
		return calculateFrozenSalesOrderProfitability(order)
	}
	if order.IsV2() {
		return businessProfitability(db, order)
	}
	return calculateLiveSalesOrderProfitability(order, cfg)
}

func businessProfitability(db *gorm.DB, order salesmodels.SalesOrder) (salesdto.SalesOrderProfitabilityDTO, error) {
	revenue, err := salesOrderRevenueCents(order)
	if err != nil {
		return salesdto.SalesOrderProfitabilityDTO{}, err
	}
	additional, err := salesOrderAdditionalCostsCents(order)
	if err != nil {
		return salesdto.SalesOrderProfitabilityDTO{}, err
	}
	result := salesdto.SalesOrderProfitabilityDTO{
		State: "calculated", RevenueCents: revenue, AdditionalCostsCents: additional,
		Margin: salesdto.SalesMarginDTO{State: "not_calculated", Reason: "Revenue is zero"},
	}
	if order.ProductionCostCents != nil {
		result.CostBasis = "actual_frozen"
		return setLiveSalesTotals(result, *order.ProductionCostCents)
	}
	actual, err := salesmodels.ActualOrderCost(db, order)
	if err != nil {
		return result, err
	}
	if !actual.Covered {
		return unavailableSalesProfitability(result, "Production costs for Business orders are unavailable"), nil
	}
	result.CostBasis = "actual"
	return setLiveSalesTotals(result, actual.Cents)
}

func calculateLiveSalesOrderProfitability(order salesmodels.SalesOrder, cfg map[string]float64) (salesdto.SalesOrderProfitabilityDTO, error) {
	result, _, err := resolveLiveSalesOrderProfitability(order, cfg)
	return result, err
}

func resolveLiveSalesOrderProfitability(
	order salesmodels.SalesOrder,
	cfg map[string]float64,
) (salesdto.SalesOrderProfitabilityDTO, map[uuid.UUID]int64, error) {
	revenue, err := salesOrderRevenueCents(order)
	if err != nil {
		return salesdto.SalesOrderProfitabilityDTO{}, nil, err
	}
	additional, err := salesOrderAdditionalCostsCents(order)
	if err != nil {
		return salesdto.SalesOrderProfitabilityDTO{}, nil, err
	}

	result := salesdto.SalesOrderProfitabilityDTO{
		State:                "calculated",
		RevenueCents:         revenue,
		AdditionalCostsCents: additional,
		Margin:               salesdto.SalesMarginDTO{State: "not_calculated", Reason: "Revenue is zero"},
	}
	if order.IsV2() {
		return unavailableSalesProfitability(result, "Production costs for Business orders are unavailable"), nil, nil
	}
	allocationCosts := make(map[uuid.UUID]int64)

	var production int64
	jobCosts := make(map[uuid.UUID]int64)
	for _, item := range order.Items {
		for _, allocation := range item.Allocations {
			if allocation.PrintJobID == nil || allocation.PrintJob == nil {
				return unavailableSalesProfitability(result, "A referenced Print Job is unavailable"), nil, nil
			}
			job := *allocation.PrintJob
			if job.UnitsPrinted <= 0 {
				return unavailableSalesProfitability(result, fmt.Sprintf("Print Job %s has no printable units", job.ID)), nil, nil
			}

			jobCostCents, exists := jobCosts[job.ID]
			if !exists {
				cost, err := productioncost.Job(job, cfg)
				if err != nil {
					return unavailableSalesProfitability(result, fmt.Sprintf("Print Job %s: %s", job.ID, err)), nil, nil
				}
				jobCostCents = cost.Total
				jobCosts[job.ID] = jobCostCents
			}

			allocatedCost, ok := proportionalCostCents(
				jobCostCents,
				int64(allocation.UnitsAllocated),
				int64(job.UnitsPrinted),
			)
			if !ok {
				return salesdto.SalesOrderProfitabilityDTO{}, nil, errSalesMoneyOverflow
			}
			production, ok = checkedAddInt64(production, allocatedCost)
			if !ok {
				return salesdto.SalesOrderProfitabilityDTO{}, nil, errSalesMoneyOverflow
			}
			allocationCosts[allocation.ID] = allocatedCost
		}
	}

	result, err = setLiveSalesTotals(result, production)
	return result, allocationCosts, err
}

func setLiveSalesTotals(result salesdto.SalesOrderProfitabilityDTO, production int64) (salesdto.SalesOrderProfitabilityDTO, error) {
	total, ok := checkedAddInt64(production, result.AdditionalCostsCents)
	if !ok {
		return salesdto.SalesOrderProfitabilityDTO{}, errSalesMoneyOverflow
	}
	netProfit, ok := checkedSubtractInt64(result.RevenueCents, total)
	if !ok {
		return salesdto.SalesOrderProfitabilityDTO{}, errSalesMoneyOverflow
	}
	result.ProductionCostCents = int64Pointer(production)
	result.TotalCostCents = int64Pointer(total)
	result.NetProfitCents = int64Pointer(netProfit)
	if result.RevenueCents > 0 {
		basisPoints, ok := costing.DisplayPercent(netProfit, result.RevenueCents)
		if !ok {
			result.Margin = salesdto.SalesMarginDTO{State: "not_calculated", Reason: "Margin exceeds the supported range"}
			return result, nil
		}
		margin := float64(basisPoints) / 100
		result.Margin = salesdto.SalesMarginDTO{State: "calculated", Percent: &margin}
	}
	return result, nil
}

func calculateFrozenSalesOrderProfitability(order salesmodels.SalesOrder) (salesdto.SalesOrderProfitabilityDTO, error) {
	revenue, err := salesOrderRevenueCents(order)
	if err != nil {
		return salesdto.SalesOrderProfitabilityDTO{}, err
	}
	additional, err := salesOrderAdditionalCostsCents(order)
	if err != nil {
		return salesdto.SalesOrderProfitabilityDTO{}, err
	}
	result := salesdto.SalesOrderProfitabilityDTO{
		State:                "calculated",
		RevenueCents:         revenue,
		AdditionalCostsCents: additional,
		Margin:               salesdto.SalesMarginDTO{State: "not_calculated", Reason: "Revenue is zero"},
	}
	if order.ProductionCostCents == nil || order.TotalCostCents == nil || order.NetProfitCents == nil {
		return unavailableSalesProfitability(result, "Completed Sales Order cost snapshot is unavailable"), nil
	}
	result.ProductionCostCents = int64Pointer(*order.ProductionCostCents)
	result.TotalCostCents = int64Pointer(*order.TotalCostCents)
	result.NetProfitCents = int64Pointer(*order.NetProfitCents)
	if revenue > 0 {
		if order.MarginBasisPoints == nil {
			return unavailableSalesProfitability(result, "Completed Sales Order margin snapshot is unavailable"), nil
		}
		margin := float64(*order.MarginBasisPoints) / 100
		result.Margin = salesdto.SalesMarginDTO{State: "calculated", Percent: &margin}
	}
	return result, nil
}

func unavailableSalesProfitability(
	base salesdto.SalesOrderProfitabilityDTO,
	reason string,
) salesdto.SalesOrderProfitabilityDTO {
	base.State = "not_calculated"
	base.Reason = reason
	base.Margin = salesdto.SalesMarginDTO{State: "not_calculated", Reason: reason}
	return base
}

func salesOrderRevenueCents(order salesmodels.SalesOrder) (int64, error) {
	var revenue int64
	for _, item := range order.Items {
		line, ok := checkedMultiplyNonnegative(item.UnitPriceCents, int64(item.Quantity))
		if !ok {
			return 0, errSalesMoneyOverflow
		}
		if item.DiscountCents < 0 || item.DiscountCents > line {
			return 0, errSalesMoneyOverflow
		}
		revenue, ok = checkedAddInt64(revenue, line-item.DiscountCents)
		if !ok {
			return 0, errSalesMoneyOverflow
		}
	}
	return revenue, nil
}

func salesOrderAdditionalCostsCents(order salesmodels.SalesOrder) (int64, error) {
	var total int64
	for _, value := range []int64{
		order.PackagingCostCents,
		order.ShippingCostCents,
		order.PlatformFeeCents,
		order.OtherCostCents,
	} {
		var ok bool
		total, ok = checkedAddInt64(total, value)
		if !ok {
			return 0, errSalesMoneyOverflow
		}
	}
	return total, nil
}

// Legacy Sales rounds each allocation independently for compatibility.
func proportionalCostCents(totalCostCents, allocatedUnits, unitsPrinted int64) (int64, bool) {
	return costing.RoundPortion(totalCostCents, allocatedUnits, unitsPrinted)
}

func checkedMultiplyNonnegative(left, right int64) (int64, bool) {
	if left < 0 || right < 0 {
		return 0, false
	}
	if left != 0 && right > math.MaxInt64/left {
		return 0, false
	}
	return left * right, true
}

func checkedAddInt64(left, right int64) (int64, bool) {
	if (right > 0 && left > math.MaxInt64-right) ||
		(right < 0 && left < math.MinInt64-right) {
		return 0, false
	}
	return left + right, true
}

func checkedSubtractInt64(left, right int64) (int64, bool) {
	if (right > 0 && left < math.MinInt64+right) ||
		(right < 0 && left > math.MaxInt64+right) {
		return 0, false
	}
	return left - right, true
}

func int64Pointer(value int64) *int64 {
	return &value
}
