package handlers_test

import (
	"bytes"
	"fmt"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	salesdto "github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/api"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/budget"
	"github.com/google/uuid"
)

// Rebuild the three Windows qualification sales through their normal command paths.
// Only the reporting date is pinned after confirmation to exercise UTC boundaries.
func TestBusinessFinancialReconciliation(t *testing.T) {
	r, db, printer := setupTestRouterWithDefaultPrinter(t)
	setFixtureBusiness(t, r, true)
	channel, product, _ := createSalesOrderReferences(t, db)
	date := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	createSummaryOrder(t, db, channel, summaryOrderInput{reference: "Legacy control", date: date, fulfilment: "completed", payment: "unpaid", revenue: 250, frozenNetProfit: 250})
	cmd, _ := seedProposal(t, r, product.ID, product.ID)
	for i, unit := range []int64{350, 300} {
		cmd.Lines[i].Price = budget.PriceSelection{Mode: "manual", Value: &unit}
		cmd.Lines[i].Discount = budget.Discount{}
	}
	draft := businessRequest[budget.Proposal](t, r, "POST", businessProposals, cmd, 201)
	issued := businessRequest[budget.Proposal](t, r, "POST", businessProposals+"/"+draft.ID.String()+"/issue", budget.Command{OperationID: uuid.New(), ExpectedRevision: 1}, 200)
	order := businessRequest[budget.OrderRevision](t, r, "POST", businessOrders, budget.ConfirmationCommand{Command: budget.Command{OperationID: uuid.New()}, ProposalID: issued.ID, ProposalRevision: issued.Revision}, 201)
	root := businessOrders + "/" + order.ID.String()
	lot := func(units int64, hourlyWear float64) uuid.UUID {
		p := configurePrinter(t, r, printer, 0, hourlyWear, 0)
		_, run := recordRegressionRun(t, r, p.ID, p.ID, nil, []models.PrintRunItem{{ModelID: &product.ID, Planned: units, Attempted: units, Accepted: units}}, nil)
		return run.Items[0].ID
	}
	source := lot(3, 2)
	detail := getSalesOrderDTO(t, r, order.ID)
	var links []salesdto.OrderProductionLinkInput
	for _, item := range detail.Items {
		links = append(links, salesdto.OrderProductionLinkInput{SalesOrderItemID: item.ID, PrintRunItemID: source, UnitsAllocated: int64(item.Quantity)})
	}
	assigned := businessRequest[salesdto.OrderProduction](t, r, "PUT", root+"/production", productionChange(0, links...), 200)
	var allocation, dispatch uuid.UUID
	for _, line := range assigned.Items {
		id := *line.Links[0].AllocationID
		hold := postRegressionFulfilment(t, r, root+"/fulfilment", id, id, "reserve", line.UnitsAllocated)
		receipt := postRegressionFulfilment(t, r, root+"/fulfilment", id, hold.OperationID, "dispatch", line.UnitsAllocated)
		allocation, dispatch = id, receipt.OperationID
	}
	entry := func(kind string, rev, original, cents int64) {
		req := budget.FinanceCommand{Command: budget.Command{OperationID: uuid.New(), ExpectedRevision: rev}, FinanceInput: budget.FinanceInput{Kind: kind, Date: "2027-01-01", Reference: "Fixture", AmountCents: cents, OriginalRevision: original}}
		for range 2 {
			businessRequest[budget.FinanceEntry](t, r, "POST", root+"/finance", req, 200)
		}
	}
	entry("invoice", 0, 0, 900)
	entry("payment", 1, 0, 300)
	partial := legacyOrderRequest[salesdto.SalesSummaryDTO](t, r, "GET", "/sales/summary", nil, 200).V2
	if partial.Payable != 900 || partial.NetPaid != 300 || partial.Balance != 600 {
		t.Fatal(partial)
	}
	entry("payment", 2, 0, 600)
	legacyOrderRequest[apiResponse](t, r, "PUT", "/sales-orders/"+order.ID.String()+"/status", map[string]string{"fulfilment_status": "completed"}, 409)
	plan, job := planProduction(t, r, printer.ID, []models.PrintRunItem{{ModelID: &product.ID, Planned: 1}})
	completeProduction(t, r, plan, job.ID, func(i *models.PrintRunItem) { i.Accepted, i.Attempted = 1, 1 })
	ids := []uuid.UUID{order.ID}
	for _, stock := range []uuid.UUID{lot(1, 0.30), plan.Runs[0].Items[0].ID} {
		sale := budget.QuickSaleCommand{Command: budget.Command{OperationID: uuid.New()}, Reference: "Stock sale", ModelID: product.ID, Quantity: 1, UnitPriceCents: 500, StockRunItemID: stock}
		result := businessRequest[budget.OrderRevision](t, r, "POST", quickSales, sale, 201)
		businessRequest[budget.OrderRevision](t, r, "POST", quickSales, sale, 201)
		ids = append(ids, result.ID)
	}
	for i, id := range ids {
		finance := businessRequest[budget.FinanceSummary](t, r, "GET", businessOrders+"/"+id.String()+"/finance", nil, 200)
		detail := getSalesOrderDTO(t, r, id)
		wantPayable := []int64{900, 500, 500}[i]
		if finance.Payable != wantPayable || finance.Paid != []int64{900, 0, 0}[i] || detail.FulfilmentStatus != "confirmed" {
			t.Fatal(finance, detail)
		}
		if i == 2 {
			if finance.ActualProduction != nil || detail.Profitability.NetProfitCents != nil {
				t.Fatal(finance, detail)
			}
		} else if finance.ActualProduction == nil || *finance.ActualProduction != []int64{200, 30}[i] || detail.Profitability.NetProfitCents == nil || *detail.Profitability.NetProfitCents != []int64{700, 470}[i] {
			t.Fatal(finance, detail)
		}
	}
	if err := db.Exec("UPDATE sales_orders SET order_date=? WHERE id IN ?", date, ids).Error; err != nil {
		t.Fatal(err)
	}
	type response struct {
		Revenue int64             `json:"revenue_cents"`
		V2      map[string]*int64 `json:"v2_reconciliation"`
	}
	read := func() response { return legacyOrderRequest[response](t, r, "GET", "/sales/summary", nil, 200) }
	summary := read()
	if summary.Revenue != 250 {
		t.Fatal(summary)
	}
	want := map[string]int64{"agreed_gross_cents": 2000, "orders": 3, "payable_cents": 1900, "receipts_cents": 900, "refunds_cents": 0, "net_paid_cents": 900, "balance_cents": 1000, "dispatched_units": 5, "returned_units": 0, "covered_orders": 2, "covered_payable_cents": 1400, "covered_cost_cents": 230, "covered_profit_cents": 1170, "covered_margin_basis_points": 8357}
	for key, value := range want {
		if got := summary.V2[key]; got == nil || *got != value {
			t.Fatalf("legacy revenue=%d, v2 %s: got %v, want %d", summary.Revenue, key, got, value)
		}
	}
	exported := performRequest(t, r, "GET", "/reports/export?mode=report&period=month&date=2026-12-01&categories=sales", nil)
	if exported.Code != 200 {
		t.Fatal(exported.Body.String())
	}
	files := reportEntries(t, exported.Body.Bytes())
	early := performRequest(t, r, "GET", "/reports/export?mode=report&period=year&date=0001-01-01&categories=sales", nil)
	if early.Code != 200 {
		t.Fatal(early.Body.String())
	}
	earlyFiles := reportEntries(t, early.Body.Bytes())
	if !strings.Contains(string(earlyFiles["summary.csv"]), "business_v2,payable_cents,0,") ||
		strings.Contains(string(earlyFiles["trends.csv"]), "business_v2") {
		t.Fatal("out-of-period Business V2 activity appeared in the year 0001 report")
	}

	for _, name := range []string{"summary.csv", "trends.csv"} {
		for key, value := range want {

			expected := fmt.Sprintf("business_v2,%s,%d,", key, value)
			if name == "trends.csv" {
				expected = "2026-12," + expected
			}
			if !strings.Contains(string(files[name]), expected) {
				t.Fatalf("%s missing %s", name, expected)
			}
		}
	}

	for _, language := range []string{"en", "pt-PT"} {
		t.Run(language+" PDF", func(t *testing.T) {
			res := performRequest(t, r, "GET", "/reports/export?mode=report&period=month&date=2026-12-01&categories=sales&format=pdf&language="+language, nil)
			if res.Code != 200 || !bytes.HasPrefix(res.Body.Bytes(), []byte("%PDF-")) {
				t.Fatal("PDF export", res.Code)
			}
			tool, err := exec.LookPath("pdftotext")
			if err != nil {
				t.Skip("pdftotext required to verify rendered PDF text")
			}
			extract := exec.Command(tool, "-layout", "-", "-")
			extract.Stdin = bytes.NewReader(res.Body.Bytes())
			data, err := extract.Output()
			if err != nil {
				t.Fatal(err)
			}
			body := strings.Join(strings.Fields(string(data)), " ")
			values := []string{"Revenue from completed orders €2.50", "Agreed payable €19.00", "Net receipts €9.00", "Outstanding balance €10.00", "Orders with frozen cost 2 orders", "Cost on covered orders €2.30", "Profit on covered orders €11.70", "Margin on covered orders 83.57%"}
			if language == "pt-PT" {
				values = []string{"Receita de encomendas concluídas 2,50 €", "Total acordado a pagar 19,00 €", "Recebimentos líquidos 9,00 €", "Saldo em dívida 10,00 €", "Encomendas com custo fixado 2 encomendas", "Custo das encomendas abrangidas 2,30 €", "Lucro das encomendas abrangidas 11,70 €", "Margem das encomendas abrangidas 83,57%"}
			}
			for _, expected := range values {
				if strings.Count(body, expected) != 2 {
					t.Errorf("expected summary and trend %q in %s", expected, body)
				}
			}
		})
	}
	// Returns change physical history, while a later cash refund changes only
	// receipts and balance. The original freeze survives both operations.
	postRegressionFulfilment(t, r, root+"/fulfilment", allocation, dispatch, "restock", 1)
	entry("refund", 3, 2, 100)
	summary = read()
	for key, value := range map[string]int64{"returned_units": 1, "dispatched_units": 5, "covered_cost_cents": 230, "covered_profit_cents": 1170, "net_paid_cents": 800, "balance_cents": 1100, "refunds_cents": 100} {
		if got := summary.V2[key]; got == nil || *got != value {
			t.Fatalf("after return/refund %s: %v, want %d", key, got, value)
		}
	}
	// Put the unknown-cost order exactly on the next period's start.
	if err := db.Exec("UPDATE sales_orders SET order_date=? WHERE id=?", date.AddDate(0, 1, 0).Add(-time.Nanosecond).In(time.FixedZone("east", 3600)), ids[1]).Error; err != nil {
		t.Fatal(err)
	}
	// Import-style timestamps can spell a different local day from the UTC day.
	if err := db.Exec("UPDATE sales_orders SET order_date=? WHERE id=?", date.In(time.FixedZone("west", -3600)), ids[0]).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("UPDATE sales_orders SET order_date=? WHERE id=?", date.AddDate(0, 1, 0).In(time.FixedZone("west", -3600)), ids[2]).Error; err != nil {
		t.Fatal(err)
	}
	for _, sample := range []struct{ period, expected string }{
		{"month&date=2026-12-01", "2026-12,business_v2,payable_cents,1400,"},
		{"month&date=2026-12-01", "2026-12,business_v2,net_paid_cents,800,"},
		{"month&date=2027-01-01", "2027-01,business_v2,covered_cost_cents,,EUR_cents"},
		{"custom&date=2026-12-01&end=2027-01-01", "2027-01,business_v2,payable_cents,500,"},
	} {
		res := performRequest(t, r, "GET", "/reports/export?mode=report&categories=sales&period="+sample.period, nil)
		if res.Code != 200 {
			t.Fatal(res.Body.String())
		}
		entries := reportEntries(t, res.Body.Bytes())
		if !strings.Contains(string(entries["trends.csv"]), sample.expected) {
			t.Fatal(sample, string(entries["trends.csv"]))
		}
	}
}

