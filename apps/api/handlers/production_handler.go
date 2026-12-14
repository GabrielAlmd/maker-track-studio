package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"reflect"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

var errProductionConflict = errors.New("production revision, identity or lifecycle conflict")
var errActualPrinter = errors.New("Select an active printer for this job. Use a separate job if production moves to another printer")

type ProductionRunInput struct {
	ID                        *uuid.UUID              `json:"id"`
	Status                    string                  `json:"status"`
	ReplaceEstimatedMaterials bool                    `json:"replace_estimated_materials,omitempty"`
	SourceLabel               string                  `json:"source_label,omitempty"`
	EstimatedTimeBasis        string                  `json:"estimated_time_basis,omitempty"`
	EstimatedTimeMinutes      *int                    `json:"estimated_time_minutes,omitempty"`
	PrintTimeMinutes          *int                    `json:"print_time_minutes"`
	LaborHours                float32                 `json:"labor_hours"`
	Items                     []models.PrintRunItem   `json:"items"`
	Materials                 []PrintJobMaterialInput `json:"materials"`
	LaborRecorded             bool                    `json:"labor_recorded,omitempty"`
	MaterialsComplete         bool                    `json:"materials_complete,omitempty"`
	EqualAttempted            bool                    `json:"equal_attempted,omitempty"`
}

type ProductionInput struct {
	OperationID      uuid.UUID            `json:"operation_id"`
	ExpectedRevision int64                `json:"expected_revision"`
	PrinterID        *uuid.UUID           `json:"printer_id"`
	ActualPrinterID  *uuid.UUID           `json:"actual_printer_id,omitempty"`
	PrintDate        time.Time            `json:"print_date"`
	Runs             []ProductionRunInput `json:"runs"`
}

type ProductionRunResponse struct {
	models.PrintRun
	Materials  []PrintJobMaterialInput `json:"materials"`
	ActualCost *productioncost.RunCost `json:"actual_cost,omitempty"`
}

type ProductionResponse struct {
	PrintDate   time.Time               `json:"print_date"`
	ID          uuid.UUID               `json:"id"`
	Revision    int64                   `json:"revision"`
	PrinterID   *uuid.UUID              `json:"printer_id"`
	OperationID uuid.UUID               `json:"operation_id,omitempty"`
	Runs        []ProductionRunResponse `json:"runs"`
}

func loadProduction(db *gorm.DB, id uuid.UUID) (ProductionResponse, error) {
	var job models.PrintJob
	if err := db.First(&job, "id = ?", id).Error; err != nil {
		return ProductionResponse{}, err
	}
	var runs []models.PrintRun
	if err := db.Preload("Items").Preload("Materials").Where("print_job_id = ?", id).Order("id").Find(&runs).Error; err != nil {
		return ProductionResponse{}, err
	}
	result := ProductionResponse{ID: id, PrintDate: job.PrintDate, Revision: job.Revision, PrinterID: job.PrinterID, Runs: []ProductionRunResponse{}}
	for _, run := range runs {
		row := ProductionRunResponse{PrintRun: run, Materials: []PrintJobMaterialInput{}}
		if actual, err := productioncost.Run(run); err == nil {
			row.ActualCost = &actual
		}
		for _, m := range run.Materials {
			id := m.ID
			row.Materials = append(row.Materials, PrintJobMaterialInput{ID: &id, ModelEstimateSources: m.ModelEstimateSources, SourceTool: m.SourceTool, FilamentID: m.FilamentID, WeightUsed: m.WeightUsed, EstimatedWeightG: m.EstimatedWeightG, WasteWeightG: m.WasteWeightG, MeasurementState: m.MeasurementState})
		}
		result.Runs = append(result.Runs, row)
	}
	return result, nil
}

func ProductionError(c *gin.Context, err error) {
	switch {
	case errors.As(err, new(productionInputError)):
		c.JSON(400, gin.H{"error": err.Error()})
	case errors.Is(err, errActualPrinter):
		c.JSON(409, gin.H{"error": errActualPrinter.Error()})
	case errors.Is(err, modules.ErrRunItemPlanConflict):
		c.JSON(409, gin.H{"error": modules.ErrRunItemPlanConflict.Error()})
	case errors.Is(err, gorm.ErrRecordNotFound):
		c.JSON(404, gin.H{"error": "Production reference not found"})
	case errors.Is(err, inventory.ErrConflict), errors.Is(err, errProductionConflict), errors.Is(err, errPrintJobMaterialConflict):
		c.JSON(409, gin.H{"error": errProductionConflict.Error()})
	default:
		c.JSON(500, gin.H{"error": "Unable to persist production"})
	}
}

