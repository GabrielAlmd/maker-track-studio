package handlers

import (
	"errors"
	"math"
	"strings"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type PrintJobInput struct {
	PrinterID        *uuid.UUID               `json:"printer_id"`
	ModelID          *uuid.UUID               `json:"model_id"`
	PrintDate        time.Time                `json:"print_date" binding:"required"`
	UnitsPrinted     int                      `json:"units_printed" binding:"required,gt=0"`
	LaborHours       *float32                 `json:"labor_hours" binding:"required,gte=0"`
	PrintTimeMinutes *int                     `json:"print_time_minutes"`
	Filaments        *[]PrintJobMaterialInput `json:"filaments"`
}

type PrintJobMaterialInput struct {
	ModelEstimateSources *[]models.ModelMaterialEstimate `json:"model_estimate_sources,omitempty"`
	SourceTool           *int                            `json:"source_tool,omitempty"`
	ID                   *uuid.UUID                      `json:"id"`
	FilamentID           uuid.UUID                       `json:"filament_id"`
	WeightUsed           float64                         `json:"weight_used"`
	EstimatedWeightG     *float64                        `json:"estimated_weight_g"`
	WasteWeightG         *float64                        `json:"waste_weight_g"`
	MeasurementState     string                          `json:"measurement_state"`
}

var errPrintJobMaterialConflict = errors.New("print job material conflict")

func validatePrintJobMaterials(db *gorm.DB, rows *[]PrintJobMaterialInput) error {
	if rows == nil {
		return nil
	}
	if len(*rows) > 100 {
		return errors.New("Too many material rows")
	}
	seen := make(map[uuid.UUID]bool, len(*rows))
	seenIDs := make(map[uuid.UUID]bool, len(*rows))
	totalGrams := 0.0
	for _, row := range *rows {
		if row.FilamentID == uuid.Nil || !validPrintJobFilamentWeight(row.WeightUsed) {
			return errors.New("Each material needs a filament and finite positive grams")
		}
		totalGrams += row.WeightUsed
		if math.IsInf(totalGrams, 0) {
			return errors.New("Total material grams are too large")
		}
		if row.MeasurementState != "" && row.MeasurementState != "verified" && row.MeasurementState != "estimated" && row.MeasurementState != "legacy_unverified" {
			return errors.New("Invalid material measurement state")
		}
		if row.EstimatedWeightG != nil && (!validPrintJobFilamentWeight(*row.EstimatedWeightG)) {
			return errors.New("Estimated grams must be finite and positive")
		}
		if row.WasteWeightG != nil && (*row.WasteWeightG < 0 || *row.WasteWeightG > row.WeightUsed || math.IsNaN(*row.WasteWeightG) || math.IsInf(*row.WasteWeightG, 0)) {
			return errors.New("Physical waste must be between zero and total grams")
		}
		if row.MeasurementState == "estimated" && row.EstimatedWeightG == nil {
			return errors.New("Estimated material needs estimated grams")
		}
		if row.MeasurementState == "estimated" && row.EstimatedWeightG != nil && *row.EstimatedWeightG != row.WeightUsed {
			return errors.New("Estimated material total must match estimated grams")
		}
		if seen[row.FilamentID] {
			return errors.New("Duplicate filament in material rows")
		}
		seen[row.FilamentID] = true
		if row.ID != nil {
			if *row.ID == uuid.Nil || seenIDs[*row.ID] {
				return errors.New("Invalid material row ID")
			}
			seenIDs[*row.ID] = true
		}
		var count int64
		if err := db.Model(&models.Filament{}).Where("id = ?", row.FilamentID).Count(&count).Error; err != nil {
			return errors.New("Unable to validate filament")
		}
		if count != 1 {
			return errors.New("Filament not found")
		}
	}
	return nil
}

func savePrintJobMaterials(tx *gorm.DB, jobID uuid.UUID, rows *[]PrintJobMaterialInput) error {
	if rows == nil {
		return syncLegacyProductionJob(tx, jobID)
	}
	var existing []models.PrintJobFilament
	if err := tx.Where("print_job_id = ?", jobID).Find(&existing).Error; err != nil {
		return err
	}
	byID := make(map[uuid.UUID]models.PrintJobFilament, len(existing))
	for _, row := range existing {
		byID[row.ID] = row
	}
	kept := make(map[uuid.UUID]bool, len(*rows))
	for _, row := range *rows {
		if row.ID != nil {
			stored, ok := byID[*row.ID]
			if !ok {
				return errPrintJobMaterialConflict
			}
			kept[stored.ID] = true
			state := row.MeasurementState
			if state == "" {
				state = materialMeasurementState(stored)
				row.EstimatedWeightG = stored.EstimatedWeightG
				row.WasteWeightG = stored.WasteWeightG
			}
			if row.WasteWeightG != nil && *row.WasteWeightG > row.WeightUsed {
				return errPrintJobMaterialConflict
			}
			if err := tx.Model(&stored).Updates(map[string]any{"filament_id": row.FilamentID, "weight_used": row.WeightUsed, "estimated_weight_g": row.EstimatedWeightG, "waste_weight_g": row.WasteWeightG, "measurement_state": state}).Error; err != nil {
				return err
			}
		} else {
			state := row.MeasurementState
			if state == "" {
				state = "legacy_unverified"
			}
			material := models.PrintJobFilament{PrintJobID: jobID, FilamentID: row.FilamentID, WeightUsed: row.WeightUsed, EstimatedWeightG: row.EstimatedWeightG, WasteWeightG: row.WasteWeightG, MeasurementState: state}
			if err := tx.Create(&material).Error; err != nil {
				return err
			}
		}
	}
	for _, row := range existing {
		if !kept[row.ID] {
			if err := tx.Delete(&row).Error; err != nil {
				return err
			}
		}
	}
	return syncLegacyProductionJob(tx, jobID)
}

// GetPrintJobs godoc
// @Summary      List all print jobs
// @Description  Retrieve all print jobs with their filaments
// @Tags         print_jobs
// @Produce      json
// @Success      200  {array}  dto.PrintJobDTO
// @Router       /print-jobs [get]
func GetPrintJobs(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		params, valid := parseListParams(c, map[string]string{"date": "print_date", "created_at": "created_at", "units": "units_printed"}, "print_date")
		if !valid {
			c.JSON(400, gin.H{"error": "Invalid list parameters"})
			return
		}
		db := db.WithContext(c.Request.Context())
		query := db.Model(&models.PrintJob{})
		if params.Enabled {
			if search := strings.TrimSpace(c.Query("search")); search != "" {
				value := "%" + strings.ToLower(search) + "%"
				matchingModels := db.Model(&models.Model{}).Select("id").Where("LOWER(name) LIKE ?", value)
				modelJobs := modelJobLinks(db).Select("job_id").Where("model_id IN (?)", matchingModels)
				matchingFilament := db.Table("print_job_filaments").Select("1").Joins("JOIN filaments ON filaments.id = print_job_filaments.filament_id").Where("print_job_filaments.print_job_id = print_jobs.id AND (LOWER(filaments.brand) LIKE ? OR LOWER(filaments.type) LIKE ? OR LOWER(filaments.color) LIKE ?)", value, value, value)
				query = query.Where("print_jobs.id IN (?) OR EXISTS (?)", modelJobs, matchingFilament)
			}
			for key, op := range map[string]string{"date_from": ">=", "date_to": "<"} {
				if raw := c.Query(key); raw != "" {
					value, err := time.Parse("2006-01-02", raw)
					if err != nil {
						c.JSON(400, gin.H{"error": "Invalid date filter"})
						return
					}
					if key == "date_to" {
						value = value.Add(24 * time.Hour)
					}
					query = query.Where("print_date "+op+" ?", value)
				}
			}
			for _, key := range []string{"model_id", "legacy_model_id", "printer_id", "filament_id"} {
				if raw := c.Query(key); raw != "" {
					id, err := uuid.Parse(raw)
					if err != nil {
						c.JSON(400, gin.H{"error": "Invalid reference filter"})
						return
					}
					switch key {
					case "printer_id":
						query = query.Where(productioncost.PhysicalPrinterSQL+" = ?", id)
					case "model_id":
						modelJobs := modelJobLinks(db).Select("job_id").Where("model_id = ?", id)
						query = query.Where("print_jobs.id IN (?)", modelJobs)
					case "legacy_model_id":
						query = query.Where("print_jobs.model_id = ? AND print_jobs.workflow_version <= ?", id, 1)
					case "filament_id":
						query = query.Where("EXISTS (SELECT 1 FROM print_job_filaments WHERE print_job_filaments.print_job_id = print_jobs.id AND print_job_filaments.filament_id = ?)", id)
					}
				}
			}
		}
		var printJobs []models.PrintJob
		var total int64
		if params.Enabled {
			if err := query.Count(&total).Error; err != nil {
				c.JSON(500, gin.H{"error": "Failed to retrieve print jobs"})
				return
			}
			query = query.Order(params.Sort + " " + params.Direction).Order("id").Offset((params.Page - 1) * params.PageSize).Limit(params.PageSize)
		}
		if err := query.Scopes(productioncost.WithRuns).Preload("Filaments.Filament").Preload("Model").Find(&printJobs).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve print jobs"})
			return
		}

		cfg, err := productioncost.LoadConfig(db)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to load app config"})
			return
		}
		dtoList := make([]dto.PrintJobDTO, 0, len(printJobs))
		for _, pj := range printJobs {
			dtoList = append(dtoList, printJobDTO(pj, cfg))
		}
		if dtoList == nil {
			dtoList = []dto.PrintJobDTO{}
		}
		if params.Enabled {
			c.JSON(200, PageResponse[dto.PrintJobDTO]{Items: dtoList, Total: total, Page: params.Page, PageSize: params.PageSize})
			return
		}
		c.JSON(200, dtoList)
	}
}

