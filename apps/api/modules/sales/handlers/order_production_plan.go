package saleshandlers

import (
	"errors"
	"fmt"
	"net/http"

	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const errProductionDemand = productionConflict("Plan only the remaining unscheduled units for this order line")

type productionPlanContext struct {
	OrderID     uuid.UUID           `json:"order_id"`
	LineID      uuid.UUID           `json:"line_id"`
	ModelID     uuid.UUID           `json:"model_id"`
	Revision    int64               `json:"revision"`
	UnitsToPlan int64               `json:"units_to_plan"`
	Assumptions *budget.Assumptions `json:"assumptions"`
}

type productionPlanCommand struct {
	ExpectedRevision *int64               `json:"expected_revision"`
	Production       core.ProductionInput `json:"production"`
}

func planningIDs(c *gin.Context) (order, line uuid.UUID, ok bool) {
	order, ok = salesOrderID(c)
	if !ok {
		return order, line, false
	}
	line, err := uuid.Parse(c.Param("lineID"))
	if err != nil || line == uuid.Nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid order line UUID"})
		return order, line, false
	}
	return order, line, true
}

func GetOrderProductionPlan(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		order, line, ok := planningIDs(c)
		if !ok {
			return
		}
		var result productionPlanContext
		err := db.Transaction(func(tx *gorm.DB) error {
			state, err := loadOrderProduction(tx, order)
			if err != nil {
				return err
			}
			item, remaining, err := state.planningLine(line)
			if err != nil {
				return err
			}
			result = productionPlanContext{
				OrderID: order, LineID: line, ModelID: *item.ModelID,
				Revision: state.order.ProductionRevision, UnitsToPlan: remaining,
			}
			result.Assumptions, err = budget.ConfirmedProductionAssumptions(tx, item)
			return err
		})
		if err != nil {
			orderProductionError(c, err)
			return
		}
		c.JSON(http.StatusOK, result)
	}
}

func CreateOrderProductionJob(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		order, line, ok := planningIDs(c)
		if !ok {
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		var command productionPlanCommand
		if err := c.ShouldBindJSON(&command); err != nil || command.ExpectedRevision == nil ||
			*command.ExpectedRevision < 0 || *command.ExpectedRevision >= 9_007_199_254_740_991 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Provide the order production revision and a production command"})
			return
		}
		revision := *command.ExpectedRevision
		scope := fmt.Sprintf("order production:%s:%s:%d", order, line, revision)
		response, err := core.CreateLinkedProduction(db, command.Production, scope, func(tx *gorm.DB, result core.ProductionResponse) error {
			return linkOrderProductionJob(tx, order, line, revision, result)
		})
		if err != nil {
			var conflict productionConflict
			if errors.As(err, &conflict) || isSQLiteAllocationLockError(err) {
				orderProductionError(c, err)
			} else {
				core.ProductionError(c, err)
			}
			return
		}
		c.Data(http.StatusCreated, "application/json", response)
	}
}

func (state orderProductionState) planningLine(id uuid.UUID) (storage.SalesOrderItem, int64, error) {
	if !productionEditable(state.order) {
		return storage.SalesOrderItem{}, 0, errProductionEdit
	}
	for _, item := range state.order.Items {
		if item.ID != id {
			continue
		}
		if item.ModelID == nil {
			return storage.SalesOrderItem{}, 0, productionConflict("The order line needs a catalogue model before planning production")
		}
		remaining := state.unitsToPlan(id, int64(item.Quantity))
		if remaining == 0 {
			return storage.SalesOrderItem{}, 0, errProductionDemand
		}
		return item, remaining, nil
	}
	return storage.SalesOrderItem{}, 0, gorm.ErrRecordNotFound
}

func (state orderProductionState) unitsToPlan(line uuid.UUID, required int64) int64 {
	for key, link := range state.links {
		if key.line != line {
			continue
		}
		source := state.sources[key.source]
		switch source.Status {
		case "planned", "in_progress":
			required -= link.UnitsPlanned
		case "completed":
			if link.UnitsAllocated <= source.UnitsAccepted {
				required -= link.UnitsAllocated
			}
		}
	}
	return max(0, required)
}

func linkOrderProductionJob(tx *gorm.DB, order, line uuid.UUID, revision int64, result core.ProductionResponse) error {
	state, err := loadOrderProduction(tx, order)
	if err != nil {
		return err
	}
	if revision != state.order.ProductionRevision {
		return errProductionRevision
	}
	item, remaining, err := state.planningLine(line)
	if err != nil {
		return err
	}
	plans := make([]storage.SalesProductionPlan, 0, len(result.Runs))
	for _, run := range result.Runs {
		if len(run.Items) != 1 || run.Items[0].ModelID == nil || *run.Items[0].ModelID != *item.ModelID {
			return productionConflict("Each plate must contain only the selected order line's model")
		}
		source := run.Items[0]
		remaining -= source.Planned
		plans = append(plans, storage.SalesProductionPlan{
			SalesOrderItemID: line, PrintRunItemID: source.ID, UnitsPlanned: source.Planned,
		})
	}
	if remaining < 0 || len(state.links)+len(plans) > maxSalesOrderAllocations {
		return errProductionDemand
	}
	if err := tx.Create(&plans).Error; err != nil {
		return err
	}
	return reviseProductionLinks(tx, &state.order, revision+1)
}
