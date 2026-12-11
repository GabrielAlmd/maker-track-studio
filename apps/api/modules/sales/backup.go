package sales

import (
	"errors"
	"fmt"
	"strings"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	salesmodels "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type backupData struct {
	business    budget.Backup
	channels    []salesmodels.SalesChannel
	orders      []salesmodels.SalesOrder
	items       []salesmodels.SalesOrderItem
	allocations []salesmodels.SalesOrderAllocation
	plans       []salesmodels.SalesProductionPlan
	attachments []salesmodels.OrderAttachment
	events      []salesmodels.OrderEvent
}

func (Module) ValidateBackup(sourceDB *gorm.DB, schemaVersion int) (any, error) {
	var data backupData
	business, err := budget.ReadBackup(sourceDB, schemaVersion)
	if err != nil {
		return data, err
	}
	data.business = business
	if schemaVersion < 4 {
		return data, data.validateDocuments(sourceDB, schemaVersion)
	}
	for _, table := range []any{&salesmodels.SalesChannel{}, &salesmodels.SalesOrder{}, &salesmodels.SalesOrderItem{}, &salesmodels.SalesOrderAllocation{}} {
		if !sourceDB.Migrator().HasTable(table) {
			return data, errors.New("Backup is missing Sales data")
		}
	}

	if schemaVersion >= 18 && !sourceDB.Migrator().HasColumn(&salesmodels.SalesOrder{}, "quick_sale_cents") {
		return data, errors.New("Backup is missing Quick Sale data")
	}
	if err := sourceDB.Order("created_at asc").Find(&data.channels).Error; err != nil {
		return data, errors.New("Backup Sales Channels could not be read")
	}
	if err := sourceDB.Order("created_at asc").Find(&data.orders).Error; err != nil {
		return data, errors.New("Backup Sales Orders could not be read")
	}
	if err := sourceDB.Order("created_at asc").Find(&data.items).Error; err != nil {
		return data, errors.New("Backup Sales Order Items could not be read")
	}
	if err := sourceDB.Order("created_at asc").Find(&data.allocations).Error; err != nil {
		return data, errors.New("Backup Sales Order Allocations could not be read")
	}

	var modelsList []models.Model
	if err := sourceDB.Find(&modelsList).Error; err != nil {
		return data, errors.New("Backup Models could not be read")
	}
	var printJobs []models.PrintJob
	if err := sourceDB.Find(&printJobs).Error; err != nil {
		return data, errors.New("Backup Print Jobs could not be read")
	}

	channelIDs := make(map[uuid.UUID]struct{}, len(data.channels))
	for _, channel := range data.channels {
		if channel.ID == uuid.Nil || strings.TrimSpace(channel.Name) == "" {
			return data, fmt.Errorf("Backup Sales Channel %s is invalid", channel.ID)
		}
		channelIDs[channel.ID] = struct{}{}
	}
	modelIDs := make(map[uuid.UUID]struct{}, len(modelsList))
	for _, model := range modelsList {
		modelIDs[model.ID] = struct{}{}
	}
	printJobIDs := make(map[uuid.UUID]struct{}, len(printJobs))
	for _, printJob := range printJobs {
		printJobIDs[printJob.ID] = struct{}{}
	}

	orderIDs := make(map[uuid.UUID]struct{}, len(data.orders))
	for _, order := range data.orders {
		if (schemaVersion < 18 && order.QuickSaleCents != nil) ||
			(schemaVersion < models.RunCostBackupSchema && order.IsV2() && order.ProductionCostCents != nil) ||
			order.ID == uuid.Nil || strings.TrimSpace(order.Reference) == "" || order.OrderDate.IsZero() ||
			!order.FulfilmentStatus.Valid() || !order.PaymentStatus.Valid() ||
			order.PackagingCostCents < 0 || order.ShippingCostCents < 0 ||
			order.PlatformFeeCents < 0 || order.OtherCostCents < 0 ||
			(order.ProductionCostCents != nil && *order.ProductionCostCents < 0) ||
			(order.TotalCostCents != nil && *order.TotalCostCents < 0) {
			return data, fmt.Errorf("Backup Sales Order %s is invalid", order.ID)
		}
		if order.SalesChannelID != nil {
			if _, ok := channelIDs[*order.SalesChannelID]; !ok {
				return data, fmt.Errorf("Backup Sales Order %s references a missing Sales Channel", order.ID)
			}
		}
		orderIDs[order.ID] = struct{}{}
	}

	itemIDs := make(map[uuid.UUID]struct{}, len(data.items))
	quickSaleOrders := make(map[uuid.UUID]bool)
	for _, order := range data.orders {
		quickSaleOrders[order.ID] = order.QuickSaleCents != nil
	}
	quickSaleItems := make(map[uuid.UUID]bool)
	for _, item := range data.items {
		if item.ID == uuid.Nil || strings.TrimSpace(item.ModelNameSnapshot) == "" ||
			item.Quantity <= 0 || item.UnitPriceCents < 0 {
			return data, fmt.Errorf("Backup Sales Order Item %s is invalid", item.ID)
		}
		if _, ok := orderIDs[item.SalesOrderID]; !ok {
			return data, fmt.Errorf("Backup Sales Order Item %s references a missing Sales Order", item.ID)
		}
		if item.ModelID != nil {
			if _, ok := modelIDs[*item.ModelID]; !ok {
				return data, fmt.Errorf("Backup Sales Order Item %s references a missing Model", item.ID)
			}
		}
		itemIDs[item.ID] = struct{}{}
		quickSaleItems[item.ID] = quickSaleOrders[item.SalesOrderID]
	}

	for _, allocation := range data.allocations {
		if (quickSaleItems[allocation.SalesOrderItemID] && allocation.PrintRunItemID == nil) || allocation.ID == uuid.Nil || allocation.UnitsAllocated <= 0 ||
			(allocation.ProductionCostCents != nil && *allocation.ProductionCostCents < 0) {
			return data, fmt.Errorf("Backup Sales Order Allocation %s is invalid", allocation.ID)
		}
		if _, ok := itemIDs[allocation.SalesOrderItemID]; !ok {
			return data, fmt.Errorf("Backup Sales Order Allocation %s references a missing Sales Order Item", allocation.ID)
		}
		if allocation.PrintJobID != nil {
			if _, ok := printJobIDs[*allocation.PrintJobID]; !ok {
				return data, fmt.Errorf("Backup Sales Order Allocation %s references a missing Print Job", allocation.ID)
			}
		}
	}

	if err := data.validateProduction(sourceDB, schemaVersion); err != nil {
		return data, err
	}
	if schemaVersion >= 15 {
		if err := data.validateFulfilment(sourceDB); err != nil {
			return data, err
		}
	}
	if err := data.validateDocuments(sourceDB, schemaVersion); err != nil {
		return data, err
	}
	return data, business.ValidateOrderLinks(data.orders, data.items)
}