// GetPrintJob godoc
// @Summary      Get print job by ID
// @Description  Retrieve a specific print job by ID with its filaments
// @Tags         print_jobs
// @Param        id  path      string  true  "Print Job ID"
// @Produce      json
// @Success      200  {object}  dto.PrintJobDTO
// @Router       /print-jobs/{id} [get]
func GetPrintJob(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if _, err := uuid.Parse(id); err != nil {
			c.JSON(400, gin.H{"error": "Invalid UUID"})
			return
		}
		var pj models.PrintJob
		if err := db.Scopes(productioncost.WithRuns).Preload("Filaments.Filament").Preload("Model").Where("id = ?", id).First(&pj).Error; err != nil {
			c.JSON(404, gin.H{"error": "Print job not found"})
			return
		}

		cfg, err := productioncost.LoadConfig(db)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to load app config"})
			return
		}
		c.JSON(200, printJobDTO(pj, cfg))
	}
}

// CreatePrintJob godoc
// @Summary      Create a new print job
// @Description  Create a new print job entry
// @Tags         print_jobs
// @Param        input  body      PrintJobInput  true  "Print Job Input"
// @Produce      json
// @Success      201  {object}  dto.PrintJobDTO
// @Router       /print-jobs [post]
func CreatePrintJob(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var input PrintJobInput
		if err := c.ShouldBindJSON(&input); err != nil {
			c.JSON(400, gin.H{"error": "Invalid input"})
			return
		}
		if !modelIDExists(db, input.ModelID) {
			c.JSON(400, gin.H{"error": "Model not found"})
			return
		}
		if err := validatePrintJobMaterials(db, input.Filaments); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		if input.Filaments != nil {
			for _, material := range *input.Filaments {
				if material.ID != nil {
					c.JSON(400, gin.H{"error": "New material rows cannot have IDs"})
					return
				}
			}
		}
		printJob := models.PrintJob{
			ModelID:          input.ModelID,
			PrintDate:        input.PrintDate,
			UnitsPrinted:     input.UnitsPrinted,
			LaborHours:       *input.LaborHours,
			PrintTimeMinutes: input.PrintTimeMinutes,
			CreatedAt:        time.Now(),
			UpdatedAt:        time.Now(),
		}
		err := printerTransaction(db, func(tx *gorm.DB) error {
			if err := assignPrintJobPrinter(tx, &printJob, input.PrinterID, true); err != nil {
				return err
			}
			if err := tx.Create(&printJob).Error; err != nil {
				return err
			}
			return savePrintJobMaterials(tx, printJob.ID, input.Filaments)
		})
		if err != nil {
			printJobPrinterError(c, err)
			return
		}
		result, err := loadPrintJobDTO(db, printJob.ID)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve created print job"})
			return
		}
		c.JSON(201, result)
	}
}

