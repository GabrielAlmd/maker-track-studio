package models

import (
	"errors"
	"math"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const RunCostBackupSchema = 25
const ProductionContextBackupSchema = 26

// PrintRun is one physical attempt. LegacyReportedUnits never represents
// verified accepted output and is retained separately during migration.
type PrintRun struct {
	ID                   uuid.UUID          `gorm:"type:uuid;primaryKey" json:"id"`
	PrintJobID           uuid.UUID          `gorm:"type:uuid;not null;index" json:"print_job_id"`
	Status               string             `gorm:"not null" json:"status"`
	Provenance           string             `gorm:"not null" json:"provenance"`
	Revision             int64              `gorm:"not null" json:"revision"`
	SourceLabel          string             `json:"source_label,omitempty"`
	EstimatedTimeBasis   string             `json:"estimated_time_basis,omitempty"`
	EstimatedTimeMinutes *int               `json:"estimated_time_minutes"`
	PrintTimeMinutes     *int               `json:"print_time_minutes"`
	LaborHours           float32            `json:"labor_hours"`
	Materials            []PrintJobFilament `gorm:"foreignKey:PrintRunID" json:"-"`
	Items                []PrintRunItem     `gorm:"foreignKey:PrintRunID" json:"items"`
	Cost                 *PrintRunCost      `gorm:"serializer:json" json:"cost_snapshot,omitempty"`
}

type RunMaterialRate struct {
	MaterialID uuid.UUID `json:"material_id"`
	FilamentID uuid.UUID `json:"filament_id"`
	EurosPerKg *float64  `json:"eur_per_kg"`
}

// PrintRunCost is captured at execution and finalized with price evidence
// against the run's immutable duration, labor and material measurements.
type PrintRunCost struct {
	Version           int                 `json:"version"`
	PrinterID         uuid.UUID           `json:"printer_id"`
	Printer           PrinterCostSnapshot `json:"printer"`
	ValuedAt          *time.Time          `json:"valued_at,omitempty"`
	LaborRecorded     bool                `json:"labor_recorded"`
	MaterialsComplete bool                `json:"materials_complete"`
	EqualAttempted    bool                `json:"equal_attempted"`
	Rates             []RunMaterialRate   `json:"material_rates,omitempty"`
}

type ProductionOperation struct {
	ID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	PrintJobID  uuid.UUID `gorm:"type:uuid;not null;index"`
	PayloadHash string    `gorm:"not null"`
	Response    string    `gorm:"not null"`
}

type PrintRunItem struct {
	Model               *Model     `gorm:"foreignKey:ModelID;constraint:OnDelete:SET NULL" json:"-"`
	ID                  uuid.UUID  `gorm:"type:uuid;primaryKey" json:"id"`
	PrintRunID          uuid.UUID  `gorm:"type:uuid;not null;index" json:"print_run_id"`
	ModelID             *uuid.UUID `gorm:"type:uuid" json:"model_id"`
	ModelName           string     `json:"model_name"`
	SourceModel         string     `json:"source_model,omitempty"`
	ModelMinutesPerUnit *int       `json:"model_minutes_per_unit,omitempty"`
	Planned             int64      `json:"planned"`
	Attempted           int64      `json:"attempted"`
	Accepted            int64      `json:"accepted"`
	Rejected            int64      `json:"rejected"`
	LegacyReportedUnits int64      `json:"legacy_reported_units"`
	CostWeight          int64      `gorm:"not null;default:0" json:"cost_weight,omitempty"`
}

func (r *PrintRun) BeforeCreate(_ *gorm.DB) error     { ensureUUID(&r.ID); return nil }
func (r *PrintRunItem) BeforeCreate(_ *gorm.DB) error { ensureUUID(&r.ID); return nil }

// ModelMaterialEstimate is the per-unit assumption captured when an operator
// maps a catalogue estimate to a run material. Catalogue edits may outlive it.
type ModelMaterialEstimate struct {
	ModelID       uuid.UUID  `json:"model_id"`
	RequirementID *uuid.UUID `json:"requirement_id,omitempty"`
	GramsPerUnit  float64    `json:"grams_per_unit"`
	WastePerUnit  *float64   `json:"waste_per_unit"`
}

func ValidModelMaterialEstimates(rows []ModelMaterialEstimate) bool {
	if len(rows) > 100 {
		return false
	}
	type key struct{ model, requirement uuid.UUID }
	seen := make(map[key]bool, len(rows))
	for _, row := range rows {
		k := key{model: row.ModelID}
		if row.RequirementID != nil {
			k.requirement = *row.RequirementID
			if k.requirement == uuid.Nil {
				return false
			}
		}
		if k.model == uuid.Nil || seen[k] || !(row.GramsPerUnit > 0 && row.GramsPerUnit <= 1e9) ||
			row.WastePerUnit != nil && (math.IsNaN(*row.WastePerUnit) || *row.WastePerUnit < 0 || *row.WastePerUnit > row.GramsPerUnit) {
			return false
		}
		seen[k] = true
	}
	return true
}

// ValidateProductionSourceLabel bounds display metadata from slicer summaries.
func ValidateProductionSourceLabel(label string) bool {
	return len(label) <= 1024 && utf8.ValidString(label) && strings.TrimSpace(label) == label && strings.IndexFunc(label, unicode.IsControl) == -1
}

func ValidatePrintRun(r PrintRun) error {
	if !ValidateProductionSourceLabel(r.SourceLabel) || strings.ContainsAny(r.SourceLabel, `/\`) {
		return errors.New("invalid slicer source label")
	}
	switch r.EstimatedTimeBasis {
	case "":
	case "manual":
	case "slicer":
		if r.SourceLabel == "" || r.EstimatedTimeMinutes == nil {
			return errors.New("slicer duration requires source and minutes")
		}
	case "model":
		var total int64
		complete := len(r.Items) > 0
		for _, item := range r.Items {
			if item.ModelMinutesPerUnit == nil || item.Planned <= 0 || item.Planned > 1000000000 {
				complete = false
				continue
			}
			const limit = int64(1000000000)
			minutes := int64(*item.ModelMinutesPerUnit)
			if minutes < 1 || minutes > (limit-total)/item.Planned {
				complete = false
				continue
			}
			total += minutes * item.Planned
		}
		if complete && (r.EstimatedTimeMinutes == nil || int64(*r.EstimatedTimeMinutes) != total) || !complete && r.EstimatedTimeMinutes != nil {
			return errors.New("model duration does not match planned units")
		}
	default:
		return errors.New("invalid estimated time basis")
	}
	for _, item := range r.Items {
		if !ValidateProductionSourceLabel(item.SourceModel) || item.SourceModel != "" && r.SourceLabel == "" ||
			item.ModelMinutesPerUnit != nil && (*item.ModelMinutesPerUnit < 1 || *item.ModelMinutesPerUnit > 1000000000) {
			return errors.New("invalid production item source")
		}
	}
	if r.EstimatedTimeMinutes != nil && (*r.EstimatedTimeMinutes < 0 || *r.EstimatedTimeMinutes > 1000000000) {
		return errors.New("invalid estimated duration")
	}
	if r.Provenance == "legacy_unverified" {
		if r.Status != "completed" || len(r.Items) != 1 {
			return errors.New("legacy run must remain completed")
		}
		for _, i := range r.Items {
			if i.Accepted != 0 || i.Rejected != 0 || i.Attempted != 0 {
				return errors.New("legacy output cannot become verified implicitly")
			}
		}
		return nil
	}
	if r.Provenance != "verified" || len(r.Items) == 0 || len(r.Items) > 100 {
		return errors.New("invalid run provenance or items")
	}
	terminal := r.Status == "completed" || r.Status == "failed" || r.Status == "cancelled"
	if !terminal && r.Status != "planned" && r.Status != "in_progress" {
		return errors.New("invalid run status")
	}
	for _, i := range r.Items {
		if i.Planned <= 0 || i.Planned > 1000000000 || i.Attempted < 0 || i.Attempted > i.Planned || i.Accepted < 0 || i.Rejected < 0 || i.Accepted > i.Attempted || i.Rejected > i.Attempted-i.Accepted || i.LegacyReportedUnits != 0 || i.CostWeight < 0 || i.CostWeight > 1000000000 {
			return errors.New("invalid run quantities")
		}
		if terminal && i.Accepted+i.Rejected != i.Attempted {
			return errors.New("terminal quantities must reconcile")
		}
		if (r.Status == "failed" || r.Status == "cancelled" || r.Status == "planned") && i.Accepted != 0 {
			return errors.New("only completed output can be accepted")
		}
		if r.Status == "planned" && i.Attempted != 0 {
			return errors.New("planned run cannot have attempts")
		}
	}
	return nil
}

func ValidPrintRunTransition(from, to string) bool {
	return from == to || from == "planned" && (to == "in_progress" || to == "cancelled") || from == "in_progress" && (to == "completed" || to == "failed" || to == "cancelled")
}