func GetProduction(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := uuid.Parse(c.Param("id"))
		if err != nil || id == uuid.Nil {
			c.JSON(400, gin.H{"error": "Invalid job ID"})
			return
		}
		result, err := loadProduction(db, id)
		if err != nil {
			ProductionError(c, err)
			return
		}
		c.JSON(200, result)
	}
}

// WriteProduction persists the complete aggregate and replay result under the
// same SQLite writer lock. Terminal runs are immutable; a reprint is a new run.
func WriteProduction(db *gorm.DB, installed *modules.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		var id uuid.UUID
		creating := c.Param("id") == ""
		if !creating {
			var err error
			id, err = uuid.Parse(c.Param("id"))
			if err != nil || id == uuid.Nil {
				c.JSON(400, gin.H{"error": "Invalid job ID"})
				return
			}
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		var input ProductionInput
		if err := c.ShouldBindJSON(&input); err != nil {
			ProductionError(c, productionInputError("Invalid production command"))
			return
		}
		response, err := saveProduction(db, installed, id, input, nil, nil)

		if err != nil {
			ProductionError(c, err)
			return
		}
		status := 200
		if creating {
			status = 201
		}
		c.Data(status, "application/json", []byte(response))
	}
}

type productionInputError string

func (err productionInputError) Error() string { return string(err) }

// CreateLinkedProduction commits a new Production plan and its caller-owned
// references together. The scope identifies the caller's immutable command
// context so an operation receipt cannot replay into a different workflow.
func CreateLinkedProduction(db *gorm.DB, input ProductionInput, scope string,
	link func(*gorm.DB, ProductionResponse) error,
) (json.RawMessage, error) {
	response, err := saveProduction(db, nil, uuid.Nil, input, &scope, link)
	return json.RawMessage(response), err
}

func validateProductionRuns(tx *gorm.DB, input ProductionInput) error {
	for _, run := range input.Runs {
		candidate := models.PrintRun{Status: run.Status, Provenance: "verified", Items: run.Items, EstimatedTimeMinutes: run.EstimatedTimeMinutes, SourceLabel: run.SourceLabel, EstimatedTimeBasis: run.EstimatedTimeBasis}
		if run.Status == "planned" && (run.LaborHours != 0 || run.PrintTimeMinutes != nil) {
			return productionInputError("Planned runs cannot contain actual time or labor")
		}
		if models.ValidatePrintRun(candidate) != nil || run.LaborHours < 0 || run.LaborHours > 1000000 || math.IsNaN(float64(run.LaborHours)) || math.IsInf(float64(run.LaborHours), 0) || run.PrintTimeMinutes != nil && (*run.PrintTimeMinutes < 0 || *run.PrintTimeMinutes > 1000000000) {
			return productionInputError("Invalid run quantities, status or duration")
		}
		if err := validatePrintJobMaterials(tx, &run.Materials); err != nil {
			return productionInputError(err.Error())
		}
		for _, m := range run.Materials {
			if m.SourceTool != nil && (*m.SourceTool < 1 || *m.SourceTool > 100) ||
				m.ModelEstimateSources != nil && (!models.ValidModelMaterialEstimates(*m.ModelEstimateSources) || m.SourceTool != nil && len(*m.ModelEstimateSources) != 0) {
				return productionInputError("Invalid production material source")
			}
			if _, err := inventory.Milligrams(m.WeightUsed, 1000); err != nil {
				return productionInputError("Material grams exceed inventory range")
			}
			if m.MeasurementState != "verified" && m.MeasurementState != "estimated" || run.Status == "planned" && m.MeasurementState != "estimated" {
				return productionInputError("Planned runs require estimates; executed consumption must have explicit provenance")
			}
		}
	}
	return nil
}

