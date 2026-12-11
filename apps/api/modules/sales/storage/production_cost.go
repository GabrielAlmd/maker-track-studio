package storage

import (
	"cmp"
	"errors"
	"slices"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type CostOrdinal struct {
	Start int64 `json:"start"`
	Count int64 `json:"count"`
}

var ErrCostOrdinals = errors.New("The run no longer has sufficient unallocated cost ranges")

type LotAllocation struct {
	SalesOrderAllocation
	ActiveUnits int64
}

func allocationClaims(tx *gorm.DB) *gorm.DB {
	return tx.Table("sales_order_allocations AS link").
		Joins("JOIN sales_order_items AS line ON line.id = link.sales_order_item_id").
		Joins("JOIN sales_orders AS orders ON orders.id = line.sales_order_id")
}

func lotAllocations(tx *gorm.DB, item uuid.UUID) ([]LotAllocation, error) {
	var allocations []LotAllocation
	err := allocationClaims(tx).Select("link.*, "+AllocationCapacitySQL+" AS active_units").
		Where("link.print_run_item_id = ?", item).Scan(&allocations).Error
	return allocations, err
}

func RunItemCost(tx *gorm.DB, id uuid.UUID) (productioncost.ItemCost, bool, error) {
	var item models.PrintRunItem
	if err := tx.Select("id", "print_run_id").Take(&item, "id = ?", id).Error; err != nil {
		return productioncost.ItemCost{}, false, err
	}
	var run models.PrintRun
	if err := tx.Preload("Items").Preload("Materials").Take(&run, "id = ?", item.PrintRunID).Error; err != nil {
		return productioncost.ItemCost{}, false, err
	}
	result, err := productioncost.Run(run)
	if err != nil {
		return productioncost.ItemCost{}, false, nil
	}
	cost, found := result.Items[id]
	return cost, found && cost.Accepted > 0, nil
}

func retainedRanges(ranges []CostOrdinal, units int64) ([]CostOrdinal, int64) {
	kept := make([]CostOrdinal, 0, len(ranges))
	for _, ordinal := range ranges {
		if units <= 0 {
			break
		}
		ordinal.Count = min(ordinal.Count, units)
		kept = append(kept, ordinal)
		units -= ordinal.Count
	}
	return kept, units
}

func rangeCost(cost productioncost.ItemCost, ranges []CostOrdinal) (int64, bool) {
	var total int64
	for _, ordinal := range ranges {
		cents, ok := cost.OrdinalCents(ordinal.Start, ordinal.Count)
		if !ok || cents > costing.MaxCents-total {
			return 0, false
		}
		total += cents
	}
	return total, true
}

func ValidateCostOrdinals(tx *gorm.DB, lot uuid.UUID) error {
	cost, available, err := RunItemCost(tx, lot)
	if err != nil {
		return err
	}
	if !available {
		return ErrCostOrdinals
	}
	rows, err := lotAllocations(tx, lot)
	if err != nil {
		return err
	}
	lots, err := inventory.OutputLots(tx, []uuid.UUID{lot})
	if err != nil {
		return err
	}
	if err := validateCostDispatches(cost, rows, lots[lot].Movements); err != nil {
		return err
	}
	var active []CostOrdinal
	for _, row := range rows {
		var count int64
		for _, ordinal := range row.CostOrdinals {
			if _, valid := cost.OrdinalCents(ordinal.Start, ordinal.Count); !valid ||
				ordinal.Count > int64(row.UnitsAllocated)-count {
				return ErrCostOrdinals
			}
			count += ordinal.Count
		}
		kept, missing := retainedRanges(row.CostOrdinals, row.ActiveUnits)
		if missing != 0 {
			return ErrCostOrdinals
		}
		active = append(active, kept...)
	}
	slices.SortFunc(active, func(a, b CostOrdinal) int { return cmp.Compare(a.Start, b.Start) })
	var next int64 = 1
	for _, ordinal := range active {
		if ordinal.Start < next {
			return ErrCostOrdinals
		}
		next = ordinal.Start + ordinal.Count
	}
	return nil
}

// AssignCostOrdinals is called while holding SQLite's writer lock. Preserve
// the oldest claims when shrinking a link or reusing inspected returned stock.
func AssignCostOrdinals(tx *gorm.DB, allocation *SalesOrderAllocation, next int64) error {
	if allocation.PrintRunItemID == nil {
		return nil
	}
	cost, available, err := RunItemCost(tx, *allocation.PrintRunItemID)
	if err != nil || !available {
		return err
	}
	allocations, err := lotAllocations(tx, *allocation.PrintRunItemID)
	if err != nil {
		return err
	}
	var occupied, kept []CostOrdinal
	need := next
	for _, row := range allocations {
		if row.ID == allocation.ID {
			net := max(0, next-(int64(row.UnitsAllocated)-row.ActiveUnits))
			keep := min(row.ActiveUnits, net)
			var missing int64
			kept, missing = retainedRanges(row.CostOrdinals, keep)
			if missing != 0 || keep < 0 {
				return ErrCostOrdinals
			}
			need = net - keep
			occupied = append(occupied, kept...)
		} else {
			prior, missing := retainedRanges(row.CostOrdinals, row.ActiveUnits)
			if missing != 0 {
				return ErrCostOrdinals
			}
			occupied = append(occupied, prior...)
		}
	}
	slices.SortFunc(occupied, func(a, b CostOrdinal) int { return cmp.Compare(a.Start, b.Start) })
	start := int64(1)
	for _, existing := range occupied {
		if existing.Start < start || existing.Count < 1 || existing.Count > cost.Accepted-existing.Start+1 {
			return ErrCostOrdinals
		}
		if count := min(need, existing.Start-start); count > 0 {
			kept = append(kept, CostOrdinal{Start: start, Count: count})
			need -= count
		}
		start = existing.Start + existing.Count
	}
	if need > 0 {
		if need > cost.Accepted-start+1 {
			return ErrCostOrdinals
		}
		kept = append(kept, CostOrdinal{Start: start, Count: need})
	}
	allocation.CostOrdinals = kept
	return nil
}

type OrderActualCost struct {
	Units   int64
	Cents   int64
	Covered bool
}

// ActualOrderCost counts current attributable supply and only exposes a
// complete total when every ordered line has verified costed output.
func ActualOrderCost(tx *gorm.DB, order SalesOrder) (OrderActualCost, error) {
	result := OrderActualCost{Covered: len(order.Items) > 0 && order.FulfilmentStatus != SalesOrderFulfilmentCancelled}
	var ids []uuid.UUID
	for _, line := range order.Items {
		for _, allocation := range line.Allocations {
			if allocation.PrintRunItemID != nil && len(allocation.CostOrdinals) > 0 {
				ids = append(ids, allocation.ID)
			}
		}
	}
	active := make(map[uuid.UUID]int64, len(ids))
	if len(ids) > 0 {
		var rows []struct {
			ID    uuid.UUID
			Units int64
		}
		if err := allocationClaims(tx).Select("link.id, "+AllocationCapacitySQL+" AS units").
			Where("link.id IN ?", ids).Scan(&rows).Error; err != nil {
			return result, err
		}
		for _, row := range rows {
			active[row.ID] = row.Units
		}
	}
	costs := map[uuid.UUID]productioncost.ItemCost{}
	for _, line := range order.Items {
		var units int64
		for _, allocation := range line.Allocations {
			if allocation.PrintRunItemID == nil || len(allocation.CostOrdinals) == 0 {
				result.Covered = false
				continue
			}
			id := *allocation.PrintRunItemID
			cost, exists := costs[id]
			if !exists {
				var err error
				cost, _, err = RunItemCost(tx, id)
				if err != nil {
					return result, err
				}
				costs[id] = cost
			}
			count, found := active[allocation.ID]
			ranges, missing := retainedRanges(allocation.CostOrdinals, count)
			cents, valid := rangeCost(cost, ranges)
			if !found || cost.Accepted < 1 || missing != 0 || !valid || count < 0 || count > int64(line.Quantity)-units {
				result.Covered = false
				continue
			}
			if cents > costing.MaxCents-result.Cents || count > costing.MaxCents-result.Units {
				return result, costing.ErrRange
			}
			result.Cents += cents
			result.Units += count
			units += count
		}
		result.Covered = result.Covered && units == int64(line.Quantity)
	}
	return result, nil
}

// FreezeDispatchedProduction records the original actual total after full
// dispatch. Inspected returns can release ordinals without rewriting it.
func FreezeDispatchedProduction(tx *gorm.DB, id uuid.UUID) error {
	var order SalesOrder
	if err := tx.Preload("Items.Allocations").Take(&order, "id = ?", id).Error; err != nil {
		return err
	}
	if order.ProductionCostCents != nil {
		return nil
	}
	dispatched, err := DispatchedOrderCost(tx, order)
	if err != nil || !dispatched.Covered {
		return err
	}
	return tx.Model(&SalesOrder{}).Where("id = ? AND production_cost_cents IS NULL", id).
		Update("production_cost_cents", dispatched.Cents).Error
}
