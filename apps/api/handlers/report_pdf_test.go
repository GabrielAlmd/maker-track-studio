package handlers

import (
	"bytes"
	"context"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/pdfassets"
	"github.com/signintech/gopdf"
)

func TestPDFReportPaginatesLongTables(t *testing.T) {
	request := reportRequest{mode: "report", format: "pdf", language: "en", start: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), end: time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)}
	summary := [][]string{{"category", "metric", "value", "unit", "kind"}}
	trends := [][]string{{"month", "category", "metric", "value", "unit", "kind"}}
	for i := 0; i < 120; i++ {
		summary = append(summary, []string{"materials", "consumed:Example material " + string(rune('A'+i%26)), "125.5", "g", "recorded"})
		trends = append(trends, []string{"2026-09", "materials", "consumed:Example material", "125.5", "g", "recorded"})
	}
	var output bytes.Buffer
	if err := renderReportPDF(context.Background(), &output, request, summary, trends, map[string]string{}); err != nil {
		t.Fatal(err)
	}
	pages := regexp.MustCompile(`/Type\s*/Page\b`).FindAll(output.Bytes(), -1)
	if len(pages) < 3 {
		t.Fatalf("expected multiple pages, found %d", len(pages))
	}
	if !bytes.Contains(output.Bytes(), []byte("/Subtype /Image")) {
		t.Fatal("missing logo image in PDF")
	}
	if !bytes.Contains(output.Bytes(), []byte("/Author <FEFF")) || !bytes.Contains(output.Bytes(), []byte("/Creator <FEFF")) {
		t.Fatal("missing app identity in PDF metadata")
	}
}

func TestPDFWrapUsesMeasuredWordBoundaries(t *testing.T) {
	var layout reportPDFLayout
	layout.pdf.Start(gopdf.Config{PageSize: *gopdf.PageSizeA4})
	if err := layout.pdf.AddTTFFontData("Inter", pdfassets.Inter()); err != nil {
		t.Fatal(err)
	}
	if err := layout.font(reportPDFTableFont, 0, 0, 0); err != nil {
		t.Fatal(err)
	}
	width, err := layout.pdf.MeasureTextWidth("Custo real de pro")
	if err != nil {
		t.Fatal(err)
	}
	lines, err := layout.wrap("Custo real de produção", width)
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(lines, "|"); got != "Custo real de|produção" {
		t.Fatalf("unexpected word break: %q", got)
	}
	const token = "ReforçadoReforçadoReforçadoReforçado"
	lines, err = layout.wrap(token, width)
	if err != nil {
		t.Fatal(err)
	}
	if len(lines) < 2 || strings.Join(lines, "") != token {
		t.Fatalf("exceptional token lost text: %q", lines)
	}
	for _, line := range lines {
		measured, err := layout.pdf.MeasureTextWidth(line)
		if err != nil || measured > width {
			t.Fatalf("line %q does not fit: %g > %g (%v)", line, measured, width, err)
		}
	}
}