func saveProduction(db *gorm.DB, installed *modules.Registry, id uuid.UUID, input ProductionInput,
	scope *string, link func(*gorm.DB, ProductionResponse) error,
) (string, error) {
	if input.OperationID == uuid.Nil || input.ExpectedRevision < 0 || input.PrintDate.IsZero() || len(input.Runs) == 0 || len(input.Runs) > 100 {
		return "", productionInputError("Invalid production command")
	}
	creating := id == uuid.Nil
	encoded, err := json.Marshal(struct {
		ID    uuid.UUID
		Input ProductionInput
		Scope *string `json:",omitempty"`
	}{id, input, scope})
	if err != nil {
		return "", productionInputError("Invalid production command")
	}
	sum := sha256.Sum256(encoded)
	hash := hex.EncodeToString(sum[:])
	var response string
	err = printerTransaction(db, func(tx *gorm.DB) error {
		var previous models.ProductionOperation
		err := tx.First(&previous, "id = ?", input.OperationID).Error
		if err == nil {
			if previous.PayloadHash != hash {
				return errProductionConflict
			}
			response = previous.Response
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if err := validateProductionRuns(tx, input); err != nil {
			return err
		}
		var job models.PrintJob
		if creating {
			if input.ExpectedRevision != 0 {
				return errProductionConflict
			}
			job = models.PrintJob{WorkflowVersion: 2, PrintDate: input.PrintDate}
		} else {
			if err := tx.First(&job, "id = ?", id).Error; err != nil {
				return err
			}
			if job.WorkflowVersion != 2 || job.Revision != input.ExpectedRevision {
				return errProductionConflict
			}
		}
		var oldRuns []models.PrintRun
		if !creating {
			if err := tx.Preload("Items").Preload("Materials").Where("print_job_id = ?", job.ID).Find(&oldRuns).Error; err != nil {
				return err
			}
		}
		actualPrinter, err := productionPrinter(tx, &job, input, oldRuns, creating)
		if err != nil {
			return err
		}
		if creating {
			if err := tx.Create(&job).Error; err != nil {
				return err
			}
		}
		old := map[uuid.UUID]models.PrintRun{}
		for _, run := range oldRuns {
			old[run.ID] = run
		}
		seen := map[uuid.UUID]bool{}
		job.UnitsPrinted = 0
		job.LaborHours = 0
		totalTime := 0
		unknownTime := false
		job.PrintTimeMinutes = &totalTime
		job.ModelID = nil
		job.PrintDate = input.PrintDate
		for _, command := range input.Runs {
			run := models.PrintRun{PrintJobID: job.ID, Status: command.Status, Provenance: "verified", PrintTimeMinutes: command.PrintTimeMinutes, EstimatedTimeMinutes: command.EstimatedTimeMinutes, LaborHours: command.LaborHours, Items: command.Items, Revision: 1, SourceLabel: command.SourceLabel, EstimatedTimeBasis: command.EstimatedTimeBasis}
			var prior models.PrintRun
			if command.ID != nil {
				var ok bool
				prior, ok = old[*command.ID]
				if !ok || seen[*command.ID] || !models.ValidPrintRunTransition(prior.Status, run.Status) {
					return errProductionConflict
				}
				run.ID = *command.ID
				run.Revision = prior.Revision + 1
				run.Cost = prior.Cost
				if run.SourceLabel == "" {
					run.SourceLabel = prior.SourceLabel
				}
				if prior.SourceLabel != "" && run.SourceLabel != prior.SourceLabel {
					return errProductionConflict
				}
				if run.EstimatedTimeBasis == "" && reflect.DeepEqual(run.EstimatedTimeMinutes, prior.EstimatedTimeMinutes) {
					run.EstimatedTimeBasis = prior.EstimatedTimeBasis
				}
			} else {
				if command.Status != "planned" {
					return errProductionConflict
				}
				if err := run.BeforeCreate(tx); err != nil {
					return err
				}
			}
			seen[run.ID] = true
			priorItems := map[uuid.UUID]models.PrintRunItem{}
			for _, item := range prior.Items {
				priorItems[item.ID] = item
			}
			itemSeen := map[uuid.UUID]bool{}
			for n := range run.Items {
				item := &run.Items[n]
				if item.ID == uuid.Nil {
					if prior.ID != uuid.Nil && prior.Status != "planned" {
						return errProductionConflict
					}
					if err := item.BeforeCreate(tx); err != nil {
						return err
					}
				} else {
					if _, ok := priorItems[item.ID]; !ok || itemSeen[item.ID] {
						return errProductionConflict
					}
				}
				itemSeen[item.ID] = true
				item.PrintRunID = run.ID
				if previous, ok := priorItems[item.ID]; ok {
					if item.SourceModel == "" {
						item.SourceModel = previous.SourceModel
					}
					if previous.SourceModel != "" && item.SourceModel != previous.SourceModel {
						return errProductionConflict
					}
					if item.ModelMinutesPerUnit == nil && command.EstimatedTimeBasis == "" && reflect.DeepEqual(item.ModelID, previous.ModelID) {
						item.ModelMinutesPerUnit = previous.ModelMinutesPerUnit
					}
					if prior.Status != "planned" && (item.SourceModel != previous.SourceModel || !reflect.DeepEqual(item.ModelMinutesPerUnit, previous.ModelMinutesPerUnit)) {
						return errProductionConflict
					}
				}
				if previous, ok := priorItems[item.ID]; ok && prior.Status == "planned" &&
					(item.Planned < previous.Planned || !reflect.DeepEqual(item.ModelID, previous.ModelID)) {
					if err := installed.CheckRunItemPlanChange(tx, previous, *item); err != nil {
						return err
					}
				}
				if previous, ok := priorItems[item.ID]; ok && prior.Status != "planned" {
					item.ModelName = previous.ModelName
				} else if item.ModelID != nil {
					var model models.Model
					if err := tx.First(&model, "id = ?", item.ModelID).Error; err != nil {
						return err
					}
					item.ModelName = model.Name
				}
				if run.Status == "completed" {
					job.UnitsPrinted += int(item.Accepted)
				}
			}
			for key, previous := range priorItems {
				if !itemSeen[key] {
					return errProductionConflict
				}
				if prior.Status != "planned" {
					for _, item := range run.Items {
						if item.ID == key && (item.Planned != previous.Planned || !reflect.DeepEqual(item.ModelID, previous.ModelID)) {
							return errProductionConflict
						}
					}
				}
			}
			if prior.ID != uuid.Nil && prior.Status != "planned" && (run.SourceLabel != prior.SourceLabel || run.EstimatedTimeBasis != prior.EstimatedTimeBasis) {
				return errProductionConflict
			}
			if models.ValidatePrintRun(run) != nil {
				return errProductionConflict
			}
			if prior.Status == "completed" || prior.Status == "failed" || prior.Status == "cancelled" {
				run.Revision = prior.Revision
				if prior.Status != run.Status || prior.LaborHours != run.LaborHours || !reflect.DeepEqual(prior.PrintTimeMinutes, run.PrintTimeMinutes) || !reflect.DeepEqual(prior.EstimatedTimeMinutes, run.EstimatedTimeMinutes) || !reflect.DeepEqual(prior.Items, run.Items) {
					return errProductionConflict
				}
			}
			if prior.Status == "planned" && run.Status == "in_progress" {
				if err := startRunCost(tx, &run, actualPrinter); err != nil {
					return err
				}
			}
			if prior.Status == "planned" && run.Status == "cancelled" {
				if run.PrintTimeMinutes != nil || run.LaborHours != 0 {
					return errProductionConflict
				}
				for _, item := range run.Items {
					if item.Attempted != 0 {
						return errProductionConflict
					}
				}
				for _, material := range command.Materials {
					if material.MeasurementState == "verified" {
						return errProductionConflict
					}
				}
			}
			if run.PrintTimeMinutes == nil {
				unknownTime = true
			}
			job.LaborHours += run.LaborHours
			if run.PrintTimeMinutes != nil {
				totalTime += *run.PrintTimeMinutes
			}
			if err := tx.Omit("Items", "Materials").Save(&run).Error; err != nil {
				return err
			}
			for _, item := range run.Items {
				if err := tx.Omit("Model").Save(&item).Error; err != nil {
					return err
				}
			}
			if run.Status == "completed" && prior.Status != "completed" {
				for _, item := range run.Items {
					if item.ModelID != nil && item.Accepted > 0 {
						if err := inventory.RecordOutput(tx, item); err != nil {
							return err
						}
					}
				}
			}
			if prior.ID != uuid.Nil && prior.Status != run.Status {
				if err := installed.RecordRunTransition(tx, run); err != nil {
					return err
				}
			}
			if err := saveRunMaterials(tx, job.ID, run, prior, command.Materials, command.ReplaceEstimatedMaterials); err != nil {
				return err
			}
			if prior.Status == "in_progress" && run.Status != "in_progress" && run.Cost != nil {
				if err := finishRunCost(tx, &run, command); err != nil {
					return err
				}
			}
		}
		if len(old) > 0 { // New runs may be appended, existing executions never disappear.
			for key := range old {
				if !seen[key] {
					return errProductionConflict
				}
			}
		}
		if unknownTime {
			job.PrintTimeMinutes = nil
		}
		job.Revision++
		if err := tx.Omit("Model", "Filaments").Save(&job).Error; err != nil {
			return err
		}
		result, err := loadProduction(tx, job.ID)
		if err != nil {
			return err
		}
		result.OperationID = input.OperationID
		if link != nil {
			if err := link(tx, result); err != nil {
				return err
			}
		}
		body, err := json.Marshal(result)
		if err != nil {
			return err
		}
		response = string(body)
		return tx.Create(&models.ProductionOperation{ID: input.OperationID, PrintJobID: job.ID, PayloadHash: hash, Response: response}).Error
	})
	return response, err
}

// Before execution the job holds a plan. Once any run starts, all new
// executions on that job must use the same physical printer.
func productionPrinter(tx *gorm.DB, job *models.PrintJob, input ProductionInput, old []models.PrintRun, creating bool) (*uuid.UUID, error) {
	var actual *uuid.UUID
	executed := false
	planned := make(map[uuid.UUID]bool)
	for _, run := range old {
		planned[run.ID] = run.Status == "planned"
		if run.Cost != nil {
			actual = &run.Cost.PrinterID
			executed = true
		} else if run.Status == "completed" || run.Status == "failed" || run.Status == "in_progress" {
			executed = true
		}
	}
	if executed && !reflect.DeepEqual(job.PrinterID, input.PrinterID) {
		return nil, errActualPrinter
	}
	if !executed && (creating || !reflect.DeepEqual(job.PrinterID, input.PrinterID)) {
		if input.PrinterID == nil || *input.PrinterID == uuid.Nil {
			return nil, errActualPrinter
		}
		if err := assignPrintJobPrinter(tx, job, input.PrinterID, creating); err != nil {
			if errors.Is(err, errJobPrinter) {
				return nil, errActualPrinter
			}
			return nil, err
		}
	}
	if input.ActualPrinterID != nil {
		starting := false
		for _, run := range input.Runs {
			starting = starting || run.ID != nil && planned[*run.ID] && run.Status == "in_progress"
		}
		if !starting {
			return nil, errActualPrinter
		}
		prior := actual
		if prior == nil && executed {
			prior = job.PrinterID
		}
		if *input.ActualPrinterID == uuid.Nil || prior != nil && *prior != *input.ActualPrinterID {
			return nil, errActualPrinter
		}
		actual = input.ActualPrinterID
	}
	if actual == nil {
		actual = job.PrinterID
	}
	return actual, nil
}

func startRunCost(tx *gorm.DB, run *models.PrintRun, id *uuid.UUID) error {
	if id == nil {
		return errActualPrinter
	}
	var machine models.PrintJob
	if err := assignPrintJobPrinter(tx, &machine, id, true); err != nil {
		if errors.Is(err, errJobPrinter) {
			return errActualPrinter
		}
		return err
	}
	run.Cost = &models.PrintRunCost{Version: productioncost.RunCostVersion, PrinterID: *id, Printer: *machine.PrinterCost}
	return nil
}

func finishRunCost(tx *gorm.DB, run *models.PrintRun, command ProductionRunInput) error {
	if err := tx.Where("print_run_id = ?", run.ID).Order("id").Find(&run.Materials).Error; err != nil {
		return err
	}
	run.Cost.LaborRecorded = command.LaborRecorded || command.LaborHours > 0
	run.Cost.MaterialsComplete = command.MaterialsComplete
	run.Cost.EqualAttempted = command.EqualAttempted
	if err := productioncost.CaptureMaterialRates(tx, run); err != nil {
		return err
	}
	return tx.Model(run).Select("cost").Updates(run).Error
}

func saveRunMaterials(tx *gorm.DB, jobID uuid.UUID, run, prior models.PrintRun, rows []PrintJobMaterialInput, replaceEstimates bool) error {
	if err := validatePrintJobMaterials(tx, &rows); err != nil {
		return err
	}
	old := map[uuid.UUID]models.PrintJobFilament{}
	for _, m := range prior.Materials {
		old[m.ID] = m
	}
	seen := map[uuid.UUID]bool{}
	tools := map[int]bool{}
	for _, row := range rows {
		m := models.PrintJobFilament{PrintJobID: jobID, PrintRunID: &run.ID, FilamentID: row.FilamentID, WeightUsed: row.WeightUsed, EstimatedWeightG: row.EstimatedWeightG, WasteWeightG: row.WasteWeightG, MeasurementState: row.MeasurementState, SourceTool: row.SourceTool, ModelEstimateSources: row.ModelEstimateSources}
		if row.ID != nil {
			previous, ok := old[*row.ID]
			if !ok || seen[*row.ID] {
				return errProductionConflict
			}
			m.ID = *row.ID
			if m.ModelEstimateSources == nil {
				pinned := prior.Status == "planned" && m.MeasurementState == "estimated" &&
					(m.WeightUsed != previous.WeightUsed || !reflect.DeepEqual(m.WasteWeightG, previous.WasteWeightG) ||
						!reflect.DeepEqual(m.EstimatedWeightG, previous.EstimatedWeightG))
				if !pinned {
					m.ModelEstimateSources = previous.ModelEstimateSources
				}
			}
			if prior.Status != "planned" && !reflect.DeepEqual(m.ModelEstimateSources, previous.ModelEstimateSources) {
				return errProductionConflict
			}
			m.CreatedAt = previous.CreatedAt
			if m.SourceTool == nil {
				m.SourceTool = previous.SourceTool
			}
			if (previous.SourceTool != nil || prior.Status != "planned") && !reflect.DeepEqual(m.SourceTool, previous.SourceTool) {
				return errProductionConflict
			}
			if prior.Status != "planned" && previous.MeasurementState == "verified" && (m.MeasurementState != "verified" || m.FilamentID != previous.FilamentID || m.WeightUsed < previous.WeightUsed) {
				return errProductionConflict
			}
			if prior.Status == "completed" || prior.Status == "failed" || prior.Status == "cancelled" {
				if m.FilamentID != previous.FilamentID || m.WeightUsed != previous.WeightUsed || m.MeasurementState != previous.MeasurementState || !reflect.DeepEqual(m.EstimatedWeightG, previous.EstimatedWeightG) || !reflect.DeepEqual(m.WasteWeightG, previous.WasteWeightG) {
					return errProductionConflict
				}
			}
		} else {
			if prior.Status == "completed" || prior.Status == "failed" || prior.Status == "cancelled" {
				return errProductionConflict
			}
			if err := m.BeforeCreate(tx); err != nil {
				return err
			}
		}
		if m.ModelEstimateSources != nil && len(*m.ModelEstimateSources) > 0 && m.SourceTool != nil {
			return errProductionConflict
		}
		if m.SourceTool != nil {
			tool := *m.SourceTool
			if tool < 1 || tool > 100 || run.SourceLabel == "" || tools[tool] {
				return errProductionConflict
			}
			tools[tool] = true
		}
		seen[m.ID] = true
		if prior.Status == "completed" || prior.Status == "failed" || prior.Status == "cancelled" {
			continue
		}
		if (run.Status == "completed" || run.Status == "failed" || run.Status == "cancelled" && prior.Status == "in_progress") && m.MeasurementState == "verified" {
			quantity, err := inventory.Milligrams(m.WeightUsed, 1000)
			if err != nil {
				return err
			}
			if err := inventory.SetSource(tx, "material:"+m.ID.String(), inventory.SourceAmount{ItemID: m.FilamentID, Quantity: -quantity}, "consumption", nil); err != nil {
				return err
			}
		}
		if err := tx.Save(&m).Error; err != nil {
			return err
		}
	}
	for key, material := range old {
		if seen[key] {
			continue
		}
		if !replaceEstimates || prior.Status != "planned" || run.Status != "planned" && run.Status != "in_progress" || material.MeasurementState != "estimated" {
			return errProductionConflict
		}
		if err := tx.Delete(&material).Error; err != nil {
			return err
		}
	}
	return nil
}
