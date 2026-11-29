package saleshandlers

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	salesdto "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/api"
	salesmodels "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"math"
	"strings"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

var (
	errSalesAllocationItemConflict       = errors.New("Sales Order Item does not belong to this Sales Order")
	errSalesAllocationPrintJobNotFound   = errors.New("Print Job not found")
	errSalesAllocationModelConflict      = errors.New("Sales Order Item and Print Job Models do not match")
	errSalesAllocationItemCapacity       = errors.New("Sales Order Item allocation exceeds ordered quantity")
	errSalesAllocationPrintJobCapacity   = errors.New("Print Job allocation exceeds units printed")
	errSalesAllocationsNotEditable       = errors.New("Sales Order allocations are not editable")
	errSalesAllocationConcurrentConflict = errors.New("Sales allocation changed concurrently")
)

type allocationTotalRow struct {
	PrintJobID     uuid.UUID
	UnitsAllocated int64
}

func activeAllocationTotals(db *gorm.DB, printJobIDs []uuid.UUID, excludeOrderID *uuid.UUID) (map[uuid.UUID]int64, error) {
	totals := make(map[uuid.UUID]int64, len(printJobIDs))
	if len(printJobIDs) == 0 {
		return totals, nil
	}

	query := db.Table("sales_order_allocations AS allocations").
		Select("allocations.print_job_id AS print_job_id, SUM(allocations.units_allocated) AS units_allocated").
		Joins("JOIN sales_order_items AS items ON items.id = allocations.sales_order_item_id").
		Joins("JOIN sales_orders AS orders ON orders.id = items.sales_order_id").
		Where("allocations.print_job_id IN ?", printJobIDs).
		Where("orders.fulfilment_status <> ?", salesmodels.SalesOrderFulfilmentCancelled)
	if excludeOrderID != nil {
		query = query.Where("orders.id <> ?", *excludeOrderID)
	}

	var rows []allocationTotalRow
	if err := query.Group("allocations.print_job_id").Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		totals[row.PrintJobID] = row.UnitsAllocated
	}
	return totals, nil
}

func allocationCapacityDTO(job models.PrintJob, allocated int64) salesdto.PrintJobAllocationCapacityDTO {
	return salesdto.PrintJobAllocationCapacityDTO{
		ID:             job.ID,
		ModelID:        job.ModelID,
		UnitsPrinted:   job.UnitsPrinted,
		UnitsAllocated: allocated,
		UnitsAvailable: int64(job.UnitsPrinted) - allocated,
	}
}

func loadAllocationOrder(db *gorm.DB, orderID uuid.UUID) (salesmodels.SalesOrder, error) {
	var order salesmodels.SalesOrder
	err := db.Preload("Items", func(tx *gorm.DB) *gorm.DB {
		return tx.Order("created_at ASC, id ASC")
	}).Preload("Items.Allocations", func(tx *gorm.DB) *gorm.DB {
		return tx.Order("created_at ASC, id ASC")
	}).First(&order, "id = ?", orderID).Error
	return order, err
}

func allocationRevision(order salesmodels.SalesOrder) string {
	hash := sha256.New()
	fmt.Fprintf(hash, "%s:%d", order.ID, order.UpdatedAt.UnixNano())
	for _, item := range order.Items {
		fmt.Fprintf(hash, "|%s:%s:%d", item.ID, item.ModelID, item.Quantity)
		for _, row := range item.Allocations {
			fmt.Fprintf(hash, ";%s:%d:%d", row.ID, row.UnitsAllocated, row.UpdatedAt.UnixNano())
		}
	}
	return hex.EncodeToString(hash.Sum(nil))
}