func TestPDFReportKeepsLocalizedTableTextIntact(t *testing.T) {
	summary := [][]string{
		{"category", "metric", "value", "unit", "kind"},
		{"print_jobs", "actual_production_cost", "2.82", "EUR", "actual"},
		{"materials", "estimated_consumed_material_cost_current_avg_price", "99.01", "EUR", "estimated"},
		{"sales", "completed_order_profit", "-9223372036854775808", "EUR_cents", "snapshot"},
		{"materials", "consumed:" + strings.Repeat("Á", 20000), "125.5", "g", "recorded"},
	}
	trends := [][]string{{"month", "category", "metric", "value", "unit", "kind"}}
	for i := 1; i <= 45; i++ {
		material := "consumed:Poliéster Reforçado de Alta Resistência " + strconv.Itoa(i)
		summary = append(summary, []string{"materials", material, "125.5", "g", "recorded"})
		month := []string{"2026-09", "2026-12"}[(i-1)/23]
		trends = append(trends, []string{month, "materials", material, "125.5", "g", "recorded"})
	}
	for _, lang := range []string{"en", "pt-PT"} {
		t.Run(lang, func(t *testing.T) {
			request := reportRequest{language: lang, start: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC), end: time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)}
			var output bytes.Buffer
			if err := renderReportPDF(context.Background(), &output, request, summary, trends, nil); err != nil {
				t.Fatal(err)
			}
			if !bytes.Contains(output.Bytes(), []byte("/FontFile2")) || output.Len() > 1<<20 {
				t.Fatalf("expected an embedded font and bounded output, got %d bytes", output.Len())
			}
			extracted := extractReportPDF(t, output.Bytes(), "-raw")
			want := []string{"Actual", "Recorded", "Estimated", "Snapshot", "September 2026", "December 2026", "Sep 1, 2026 – Dec 31, 2026", "-€92233720368547758.08", "Estimated consumed material cost (current average price)"}
			if lang == "pt-PT" {
				want = []string{"Real", "Registado", "Estimado", "Histórico", "setembro 2026", "dezembro 2026", "01/09/2026 – 31/12/2026", "-92233720368547758,08 €", "Custo estimado do material consumido (preço médio atual)"}
			}
			body := strings.Join(strings.Fields(extracted), " ")
			for _, phrase := range want {
				if !strings.Contains(body, phrase) {
					t.Errorf("missing intact text %q", phrase)
				}
			}
			for _, line := range strings.Split(extracted, "\n") {
				if strings.TrimSpace(line) == "actual" {
					t.Error("PDF contains the untranslated actual basis")
				}
			}
			pages := strings.Split(strings.TrimSpace(extracted), "\f")
			if len(pages) < 4 {
				t.Fatalf("expected both tables to continue across pages, got %d pages", len(pages))
			}
			words := reportWords(lang)
			for i, page := range pages {
				for _, heading := range []string{words.category, words.metric, words.value} {
					if !strings.Contains(page, heading) {
						t.Errorf("page %d missing header %q", i+1, heading)
					}
				}
			}
			materials := regexp.MustCompile(`Poliéster Reforçado de Alta Resistência ([0-9]+)\b`).FindAllStringSubmatch(body, -1)
			if len(materials) != 90 {
				t.Fatalf("expected 45 material rows in each table, found %d", len(materials))
			}
			for i, row := range materials {
				if want := strconv.Itoa(i%45 + 1); row[1] != want {
					t.Errorf("material row %d out of order: got %s, want %s", i+1, row[1], want)
				}
			}
			if strings.Contains(body, strings.Repeat("Á", 100)) || !strings.Contains(body, "…") {
				t.Error("expected bounded fallback for a long unbroken label")
			}
		})
	}
}

func TestPDFReportRendersEmptyTables(t *testing.T) {
	for _, lang := range []string{"en", "pt-PT"} {
		t.Run(lang, func(t *testing.T) {
			request := reportRequest{language: lang, start: time.Unix(0, 0).UTC(), end: time.Unix(86400, 0).UTC()}
			var output bytes.Buffer
			if err := renderReportPDF(context.Background(), &output, request, [][]string{{"category", "metric", "value", "unit", "kind"}}, [][]string{{"month", "category", "metric", "value", "unit", "kind"}}, nil); err != nil {
				t.Fatal(err)
			}
			if pages := regexp.MustCompile(`/Type\s*/Page\b`).FindAll(output.Bytes(), -1); len(pages) != 1 {
				t.Fatalf("expected one page, found %d", len(pages))
			}
			body := extractReportPDF(t, output.Bytes(), "-layout")
			words := reportWords(lang)
			for _, message := range []string{words.noMetrics, words.noTrends} {
				if !strings.Contains(body, message) {
					t.Errorf("missing empty message %q", message)
				}
			}
		})
	}
}

func extractReportPDF(t *testing.T, data []byte, mode string) string {
	t.Helper()
	tool, err := exec.LookPath("pdftotext")
	if err != nil {
		t.Skip("pdftotext required to verify rendered PDF text")
	}
	extract := exec.Command(tool, mode, "-", "-")
	extract.Stdin = bytes.NewReader(data)
	body, err := extract.Output()
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}