// UpdatePrintJob godoc
// @Summary      Update an existing print job
// @Description  Update an existing print job entry
// @Tags         print_jobs
// @Param        id    path      string         true  "Print Job ID"
// @Param        input body      PrintJobInput  true  "Print Job Input"
// @Produce      json
// @Success      200  {object}  dto.PrintJobDTO
// @Router       /print-jobs/{id} [put]
func UpdatePrintJob(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if _, err := uuid.Parse(id); err != nil {
			c.JSON(400, gin.H{"error": "Invalid UUID"})
			return
		}
		var printJob models.PrintJob
		if err := db.Where("id = ?", id).First(&printJob).Error; err != nil {
			c.JSON(404, gin.H{"error": "Print job not found"})
			return
		}
		var input PrintJobInput
		if err := c.ShouldBindJSON(&input); err != nil {
			c.JSON(400, gin.H{"error": "Invalid input"})
			return
		}
		if !modelIDExists(db, input.ModelID) {
			c.JSON(400, gin.H{"error": "Model not found"})
			return
		}
		if err := validatePrintJobMaterials(db, input.Filaments); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		printJob.ModelID = input.ModelID
		printJob.PrintDate = input.PrintDate
		printJob.UnitsPrinted = input.UnitsPrinted
		printJob.LaborHours = *input.LaborHours
		printJob.PrintTimeMinutes = input.PrintTimeMinutes
		printJob.UpdatedAt = time.Now()

		err := printerTransaction(db, func(tx *gorm.DB) error {
			// Reload inside the write transaction so a concurrent assignment
			// cannot be overwritten by metadata read before acquiring the lock.
			var current models.PrintJob
			if err := tx.Where("id = ?", printJob.ID).First(&current).Error; err != nil {
				return err
			}
			if current.WorkflowVersion > 1 {
				return errPrintJobMaterialConflict
			}
			printJob.PrinterID, printJob.PrinterCost = current.PrinterID, current.PrinterCost
			if err := assignPrintJobPrinter(tx, &printJob, input.PrinterID, false); err != nil {
				return err
			}
			if err := tx.Save(&printJob).Error; err != nil {
				return err
			}
			return savePrintJobMaterials(tx, printJob.ID, input.Filaments)
		})
		if err != nil {
			if errors.Is(err, errPrintJobMaterialConflict) {
				c.JSON(409, gin.H{"error": "Material row does not belong to this print job"})
				return
			}
			printJobPrinterError(c, err)
			return
		}
		result, err := loadPrintJobDTO(db, printJob.ID)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve updated print job"})
			return
		}
		c.JSON(200, result)
	}
}