func loadSalesOrderAllocationsDTO(db *gorm.DB, orderID uuid.UUID) (salesdto.SalesOrderAllocationsDTO, error) {
	order, err := loadAllocationOrder(db, orderID)
	if err != nil {
		return salesdto.SalesOrderAllocationsDTO{}, err
	}

	jobIDs := make([]uuid.UUID, 0)
	seenJobs := make(map[uuid.UUID]struct{})
	for _, item := range order.Items {
		for _, allocation := range item.Allocations {
			if allocation.PrintJobID == nil {
				continue
			}
			if _, exists := seenJobs[*allocation.PrintJobID]; !exists {
				seenJobs[*allocation.PrintJobID] = struct{}{}
				jobIDs = append(jobIDs, *allocation.PrintJobID)
			}
		}
	}

	jobs := make(map[uuid.UUID]models.PrintJob, len(jobIDs))
	if len(jobIDs) > 0 {
		var records []models.PrintJob
		if err := db.Where("id IN ?", jobIDs).Find(&records).Error; err != nil {
			return salesdto.SalesOrderAllocationsDTO{}, err
		}
		for _, job := range records {
			jobs[job.ID] = job
		}
	}
	totals, err := activeAllocationTotals(db, jobIDs, nil)
	if err != nil {
		return salesdto.SalesOrderAllocationsDTO{}, err
	}

	result := salesdto.SalesOrderAllocationsDTO{
		Revision:     allocationRevision(order),
		SalesOrderID: order.ID,
		Items:        make([]salesdto.SalesOrderItemAllocationsDTO, 0, len(order.Items)),
	}
	for _, item := range order.Items {
		itemDTO := salesdto.SalesOrderItemAllocationsDTO{
			SalesOrderItemID: item.ID,
			Quantity:         item.Quantity,
			Allocations:      make([]salesdto.SalesOrderAllocationDTO, 0, len(item.Allocations)),
		}
		for _, allocation := range item.Allocations {
			allocationDTO := salesdto.SalesOrderAllocationDTO{
				ID:                  allocation.ID,
				SalesOrderItemID:    allocation.SalesOrderItemID,
				PrintJobID:          allocation.PrintJobID,
				PrintRunItemID:      allocation.PrintRunItemID,
				UnitsAllocated:      allocation.UnitsAllocated,
				ProductionCostCents: allocation.ProductionCostCents,
				CreatedAt:           allocation.CreatedAt,
				UpdatedAt:           allocation.UpdatedAt,
			}
			itemDTO.UnitsAllocated += int64(allocation.UnitsAllocated)
			if allocation.PrintJobID != nil {
				if job, exists := jobs[*allocation.PrintJobID]; exists {
					capacity := allocationCapacityDTO(job, totals[job.ID])
					allocationDTO.PrintJob = &capacity
				}
			}
			itemDTO.Allocations = append(itemDTO.Allocations, allocationDTO)
		}
		itemDTO.UnitsAvailable = int64(item.Quantity) - itemDTO.UnitsAllocated
		result.Items = append(result.Items, itemDTO)
	}
	return result, nil
}

func replaceSalesOrderAllocations(db *gorm.DB, orderID uuid.UUID, input salesdto.SalesOrderAllocationsRequest) (salesdto.SalesOrderAllocationsDTO, error) {
	var result salesdto.SalesOrderAllocationsDTO
	err := db.Transaction(func(tx *gorm.DB) error {
		// SQLite permits one writer. Taking its writer lock before any capacity
		// read serializes allocation checks across different Sales Orders too.
		if err := tx.Exec(
			"UPDATE sales_orders SET updated_at = updated_at WHERE id = ?",
			orderID,
		).Error; err != nil {
			return err
		}

		order, err := loadAllocationOrder(tx, orderID)
		if err != nil {
			return err
		}
		if order.IsV2() {
			return errFormalOrder
		}
		if order.FulfilmentStatus == salesmodels.SalesOrderFulfilmentCompleted ||
			order.FulfilmentStatus == salesmodels.SalesOrderFulfilmentCancelled {
			return errSalesAllocationsNotEditable
		}

		if input.ExpectedRevision != "" && input.ExpectedRevision != allocationRevision(order) {
			return errSalesAllocationConcurrentConflict
		}

		itemsByID := make(map[uuid.UUID]salesmodels.SalesOrderItem, len(order.Items))
		var existing []salesmodels.SalesOrderAllocation
		for _, item := range order.Items {
			itemsByID[item.ID] = item
			existing = append(existing, item.Allocations...)
		}

		jobIDs := make([]uuid.UUID, 0, len(input.Allocations))
		seenJobs := make(map[uuid.UUID]struct{}, len(input.Allocations))
		for _, requested := range input.Allocations {
			if _, exists := itemsByID[requested.SalesOrderItemID]; !exists {
				return errSalesAllocationItemConflict
			}
			if _, exists := seenJobs[requested.PrintJobID]; !exists {
				seenJobs[requested.PrintJobID] = struct{}{}
				jobIDs = append(jobIDs, requested.PrintJobID)
			}
		}

		jobsByID := make(map[uuid.UUID]models.PrintJob, len(jobIDs))
		if len(jobIDs) > 0 {
			var jobs []models.PrintJob
			if err := tx.Where("id IN ?", jobIDs).Find(&jobs).Error; err != nil {
				return err
			}
			for _, job := range jobs {
				jobsByID[job.ID] = job
			}
			if len(jobsByID) != len(jobIDs) {
				return errSalesAllocationPrintJobNotFound
			}
		}

		itemTotals := make(map[uuid.UUID]int64, len(order.Items))
		jobTotals := make(map[uuid.UUID]int64, len(jobIDs))
		for _, requested := range input.Allocations {
			item := itemsByID[requested.SalesOrderItemID]
			job := jobsByID[requested.PrintJobID]
			if job.WorkflowVersion > 1 || item.ModelID == nil || job.ModelID == nil || *item.ModelID != *job.ModelID {
				return errSalesAllocationModelConflict
			}
			units := int64(requested.UnitsAllocated)
			if units > math.MaxInt64-itemTotals[item.ID] || units > math.MaxInt64-jobTotals[job.ID] {
				return errSalesAllocationItemCapacity
			}
			itemTotals[item.ID] += units
			jobTotals[job.ID] += units
			if itemTotals[item.ID] > int64(item.Quantity) {
				return errSalesAllocationItemCapacity
			}
		}

		otherTotals, err := activeAllocationTotals(tx, jobIDs, &orderID)
		if err != nil {
			return err
		}
		for jobID, requestedUnits := range jobTotals {
			job := jobsByID[jobID]
			if requestedUnits > math.MaxInt64-otherTotals[jobID] ||
				otherTotals[jobID]+requestedUnits > int64(job.UnitsPrinted) {
				return errSalesAllocationPrintJobCapacity
			}
		}

		byPair := map[string]salesmodels.SalesOrderAllocation{}
		for _, a := range existing {
			if a.PrintJobID != nil {
				byPair[allocationPairKey(a.SalesOrderItemID, *a.PrintJobID)] = a
			}
		}
		keep := map[uuid.UUID]bool{}
		for _, request := range input.Allocations {
			key := allocationPairKey(request.SalesOrderItemID, request.PrintJobID)
			if prior, ok := byPair[key]; ok {
				keep[prior.ID] = true
				if prior.UnitsAllocated != request.UnitsAllocated {
					if err := tx.Model(&prior).Update("units_allocated", request.UnitsAllocated).Error; err != nil {
						return err
					}
				}
				continue
			}
			row := salesmodels.SalesOrderAllocation{SalesOrderItemID: request.SalesOrderItemID, PrintJobID: &request.PrintJobID, UnitsAllocated: request.UnitsAllocated}
			if err := tx.Create(&row).Error; err != nil {
				return err
			}
		}
		for _, a := range existing {
			if !keep[a.ID] {
				if err := tx.Delete(&a).Error; err != nil {
					return err
				}
			}
		}
		// Read the saved response before releasing the writer lock so a
		// competing allocation cannot lock the tables after we have committed.
		result, err = loadSalesOrderAllocationsDTO(tx, orderID)
		return err
	})
	if err != nil {
		if isSQLiteAllocationLockError(err) {
			return salesdto.SalesOrderAllocationsDTO{}, errSalesAllocationConcurrentConflict
		}
		return salesdto.SalesOrderAllocationsDTO{}, err
	}
	return result, nil
}

