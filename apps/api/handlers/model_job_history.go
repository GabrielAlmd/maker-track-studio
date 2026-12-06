package handlers

import (
	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// modelJobLinks reads both supported sources of model identity. Membership
// queries use IN; projections must select distinct model/job pairs.
func modelJobLinks(db *gorm.DB) *gorm.DB {
	legacy := db.Table("print_jobs").Select("model_id, id AS job_id").
		Where("model_id IS NOT NULL")
	runItems := db.Table("print_run_items AS item").Select("item.model_id, run.print_job_id AS job_id").
		Joins("JOIN print_runs AS run ON run.id = item.print_run_id").
		Joins("JOIN print_jobs AS job ON job.id = run.print_job_id").
		Where("item.model_id IS NOT NULL")
	return db.Table("(? UNION ALL ?) AS model_jobs", legacy, runItems)
}

func modelJobHistory(db *gorm.DB, catalogue []models.Model) (map[uuid.UUID][]dto.PrintJobDTO, error) {
	if len(catalogue) == 0 {
		return nil, nil
	}
	ids := make([]uuid.UUID, 0, len(catalogue))
	for _, model := range catalogue {
		ids = append(ids, model.ID)
	}

	pairs := modelJobLinks(db).Distinct("model_id, job_id").Where("model_id IN ?", ids)
	var rows []struct {
		CatalogueModelID uuid.UUID
		models.PrintJob
	}
	if err := db.Table("(?) AS pairs", pairs).
		Select("pairs.model_id AS catalogue_model_id, job.id, job.model_id, job.workflow_version, job.revision, job.print_date, job.units_printed, job.labor_hours, job.created_at, job.updated_at").
		Joins("JOIN print_jobs AS job ON job.id = pairs.job_id").
		Order("job.id").Scan(&rows).Error; err != nil {
		return nil, err
	}
	history := make(map[uuid.UUID][]dto.PrintJobDTO, len(catalogue))
	for _, row := range rows {
		job := row.PrintJob
		summary := dto.PrintJobDTO{
			ID: job.ID, ModelID: job.ModelID, PrintDate: job.PrintDate, UnitsPrinted: job.UnitsPrinted,
			LaborHours: job.LaborHours, CreatedAt: job.CreatedAt, UpdatedAt: job.UpdatedAt,
		}
		if job.WorkflowVersion == 2 {
			summary.ModelID = nil
			summary.WorkflowVersion = job.WorkflowVersion
			summary.Revision = job.Revision
			summary.Model = modelReference(job)
		}
		history[row.CatalogueModelID] = append(history[row.CatalogueModelID], summary)
	}
	return history, nil
}
