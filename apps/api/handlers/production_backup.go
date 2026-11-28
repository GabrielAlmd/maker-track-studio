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
		runMap[r.ID] = r
	}
	for _, i := range items {
		r, ok := runMap[i.PrintRunID]
		if !ok || i.CostWeight != 0 && schemaVersion < models.RunCostBackupSchema {
			return invalid
		}
		r.Items = append(r.Items, i)
		runMap[r.ID] = r
	}
	actualPrinters := map[uuid.UUID]uuid.UUID{}
	for _, m := range materials {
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
	}
	return nil
}