// DeletePrintJob godoc
// @Summary      Delete print job
// @Description  Delete a print job entry by ID
// @Tags         print_jobs
// @Param        id  path      string  true  "Print Job ID"
// @Produce      json
// @Success      204
// @Router       /print-jobs/{id} [delete]
func DeletePrintJob(db *gorm.DB, installed *modules.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if _, err := uuid.Parse(id); err != nil {
			c.JSON(400, gin.H{"error": "Invalid UUID"})
			return
		}
		if err := deletePrintJob(db, installed, id); err != nil {
			if errors.Is(err, modules.ErrPrintJobDeleteConflict) {
				c.JSON(409, gin.H{"error": err.Error()})
				return
			}
			c.JSON(500, gin.H{"error": "Failed to delete print job"})
			return
		}
		c.Status(204) // No content response
	}
}

func deletePrintJob(db *gorm.DB, installed *modules.Registry, id string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		// Take SQLite's writer lock before module reference checks. Allocation
		// writes use the same lock, preventing a delete/allocation race.
		if err := tx.Exec(
			"UPDATE print_jobs SET updated_at = updated_at WHERE id = ?",
			id,
		).Error; err != nil {
			return err
		}

		var job models.PrintJob
		if err := tx.Where("id = ?", id).Find(&job).Error; err != nil {
			return err
		}
		if job.WorkflowVersion > 1 {
			return modules.PrintJobDeleteConflict{Message: "Production runs must be retained; cancel an unstarted run instead"}
		}
		if err := installed.CheckPrintJobDeletion(tx, id); err != nil {
			return err
		}
		if tx.Migrator().HasTable(&models.PrintRun{}) {
			if err := tx.Where("print_job_id = ?", id).Delete(&models.PrintJobFilament{}).Error; err != nil {
				return err
			}
			if err := tx.Where("print_run_id IN (?)", tx.Model(&models.PrintRun{}).Select("id").Where("print_job_id = ?", id)).Delete(&models.PrintRunItem{}).Error; err != nil {
				return err
			}
			if err := tx.Where("print_job_id = ?", id).Delete(&models.PrintRun{}).Error; err != nil {
				return err
			}
		}
		return tx.Where("id = ?", id).Delete(&models.PrintJob{}).Error
	})
}