func isSQLiteAllocationLockError(err error) bool {
	message := strings.ToLower(err.Error())
	return strings.Contains(message, "database is locked") ||
		strings.Contains(message, "database table is locked")
}

func loadPrintJobAllocationsDTO(db *gorm.DB, printJobID uuid.UUID) (salesdto.PrintJobAllocationsDTO, error) {
	var job models.PrintJob
	if err := db.First(&job, "id = ?", printJobID).Error; err != nil {
		return salesdto.PrintJobAllocationsDTO{}, err
	}

	totals, err := activeAllocationTotals(db, []uuid.UUID{printJobID}, nil)
	if err != nil {
		return salesdto.PrintJobAllocationsDTO{}, err
	}

	type usageRow struct {
		AllocationID     uuid.UUID
		SalesOrderID     uuid.UUID
		SalesOrderItemID uuid.UUID
		OrderReference   string
		UnitsAllocated   int
	}
	var rows []usageRow
	if err := db.Table("sales_order_allocations AS allocations").
		Select(`allocations.id AS allocation_id,
			orders.id AS sales_order_id,
			items.id AS sales_order_item_id,
			orders.reference AS order_reference,
			allocations.units_allocated AS units_allocated`).
		Joins("JOIN sales_order_items AS items ON items.id = allocations.sales_order_item_id").
		Joins("JOIN sales_orders AS orders ON orders.id = items.sales_order_id").
		Where("allocations.print_job_id = ?", printJobID).
		Where("orders.fulfilment_status <> ?", salesmodels.SalesOrderFulfilmentCancelled).
		Order("orders.order_date ASC, orders.id ASC, allocations.created_at ASC, allocations.id ASC").
		Scan(&rows).Error; err != nil {
		return salesdto.PrintJobAllocationsDTO{}, err
	}

	result := salesdto.PrintJobAllocationsDTO{
		PrintJob: allocationCapacityDTO(job, totals[printJobID]),
		UsedBy:   make([]salesdto.PrintJobAllocationUsageDTO, 0, len(rows)),
	}
	for _, row := range rows {
		result.UsedBy = append(result.UsedBy, salesdto.PrintJobAllocationUsageDTO{
			AllocationID:     row.AllocationID,
			SalesOrderID:     row.SalesOrderID,
			SalesOrderItemID: row.SalesOrderItemID,
			OrderReference:   row.OrderReference,
			UnitsAllocated:   row.UnitsAllocated,
		})
	}
	return result, nil
}

func allocationPairKey(itemID, printJobID uuid.UUID) string {
	return fmt.Sprintf("%s:%s", itemID, printJobID)
}
