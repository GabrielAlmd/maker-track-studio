package sales

import (
	"maps"
	"slices"
	"strconv"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/reconciliation"
	"gorm.io/gorm"
)

func (Module) PeriodMetrics(db *gorm.DB, categories map[string]bool, start, end time.Time) ([]modules.ReportMetric, error) {
	if !categories["sales"] {
		return nil, nil
	}
	facts, err := reconciliation.Read(db, start, end)
	if err != nil {
		return nil, err
	}
	rows := reconciliationMetrics("", facts.Total)
	for _, month := range slices.Sorted(maps.Keys(facts.Months)) {
		rows = append(rows, reconciliationMetrics(month, *facts.Months[month])...)
	}
	return rows, nil
}

func reconciliationMetrics(month string, t reconciliation.Totals) []modules.ReportMetric {
	var rows []modules.ReportMetric
	for _, metric := range []struct {
		name, unit, kind string
		value            *int64
	}{
		{"orders", "orders", "recorded", &t.Orders},
		{"cancelled_orders", "orders", "recorded", &t.CancelledOrders},
		{"agreed_gross_cents", "EUR_cents", "snapshot", &t.Gross},
		{"payable_cents", "EUR_cents", "snapshot", &t.Payable},
		{"receipts_cents", "EUR_cents", "recorded", &t.Receipts},
		{"refunds_cents", "EUR_cents", "recorded", &t.Refunds},
		{"net_paid_cents", "EUR_cents", "recorded", &t.NetPaid},
		{"balance_cents", "EUR_cents", "recorded", &t.Balance},
		{"dispatched_units", "units", "recorded", &t.Dispatched},
		{"returned_units", "units", "recorded", &t.Returned},
		{"covered_orders", "orders", "snapshot", &t.CoveredOrders},
		{"covered_payable_cents", "EUR_cents", "snapshot", &t.CoveredPayable},
		{"covered_cost_cents", "EUR_cents", "snapshot", t.CoveredCost},
		{"covered_profit_cents", "EUR_cents", "snapshot", t.CoveredProfit},
		{"covered_margin_basis_points", "basis_points", "snapshot", t.CoveredMargin},
	} {
		value := ""
		if metric.value != nil {
			value = strconv.FormatInt(*metric.value, 10)
		}
		rows = append(rows, modules.ReportMetric{Month: month, Category: "business_v2", Metric: metric.name, Value: value, Unit: metric.unit, Kind: metric.kind})
	}
	return rows
}