// GetPrintJobCost godoc
// @Summary      Get cost breakdown for a print job
// @Description  Calculate the cost breakdown (filament, electricity, wear, labor) for a print job
// @Tags         print_jobs
// @Param        id  path      string  true  "Print Job ID"
// @Produce      json
// @Success      200  {object}  dto.PrintJobCostDTO
// @Router       /print-jobs/{id}/cost [get]
func GetPrintJobCost(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if _, err := uuid.Parse(id); err != nil {
			c.JSON(400, gin.H{"error": "Invalid UUID"})
			return
		}

		var pj models.PrintJob
		if err := db.Scopes(productioncost.WithRuns).Preload("Filaments.Filament").Preload("Model").Where("id = ?", id).First(&pj).Error; err != nil {
			c.JSON(404, gin.H{"error": "Print job not found"})
			return
		}

		cfg, err := productioncost.LoadConfig(db)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to load app config"})
			return
		}
		cost, err := productioncost.Job(pj, cfg)
		if err != nil {
			c.JSON(200, dto.PrintJobCostDTO{PrintJobID: pj.ID, State: "not_calculated", Reason: err.Error()})
			return
		}
		filament, energy := float64(cost.Material)/100, float64(cost.Energy)/100
		machine, labor := float64(cost.Machine)/100, float64(cost.Labor)/100
		total := float64(cost.Total) / 100
		c.JSON(200, dto.PrintJobCostDTO{PrintJobID: pj.ID, State: "calculated", Basis: jobCostBasis(pj), CalculatorVersion: costing.LegacyVersion,
			FilamentCost: &filament, ElectricityCost: &energy, WearCost: &machine, LaborCost: &labor, TotalCost: &total, TotalCents: &cost.Total, ComponentsCents: &cost})
	}
}

func calculatePrintJobCostState(pj models.PrintJob, cfg map[string]float64) dto.PrintJobCostStateDTO {
	cost, err := productioncost.Job(pj, cfg)
	if err != nil {
		return dto.PrintJobCostStateDTO{State: "not_calculated", Reason: err.Error()}
	}
	total := float64(cost.Total) / 100
	return dto.PrintJobCostStateDTO{State: "calculated", Basis: jobCostBasis(pj), CalculatorVersion: costing.LegacyVersion, Total: &total, TotalCents: &cost.Total}
}

func jobCostBasis(pj models.PrintJob) string {
	if pj.WorkflowVersion == 2 {
		return "actual"
	}
	return "estimate"
}

func modelIDExists(db *gorm.DB, id *uuid.UUID) bool {
	if id == nil {
		return true
	}
	var count int64
	return db.Model(&models.Model{}).Where("id = ?", *id).Count(&count).Error == nil && count == 1
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

// GetPrintJobStats godoc
// @Summary      Get aggregate stats for all print jobs
// @Description  Returns totals for jobs, units, labor, filament weight, and cost breakdown across all print jobs
// @Tags         print_jobs
// @Produce      json
// @Success      200  {object}  dto.PrintJobStatsDTO
// @Router       /print-jobs/stats [get]
func GetPrintJobStats(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var printJobs []models.PrintJob
		if err := db.Scopes(productioncost.WithRuns).Preload("Filaments.Filament").Preload("Model").Find(&printJobs).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve print jobs"})
			return
		}

		cfg, err := productioncost.LoadConfig(db)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to load app config"})
			return
		}

		stats, err := buildPrintJobStats(printJobs, cfg)
		if err != nil {
			c.JSON(500, gin.H{"error": "Print Job cost totals exceed the supported range"})
			return
		}
		c.JSON(200, stats)
	}
}