func (Module) DeleteBackup(tx *gorm.DB) error {
	if err := budget.DeleteBackup(tx); err != nil {
		return err
	}
	deleteSession := tx.Session(&gorm.Session{AllowGlobalUpdate: true})
	for _, table := range []any{&salesmodels.OrderAttachment{}, &salesmodels.OrderEvent{}, &salesmodels.SalesProductionPlan{}, &salesmodels.SalesOrderAllocation{}, &salesmodels.SalesOrderItem{}, &salesmodels.SalesOrder{}, &salesmodels.SalesChannel{}} {
		if err := deleteSession.Delete(table).Error; err != nil {
			return err
		}
	}
	return nil
}

func (Module) RestoreBackup(tx *gorm.DB, value any) error {
	data, ok := value.(backupData)
	if !ok {
		return errors.New("invalid Sales backup data")
	}
	if len(data.channels) > 0 {
		if err := tx.Create(&data.channels).Error; err != nil {
			return err
		}
	}
	if len(data.orders) > 0 {
		if err := tx.Create(&data.orders).Error; err != nil {
			return err
		}
	}
	if len(data.items) > 0 {
		if err := tx.Create(&data.items).Error; err != nil {
			return err
		}
	}
	if len(data.allocations) > 0 {
		if err := tx.Create(&data.allocations).Error; err != nil {
			return err
		}
	}
	if len(data.plans) > 0 {
		if err := tx.Create(&data.plans).Error; err != nil {
			return err
		}
	}
	if err := budget.RestoreBackup(tx, data.business); err != nil {
		return err
	}
	if len(data.attachments) > 0 {
		if err := tx.CreateInBatches(&data.attachments, 5).Error; err != nil {
			return err
		}
	}
	if len(data.events) > 0 {
		return tx.CreateInBatches(&data.events, 100).Error
	}
	return nil
}