func TestPDFPresentationLocalizesMetricsValuesAndDates(t *testing.T) {
	printers := map[string]string{"printer-uuid": "A1 - Office"}
	if got := pdfMetric("pt-PT", "job_count:printer-uuid", printers); got != "Trabalhos de impressão — A1 - Office" {
		t.Fatalf("printer metric: %q", got)
	}
	if got := pdfMetric("pt-PT", "print_time_minutes:printer-uuid", printers); got != "Tempo de impressão — A1 - Office" {
		t.Fatalf("printer time metric: %q", got)
	}
	if got := pdfMetric("pt-PT", "consumed:PLA", printers); got != "Material consumido — PLA" {
		t.Fatalf("material metric: %q", got)
	}
	if got := pdfMetric("pt-PT", "estimated_consumed_material_cost_current_avg_price", printers); got != "Custo estimado do material consumido (preço médio atual)" {
		t.Fatalf("cost metric: %q", got)
	}
	for _, item := range []struct{ lang, val, unit, want string }{
		{"pt-PT", "1", "jobs", "1 trabalho de impressão"}, {"pt-PT", "13", "jobs", "13 trabalhos de impressão"},
		{"en", "1", "jobs", "1 print job"}, {"en", "13", "jobs", "13 print jobs"},
		{"pt-PT", "99.00999999999999", "EUR", "99,01 €"}, {"en", "99.00999999999999", "EUR", "€99.01"},
		{"en", "90000000000000.01", "EUR", "€90000000000000.01"},
		{"pt-PT", "-9000000000000001", "EUR_cents", "-90000000000000,01 €"},
	} {
		if got := pdfValue(item.val, item.unit, item.lang); got != item.want {
			t.Errorf("pdfValue(%q,%q,%q) = %q, want %q", item.val, item.unit, item.lang, got, item.want)
		}
	}
	if got := formatPDFDate("pt-PT", time.Date(2026, 10, 27, 0, 0, 0, 0, time.UTC)); got != "27/10/2026" {
		t.Fatal(got)
	}
	if got := formatPDFMonth("pt-PT", "2026-10"); got != "outubro 2026" {
		t.Fatal(got)
	}
	for _, basis := range []struct{ code, en, pt string }{
		{"actual", "Actual", "Real"},
		{"recorded", "Recorded", "Registado"},
		{"estimated", "Estimated", "Estimado"},
		{"snapshot", "Snapshot", "Histórico"},
	} {
		if gotEN, gotPT := pdfBasis(reportWords("en"), basis.code), pdfBasis(reportWords("pt-PT"), basis.code); gotEN != basis.en || gotPT != basis.pt {
			t.Errorf("%s basis: %q / %q", basis.code, gotEN, gotPT)
		}
	}
}

func TestPDFRendersRepresentativeRowsInBothLocales(t *testing.T) {
	printerID := "bd132746-d809-4cb6-9823-2dc1526e34c4"
	for _, language := range []string{"en", "pt-PT"} {
		request := reportRequest{mode: "report", format: "pdf", language: language, start: time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), end: time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)}
		summary := [][]string{{"category", "metric", "value", "unit", "kind"}, {"printers", "job_count:" + printerID, "1", "jobs", "recorded"}, {"materials", "estimated_consumed_material_cost_current_avg_price", "99.00999999999999", "EUR", "estimated"}}
		trends := [][]string{{"month", "category", "metric", "value", "unit", "kind"}, {"2026-10", "materials", "consumed:PLA Matte", "125.5", "g", "recorded"}}
		var output bytes.Buffer
		if err := renderReportPDF(context.Background(), &output, request, summary, trends, map[string]string{printerID: "A1 - Office"}); err != nil {
			t.Fatalf("%s render: %v", language, err)
		}
		if output.Len() == 0 {
			t.Fatalf("%s PDF is empty", language)
		}
		if bytes.Contains(output.Bytes(), []byte(printerID)) {
			t.Errorf("%s PDF exposes printer UUID", language)
		}
	}
}
