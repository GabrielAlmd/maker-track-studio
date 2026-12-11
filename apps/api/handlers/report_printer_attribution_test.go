package handlers_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	core "github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
)

func TestReportPrinterAttributionUsesActualPrinter(t *testing.T) {
	router, _ := setupDesktopTestRouter(t)
	planned := addTestPrinter(t, router, "Planned printer A", "A1")
	actual := addTestPrinter(t, router, "Actual printer B", "A1")
	if planned.ID == actual.ID {
		t.Fatal("expected distinct physical printers")
	}
	printDate := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	createReportPrinterJob(t, router, printDate, planned.ID, &actual.ID, 1)

	entries := exportPrinterReport(t, router, "period=month&date=2026-09-01")
	summary := printerJobCountRows(t, entries["summary.csv"], 0)
	wantSummary := []string{"printers", "job_count:" + actual.ID.String(), "1", "jobs", "recorded"}
	if len(summary) != 1 || !slices.Equal(summary[0], wantSummary) {
		t.Fatalf("summary printer job counts: got %v, want exactly %v", summary, wantSummary)
	}

	trends := printerJobCountRows(t, entries["trends.csv"], 1)
	wantTrend := append([]string{"2026-09"}, wantSummary...)
	if len(trends) != 1 || !slices.Equal(trends[0], wantTrend) {
		t.Fatalf("monthly printer attribution: got %v, want exactly %v (planned printer %s)", trends, wantTrend, planned.ID)
	}
}

func TestReportPrinterJobCountsReconcileAcrossMonths(t *testing.T) {
	router, db := setupDesktopTestRouter(t)
	first := addTestPrinter(t, router, "Printer A", "A1")
	second := addTestPrinter(t, router, "Printer B", "A1")
	start := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	october := start.AddDate(0, 1, 0)
	end := october.AddDate(0, 0, 1)

	for _, job := range []models.PrintJob{
		{PrintDate: start.Add(-time.Second), PrinterID: &second.ID},
		{PrintDate: start, PrinterID: &first.ID},
		{PrintDate: october},
		{PrintDate: end, PrinterID: &second.ID},
	} {
		if err := db.Create(&job).Error; err != nil {
			t.Fatal(err)
		}
	}
	createReportPrinterJob(t, router, october.Add(-time.Second), first.ID, nil, 1)
	createReportPrinterJob(t, router, october.Add(-time.Second), first.ID, &second.ID, 2)
	createReportPrinterJob(t, router, end.Add(-time.Second), second.ID, &first.ID, 1)

	entries := exportPrinterReport(t, router, "period=custom&date=2026-09-01&end=2026-10-01")
	firstMetric, secondMetric := "job_count:"+first.ID.String(), "job_count:"+second.ID.String()
	for _, check := range []struct {
		name           string
		categoryColumn int
		want           [][]string
	}{
		{"summary.csv", 0, [][]string{
			{"printers", "job_count:", "1", "jobs", "recorded"},
			{"printers", firstMetric, "3", "jobs", "recorded"},
			{"printers", secondMetric, "1", "jobs", "recorded"},
		}},
		{"trends.csv", 1, [][]string{
			{"2026-09", "printers", firstMetric, "2", "jobs", "recorded"},
			{"2026-09", "printers", secondMetric, "1", "jobs", "recorded"},
			{"2026-10", "printers", "job_count:", "1", "jobs", "recorded"},
			{"2026-10", "printers", firstMetric, "1", "jobs", "recorded"},
		}},
	} {
		got := printerJobCountRows(t, entries[check.name], check.categoryColumn)
		slices.SortFunc(got, slices.Compare[[]string])
		slices.SortFunc(check.want, slices.Compare[[]string])
		if !slices.EqualFunc(got, check.want, slices.Equal[[]string]) {
			t.Errorf("%s printer job counts: got %v, want %v", check.name, got, check.want)
		}
	}
}

func createReportPrinterJob(t *testing.T, router http.Handler, date time.Time, planned uuid.UUID, actual *uuid.UUID, runCount int) {
	t.Helper()
	input := core.ProductionInput{OperationID: uuid.New(), PrinterID: &planned, PrintDate: date}
	for range runCount {
		input.Runs = append(input.Runs, core.ProductionRunInput{
			Status: "planned",
			Items:  []models.PrintRunItem{{Planned: 1}},
		})
	}
	job := legacyOrderRequest[core.ProductionResponse](t, router, http.MethodPost, productionJobs, input, http.StatusCreated)
	if job.PrinterID == nil || *job.PrinterID != planned || len(job.Runs) != runCount {
		t.Fatalf("invalid planned job: %+v", job)
	}
	if actual == nil {
		return
	}

	input.OperationID = uuid.New()
	input.ExpectedRevision = job.Revision
	input.ActualPrinterID = actual
	for i, run := range job.Runs {
		input.Runs[i].ID = &run.ID
		input.Runs[i].Items = run.Items
		input.Runs[i].Status = "in_progress"
	}
	started := legacyOrderRequest[core.ProductionResponse](t, router, http.MethodPut,
		productionJobs+"/"+job.ID.String(), input, http.StatusOK)
	if started.PrinterID == nil || *started.PrinterID != planned || len(started.Runs) != runCount {
		t.Fatalf("starting production lost the job plan: %+v", started)
	}
	for _, run := range started.Runs {
		if run.Status != "in_progress" || run.Cost == nil || run.Cost.PrinterID != *actual {
			t.Fatalf("run did not capture physical printer %s: %+v", *actual, run)
		}
	}
}

func exportPrinterReport(t *testing.T, router http.Handler, period string) map[string][]byte {
	t.Helper()
	response := performRequest(t, router, http.MethodGet, "/reports/export?mode=report&categories=printers&"+period, nil)
	if response.Code != http.StatusOK || response.Header().Get("Content-Type") != "application/zip" {
		t.Fatalf("printer report response: %d %q %s", response.Code, response.Header().Get("Content-Type"), response.Body)
	}
	return reportEntries(t, response.Body.Bytes())
}

func printerJobCountRows(t *testing.T, data []byte, categoryColumn int) [][]string {
	t.Helper()
	rows := reportRows(t, data)
	if len(rows) == 0 || len(rows[0]) != categoryColumn+5 {
		t.Fatalf("missing or invalid report header: %v", rows)
	}
	var counts [][]string
	for _, row := range rows[1:] {
		if row[categoryColumn] == "printers" && strings.HasPrefix(row[categoryColumn+1], "job_count:") {
			counts = append(counts, row)
		}
	}
	return counts
}