// GetDashboardSummary godoc
// @Summary      Get dashboard summary
// @Description  Returns dashboard totals, cost stats, and recent print jobs precomputed by the API
// @Tags         print_jobs
// @Produce      json
// @Success      200  {object}  dto.DashboardSummaryDTO
// @Router       /print-jobs/dashboard-summary [get]
func GetDashboardSummary(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var totalModels int64
		var totalFilaments int64
		var totalPrintJobs int64
		var totalPurchases int64

		if err := db.Model(&models.Model{}).Count(&totalModels).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve dashboard summary"})
			return
		}
		if err := db.Model(&models.Filament{}).Count(&totalFilaments).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve dashboard summary"})
			return
		}
		if err := db.Model(&models.PrintJob{}).Count(&totalPrintJobs).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve dashboard summary"})
			return
		}
		if err := db.Model(&models.FilamentPurchase{}).Count(&totalPurchases).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve dashboard summary"})
			return
		}

		cfg, err := productioncost.LoadConfig(db)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to load app config"})
			return
		}

		var allPrintJobs []models.PrintJob
		if err := db.Scopes(productioncost.WithRuns).Preload("Filaments.Filament").Preload("Model").Find(&allPrintJobs).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve print jobs"})
			return
		}

		costStats, err := buildPrintJobStats(allPrintJobs, cfg)
		if err != nil {
			c.JSON(500, gin.H{"error": "Print Job cost totals exceed the supported range"})
			return
		}
		expenses, err := buildDashboardExpenses(db)
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve dashboard expenses"})
			return
		}

		var recentRows []models.PrintJob
		if err := db.Scopes(productioncost.WithRuns).Preload("Filaments.Filament").Preload("Model").Order("print_date DESC").Limit(5).Find(&recentRows).Error; err != nil {
			c.JSON(500, gin.H{"error": "Failed to retrieve recent print jobs"})
			return
		}

		recent := make([]dto.DashboardRecentPrintJobDTO, 0, len(recentRows))
		for _, pj := range recentRows {
			model := modelReference(pj)
			cost := calculatePrintJobCostState(pj, cfg)
			actualID, actualName := productioncost.ActualPrinter(pj)

			recent = append(recent, dto.DashboardRecentPrintJobDTO{
				ID:                pj.ID,
				PrinterID:         pj.PrinterID,
				PrinterName:       printJobPrinterName(pj),
				ActualPrinterID:   actualID,
				ActualPrinterName: actualName,
				ModelID:           modelReferenceID(pj),
				ModelName:         model.Name,
				PrintDate:         pj.PrintDate,
				UnitsPrinted:      pj.UnitsPrinted,
				LaborHours:        pj.LaborHours,
				EstimatedCost:     legacyEstimate(pj, cost),
				Model:             model,
				Cost:              cost,
			})
		}

		c.JSON(200, dto.DashboardSummaryDTO{
			TotalModels:     int(totalModels),
			TotalFilaments:  int(totalFilaments),
			TotalPrintJobs:  int(totalPrintJobs),
			TotalPurchases:  int(totalPurchases),
			Expenses:        expenses,
			CostStats:       costStats,
			RecentPrintJobs: recent,
		})
	}
}

