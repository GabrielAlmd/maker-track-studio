package handlers

import (
	"encoding/json"
	"errors"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/productioncost"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
)

func validateProductionBackup(jobs []models.PrintJob, runs []models.PrintRun, items []models.PrintRunItem, materials []models.PrintJobFilament, operations []models.ProductionOperation, printerIDs map[string]bool, schemaVersion int) error {
	invalid := errors.New("Backup contains invalid production relationships or lifecycle data")
	jobMap := map[uuid.UUID]models.PrintJob{}
	for _, j := range jobs {
		if j.WorkflowVersion > 2 || j.Revision < 0 {
			return invalid
		}
		jobMap[j.ID] = j
	}
	runMap := map[uuid.UUID]models.PrintRun{}
	for _, r := range runs {
		if _, ok := jobMap[r.PrintJobID]; !ok {
			return invalid
		}
		if (r.SourceLabel != "" || r.EstimatedTimeBasis != "") && (schemaVersion < models.ProductionContextBackupSchema || r.Provenance != "verified") {
			return invalid
		}
		runMap[r.ID] = r
	}
	for _, i := range items {
		r, ok := runMap[i.PrintRunID]
		if !ok || i.CostWeight != 0 && schemaVersion < models.RunCostBackupSchema ||
			(i.SourceModel != "" || i.ModelMinutesPerUnit != nil) && (schemaVersion < models.ProductionContextBackupSchema || r.Provenance != "verified") {
			return invalid
		}
		r.Items = append(r.Items, i)
		runMap[r.ID] = r
	}
	actualPrinters := map[uuid.UUID]uuid.UUID{}
	tools := map[uuid.UUID]map[int]bool{}
	for _, m := range materials {
		if m.ModelEstimateSources != nil && (schemaVersion < models.ProductionContextBackupSchema || m.PrintRunID == nil ||
			!models.ValidModelMaterialEstimates(*m.ModelEstimateSources) || m.SourceTool != nil && len(*m.ModelEstimateSources) > 0) {
			return invalid
		}
		if m.SourceTool != nil {
			if schemaVersion < models.ProductionContextBackupSchema || m.PrintRunID == nil || *m.SourceTool < 1 || *m.SourceTool > 100 {
				return invalid
			}
			r := runMap[*m.PrintRunID]
			if r.SourceLabel == "" || tools[r.ID][*m.SourceTool] {
				return invalid
			}
			if tools[r.ID] == nil {
				tools[r.ID] = map[int]bool{}
			}
			tools[r.ID][*m.SourceTool] = true
		}
		if m.PrintRunID != nil {
			r, ok := runMap[*m.PrintRunID]
			if !ok || r.PrintJobID != m.PrintJobID {
				return invalid
			}
			r.Materials = append(r.Materials, m)
			runMap[r.ID] = r
		} else if jobMap[m.PrintJobID].WorkflowVersion == 2 {
			return invalid
		}
	}
	runCounts := map[uuid.UUID]int{}
	accepted := map[uuid.UUID]int64{}
	for _, r := range runMap {
		if r.Cost != nil {
			prior := actualPrinters[r.PrintJobID]
			if schemaVersion < models.RunCostBackupSchema || jobMap[r.PrintJobID].WorkflowVersion != 2 ||
				!printerIDs[r.Cost.PrinterID.String()] || prior != uuid.Nil && prior != r.Cost.PrinterID ||
				productioncost.ValidateRunSnapshot(r) != nil {
				return invalid
			}
			actualPrinters[r.PrintJobID] = r.Cost.PrinterID
		}
		runCounts[r.PrintJobID]++
		for _, item := range r.Items {
			if r.Status == "completed" && r.Provenance == "verified" {
				accepted[r.PrintJobID] += item.Accepted
			}
		}
		if models.ValidatePrintRun(r) != nil {
			return invalid
		}
	}
	for _, job := range jobs {
		if job.WorkflowVersion == 2 && (runCounts[job.ID] == 0 || int64(job.UnitsPrinted) != accepted[job.ID]) {
			return invalid
		}
	}
	for _, op := range operations {
		if _, ok := jobMap[op.PrintJobID]; !ok {
			return invalid
		}
		var response ProductionResponse
		if json.Unmarshal([]byte(op.Response), &response) != nil || response.ID != op.PrintJobID || response.OperationID != op.ID || len(op.PayloadHash) != 64 {
			return invalid
		}
		for _, run := range response.Runs {
			if models.ValidatePrintRun(run.PrintRun) != nil {
				return invalid
			}
			if schemaVersion < models.ProductionContextBackupSchema && (run.SourceLabel != "" || run.EstimatedTimeBasis != "") {
				return invalid
			}
			tools := map[int]bool{}
			for _, material := range run.Materials {
				if material.ModelEstimateSources != nil && (schemaVersion < models.ProductionContextBackupSchema ||
					!models.ValidModelMaterialEstimates(*material.ModelEstimateSources) || material.SourceTool != nil && len(*material.ModelEstimateSources) > 0) {
					return invalid
				}
				if material.SourceTool != nil {
					tool := *material.SourceTool
					if schemaVersion < models.ProductionContextBackupSchema || run.SourceLabel == "" || tool < 1 || tool > 100 || tools[tool] {
						return invalid
					}
					tools[tool] = true
				}
			}
		}
	}
	return nil
}
