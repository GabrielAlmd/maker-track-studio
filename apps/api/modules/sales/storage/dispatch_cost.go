package storage

import (
	"reflect"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type CostReceipt struct {
	OperationID uuid.UUID     `json:"operation_id"`
	Ordinals    []CostOrdinal `json:"ordinals"`
}

// CostDispatch records the ordinals charged to a particular physical dispatch.
// Inspected returns release a deterministic suffix of that receipt's remaining
// ordinals. The original charge stays available for historical profitability.
type CostDispatch struct {
	CostReceipt
	Restocks []CostReceipt `json:"restocks,omitempty"`
}

func ordinalCount(ranges []CostOrdinal) int64 {
	var count int64
	for _, r := range ranges {
		count += r.Count
	}
	return count
}

func ordinalSlice(ranges []CostOrdinal, offset, count int64) ([]CostOrdinal, bool) {
	var result []CostOrdinal
	for _, row := range ranges {
		if offset >= row.Count {
			offset -= row.Count
			continue
		}
		take := min(row.Count-offset, count)
		result = append(result, CostOrdinal{Start: row.Start + offset, Count: take})
		offset = 0
		count -= take
		if count == 0 {
			return result, true
		}
	}
	return nil, false
}

func releaseOrdinals(ranges, returned []CostOrdinal) ([]CostOrdinal, bool) {
	current := append([]CostOrdinal(nil), ranges...)
	for _, release := range returned {
		var next []CostOrdinal
		var removed int64
		for _, row := range current {
			from, until := max(row.Start, release.Start), min(row.Start+row.Count, release.Start+release.Count)
			if from >= until {
				next = append(next, row)
				continue
			}
			removed += until - from
			if from > row.Start {
				next = append(next, CostOrdinal{Start: row.Start, Count: from - row.Start})
			}
			if end := row.Start + row.Count; until < end {
				next = append(next, CostOrdinal{Start: until, Count: end - until})
			}
		}
		if removed != release.Count {
			return nil, false
		}
		current = next
	}
	return current, true
}

// RecordCostDispatch and RecordCostRestock run inside the transaction that
// writes the corresponding inventory movement. Replays use the movement ID.
func RecordCostDispatch(tx *gorm.DB, allocationID, operationID uuid.UUID, units int64) error {
	var allocation SalesOrderAllocation
	if err := tx.Take(&allocation, "id = ?", allocationID).Error; err != nil {
		return err
	}
	if allocation.PrintRunItemID == nil || len(allocation.CostOrdinals) == 0 {
		return nil
	}
	var activeShipped int64
	for _, receipt := range allocation.CostDispatches {
		if receipt.OperationID == operationID {
			return nil
		}
		activeShipped += ordinalCount(receipt.Ordinals)
		for _, returned := range receipt.Restocks {
			activeShipped -= ordinalCount(returned.Ordinals)
		}
	}
	ordinals, ok := ordinalSlice(allocation.CostOrdinals, activeShipped, units)
	if !ok {
		return ErrCostOrdinals
	}
	allocation.CostDispatches = append(allocation.CostDispatches, CostDispatch{CostReceipt: CostReceipt{OperationID: operationID, Ordinals: ordinals}})
	return tx.Model(&allocation).Select("cost_dispatches").Updates(&allocation).Error
}

func RecordCostRestock(tx *gorm.DB, allocationID, dispatchID, operationID uuid.UUID, units int64) error {
	var allocation SalesOrderAllocation
	if err := tx.Take(&allocation, "id = ?", allocationID).Error; err != nil {
		return err
	}
	for i := range allocation.CostDispatches {
		dispatch := &allocation.CostDispatches[i]
		if dispatch.OperationID != dispatchID {
			continue
		}
		remaining := ordinalCount(dispatch.Ordinals)
		for _, prior := range dispatch.Restocks {
			if prior.OperationID == operationID {
				return nil
			}
			remaining -= ordinalCount(prior.Ordinals)
		}
		if units > remaining {
			return ErrCostOrdinals
		}
		returned, ok := ordinalSlice(dispatch.Ordinals, remaining-units, units)
		if !ok {
			return ErrCostOrdinals
		}
		allocation.CostOrdinals, ok = releaseOrdinals(allocation.CostOrdinals, returned)
		if !ok {
			return ErrCostOrdinals
		}
		dispatch.Restocks = append(dispatch.Restocks, CostReceipt{OperationID: operationID, Ordinals: returned})
		return tx.Model(&allocation).Select("cost_dispatches", "cost_ordinals").Updates(&allocation).Error
	}
	return nil
}

type OrderDispatchedCost struct {
	OrderActualCost
	ReturnedCents *int64
}

func DispatchedOrderCost(tx *gorm.DB, order SalesOrder) (OrderDispatchedCost, error) {
	result := OrderDispatchedCost{OrderActualCost: OrderActualCost{Covered: len(order.Items) > 0}}
	var credited int64
	for _, item := range order.Items {
		var units int64
		for _, allocation := range item.Allocations {
			if len(allocation.CostDispatches) == 0 || allocation.PrintRunItemID == nil {
				continue
			}
			cost, available, err := RunItemCost(tx, *allocation.PrintRunItemID)
			if err != nil {
				return result, err
			}
			if !available {
				return result, ErrCostOrdinals
			}
			for _, dispatched := range allocation.CostDispatches {
				cents, ok := rangeCost(cost, dispatched.Ordinals)
				count := ordinalCount(dispatched.Ordinals)
				if !ok || cents > costing.MaxCents-result.Cents || count > int64(item.Quantity)-units {
					return result, costing.ErrRange
				}
				units += count
				result.Units += count
				result.Cents += cents
				for _, returned := range dispatched.Restocks {
					value, ok := rangeCost(cost, returned.Ordinals)
					if !ok || value > costing.MaxCents-credited {
						return result, costing.ErrRange
					}
					credited += value
					result.ReturnedCents = &credited
				}
			}
		}
		result.Covered = result.Covered && units == int64(item.Quantity)
	}
	return result, nil
}

func validateCostDispatches(cost productioncost.ItemCost, rows []LotAllocation, movements []inventory.Movement) error {
	type receiptLink struct {
		owner  uuid.UUID
		parent string
		ranges []CostOrdinal
	}
	receipts := make(map[uuid.UUID]receiptLink)
	add := func(receipt CostReceipt, owner uuid.UUID, parent string) bool {
		if receipt.OperationID == uuid.Nil || receipts[receipt.OperationID].owner != uuid.Nil || len(receipt.Ordinals) == 0 {
			return false
		}
		if _, ok := rangeCost(cost, receipt.Ordinals); !ok {
			return false
		}
		receipts[receipt.OperationID] = receiptLink{owner: owner, parent: parent, ranges: receipt.Ordinals}
		return true
	}
	for _, row := range rows {
		for _, dispatch := range row.CostDispatches {
			if !add(dispatch.CostReceipt, row.ID, "") {
				return ErrCostOrdinals
			}
			remaining := ordinalCount(dispatch.Ordinals)
			for _, returned := range dispatch.Restocks {
				n := ordinalCount(returned.Ordinals)
				if n < 1 || n > remaining || !add(returned, row.ID, dispatch.OperationID.String()) {
					return ErrCostOrdinals
				}
				remaining -= n
				want, ok := ordinalSlice(dispatch.Ordinals, remaining, n)
				if !ok || !reflect.DeepEqual(want, returned.Ordinals) {
					return ErrCostOrdinals
				}
			}
		}
	}
	reservations := make(map[string]string)
	active := map[uuid.UUID][]CostOrdinal{}
	var shipped []CostOrdinal
	for _, movement := range movements {
		if movement.Actor != FulfilmentActor {
			continue
		}
		id := movement.OperationID
		switch movement.Kind {
		case "reserve":
			reservations[id.String()] = movement.Reference
		case "dispatch":
			record := receipts[id]
			if record.owner.String() != reservations[movement.Reference] || record.parent != "" ||
				ordinalCount(record.ranges) != movement.Units {
				return ErrCostOrdinals
			}
			for _, row := range record.ranges {
				for _, alreadyShipped := range shipped {
					if row.Start < alreadyShipped.Start+alreadyShipped.Count && alreadyShipped.Start < row.Start+row.Count {
						return ErrCostOrdinals
					}
				}
				shipped = append(shipped, row)
			}
			active[record.owner] = append(active[record.owner], record.ranges...)
			delete(receipts, id)
		case "restock":
			record := receipts[id]
			if record.owner == uuid.Nil || record.parent != movement.Reference || ordinalCount(record.ranges) != movement.Units {
				return ErrCostOrdinals
			}
			var ok bool
			shipped, ok = releaseOrdinals(shipped, record.ranges)
			if !ok {
				return ErrCostOrdinals
			}
			active[record.owner], ok = releaseOrdinals(active[record.owner], record.ranges)
			if !ok {
				return ErrCostOrdinals
			}
			delete(receipts, id)
		}
	}
	for _, row := range rows {
		claims, _ := retainedRanges(row.CostOrdinals, row.ActiveUnits)
		if _, ok := releaseOrdinals(claims, active[row.ID]); !ok {
			return ErrCostOrdinals
		}
	}
	if len(receipts) > 0 {
		return ErrCostOrdinals
	}
	return nil
}
