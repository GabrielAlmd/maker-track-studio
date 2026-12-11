package modules

import (
	"time"

	"gorm.io/gorm"
)

// ReportMetric uses an empty month for a period total and YYYY-MM for a trend.
type ReportMetric struct{ Month, Category, Metric, Value, Unit, Kind string }

type periodReporter interface {
	PeriodMetrics(*gorm.DB, map[string]bool, time.Time, time.Time) ([]ReportMetric, error)
}

// PeriodMetrics invokes installed contributors on the export's SQLite snapshot.
func (r *Registry) PeriodMetrics(db *gorm.DB, categories map[string]bool, start, end time.Time) ([]ReportMetric, error) {
	var metrics []ReportMetric
	for _, m := range r.modules {
		if report, ok := m.(periodReporter); ok {
			rows, err := report.PeriodMetrics(db, categories, start, end)
			if err != nil {
				return nil, err
			}
			metrics = append(metrics, rows...)
		}
	}
	return metrics, nil
}