// Use a retained UUID to exercise the stored shape of adopted terms. There
// is no public adoption or V2 closure command in this release.
func TestReconciliationRetainedOrderAndZeroCost(t *testing.T) {
	r, db := setupDesktopTestRouter(t)
	channel, _, _ := createSalesOrderReferences(t, db)
	order := createSummaryOrder(t, db, channel, summaryOrderInput{
		reference: "Retained ID", date: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), fulfilment: "confirmed", payment: "paid", revenue: 0,
	})
	read := func() salesdto.SalesSummaryDTO {
		return legacyOrderRequest[salesdto.SalesSummaryDTO](t, r, "GET", "/sales/summary", nil, 200)
	}
	if first := read(); first.V2.Orders != 0 {
		t.Fatal(first)
	}
	p := budget.Proposal{ID: uuid.New(), Revision: 1, GrossCents: 100, NetCents: 0, OrderDiscountCents: 100}
	if err := db.Create(&p).Error; err != nil {
		t.Fatal(err)
	}
	terms := budget.OrderRevision{ID: order.ID, Revision: 1, ProposalID: p.ID, ProposalRevision: 1, ConfirmedAt: order.OrderDate}
	if err := db.Create(&terms).Error; err != nil {
		t.Fatal(err)
	}
	terms.Revision = 2
	if err := db.Create(&terms).Error; err != nil {
		t.Fatal(err)
	}
	// Another proposal revision has different terms and never entered this order.
	p.Revision, p.NetCents, p.OrderDiscountCents = 2, 100, 0
	if err := db.Create(&p).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("UPDATE sales_orders SET accepted_proposal_id=?, fulfilment_status='shipped', production_cost_cents=0, packaging_cost_cents=5 WHERE id=?", p.ID, order.ID).Error; err != nil {
		t.Fatal(err)
	}
	verify := func(s salesdto.SalesSummaryDTO) {
		t.Helper()
		v := s.V2
		if v.Orders != 1 || v.Gross != 100 || v.Payable != 0 || v.NetPaid != 0 || v.Dispatched != 0 || v.CoveredOrders != 1 || v.CoveredCost == nil || *v.CoveredCost != 5 || v.CoveredProfit == nil || *v.CoveredProfit != -5 || v.CoveredMargin != nil {
			t.Fatal(v)
		}
	}
	verify(read())
	if err := db.Exec("UPDATE sales_orders SET fulfilment_status='completed', total_cost_cents=5, net_profit_cents=-5 WHERE id=?", order.ID).Error; err != nil {
		t.Fatal(err)
	}
	final := read()
	verify(final)
	if final.CompletedOrderCount != 1 || final.NetProfitCents != -5 {
		t.Fatal(final)
	}
	if err := db.Exec("UPDATE sales_orders SET order_date=? WHERE id=?", time.Date(9999, 12, 31, 23, 0, 0, 0, time.UTC), order.ID).Error; err != nil {
		t.Fatal(err)
	}
	report := performRequest(t, r, "GET", "/reports/export?mode=report&period=year&date=9999-01-01&categories=sales", nil)
	if report.Code != 200 {
		t.Fatal(report.Body.String())
	}
	if rows := string(reportEntries(t, report.Body.Bytes())["trends.csv"]); !strings.Contains(rows, "9999-12,business_v2,orders,1,") {
		t.Fatal(rows)
	}
}