// buildDashboardExpenses uses transaction sources only: physical-printer
// acquisition values, filament purchase totals, and explicitly categorized
// equipment expense records. It never adds printer_upfront_cost or Print Job
// costs, because those are calculation inputs that would double-count spend.
func buildDashboardExpenses(db *gorm.DB) (dto.DashboardExpensesDTO, error) {
	var printers []models.Printer
	if err := db.Find(&printers).Error; err != nil {
		return dto.DashboardExpensesDTO{}, err
	}
	var result dto.DashboardExpensesDTO
	for _, printer := range printers {
		result.PrinterCost += printer.CostConfig["printer_purchase_cost"]
	}
	if err := db.Model(&models.FilamentPurchase{}).Select("COALESCE(SUM(price), 0)").Scan(&result.FilamentCost).Error; err != nil {
		return dto.DashboardExpensesDTO{}, err
	}

	var configs []models.AppConfig
	if err := db.Find(&configs).Error; err != nil {
		return dto.DashboardExpensesDTO{}, err
	}
	var expenseConfig *models.AppConfig
	for i := range configs {
		if configs[i].Key == equipmentCostsKey {
			expenseConfig = &configs[i]
			break
		}
	}
	if expenseConfig == nil {
		// Virtual cost defaults are calculation examples, not recorded spend.
		// Only migrate an explicitly persisted legacy upfront-cost row.
		for _, config := range configs {
			if config.Key == "printer_upfront_cost" {
				legacy := legacyEquipmentConfig(configs)
				expenseConfig = &legacy
				break
			}
		}
		if expenseConfig == nil {
			empty := models.AppConfig{Value: "[]", Type: "json"}
			expenseConfig = &empty
		}
	}
	entries, _, err := parseEquipment(AppConfigInput{Value: expenseConfig.Value, Type: expenseConfig.Type})
	if err != nil {
		return dto.DashboardExpensesDTO{}, err
	}
	for _, entry := range entries {
		switch entry.Category {
		case equipmentCategorySpareParts:
			result.SparePartsCost += entry.Amount
		case equipmentCategoryAdditional:
			result.AdditionalCost += entry.Amount
		case equipmentCategoryOther:
			result.OtherCost += entry.Amount
		}
	}
	result.TotalExpenses = result.PrinterCost + result.FilamentCost + result.SparePartsCost + result.AdditionalCost + result.OtherCost
	return result, nil
}

func printJobPrinterName(job models.PrintJob) string {
	if job.PrinterCost == nil {
		return "Not assigned"
	}
	name := strings.TrimSpace(job.PrinterCost.PrinterName)
	if name == "" {
		return "Printer unavailable"
	}
	return name
}
func buildPrintJobStats(printJobs []models.PrintJob, cfg map[string]float64) (dto.PrintJobStatsDTO, error) {
	stats := dto.PrintJobStatsDTO{TotalJobs: len(printJobs)}
	var material, energy, machine, labor, total int64
	var actual, historical int64

	for _, pj := range printJobs {
		stats.TotalUnitsPrinted += pj.UnitsPrinted
		stats.TotalLaborHours += float64(pj.LaborHours)
		for _, pjf := range pj.Filaments {
			if materialMeasurementState(pjf) != "estimated" {
				stats.TotalFilamentWeightG += pjf.WeightUsed
			}
		}

		cost, err := productioncost.Job(pj, cfg)
		if err != nil {
			continue
		}
		if cost.Total > costing.MaxCents-total {
			return dto.PrintJobStatsDTO{}, costing.ErrRange
		}
		stats.CalculatedJobs++
		if pj.WorkflowVersion == 2 {
			actual += cost.Total
			stats.ActualCostCents = &actual
		} else {
			historical += cost.Total
			stats.LegacyEstimateCents = &historical
		}
		material += cost.Material
		energy += cost.Energy
		machine += cost.Machine
		labor += cost.Labor
		total += cost.Total
	}

	stats.TotalLaborHours = round2(stats.TotalLaborHours)
	stats.TotalFilamentWeightG = round2(stats.TotalFilamentWeightG)
	stats.TotalFilamentCost = float64(material) / 100
	stats.TotalElectricityCost = float64(energy) / 100
	stats.TotalWearCost = float64(machine) / 100
	stats.TotalLaborCost = float64(labor) / 100
	stats.TotalCost = float64(total) / 100
	if stats.CalculatedJobs > 0 {
		stats.ComponentsCents = &costing.Breakdown{Material: material, Energy: energy, Machine: machine, Labor: labor, Total: total}
	}
	return stats, nil
}

func syncLegacyProductionJob(tx *gorm.DB, id uuid.UUID) error {
	var job models.PrintJob
	if err := tx.First(&job, "id = ?", id).Error; err != nil {
		return err
	}
	return models.SyncLegacyProduction(tx, job)
}
