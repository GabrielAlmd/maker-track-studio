// Package reconciliation projects current Business facts for a cohort of order dates.
package reconciliation

import (
	"database/sql"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"gorm.io/gorm"
)

type Totals struct {
	Orders          int64  `json:"orders"`
	CancelledOrders int64  `json:"cancelled_orders"`
	Gross           int64  `json:"agreed_gross_cents"`
	Payable         int64  `json:"payable_cents"`
	Receipts        int64  `json:"receipts_cents"`
	Refunds         int64  `json:"refunds_cents"`
	NetPaid         int64  `json:"net_paid_cents"`
	Balance         int64  `json:"balance_cents"`
	Dispatched      int64  `json:"dispatched_units"`
	Returned        int64  `json:"returned_units"`
	CoveredOrders   int64  `json:"covered_orders"`
	CoveredPayable  int64  `json:"covered_payable_cents"`
	CoveredCost     *int64 `json:"covered_cost_cents"`
	CoveredProfit   *int64 `json:"covered_profit_cents"`
	CoveredMargin   *int64 `json:"covered_margin_basis_points"`
}

type Projection struct {
	Total  Totals
	Months map[string]*Totals
}

// Each subquery rolls up its own one-to-many relationship before joining the
// order. Dispatch and return quantities come from Inventory including lots
// that have no cost ordinals. Finance always uses the accepted proposal revision.
const factsSQL = `
WITH cohort AS (?), payments AS (
 SELECT f.id,
  SUM(CASE WHEN f.kind='payment' THEN f.amount_cents ELSE 0 END) AS receipts,
  SUM(CASE WHEN f.kind='refund' THEN f.amount_cents ELSE 0 END) AS refunds
 FROM business_finance_entries f JOIN cohort o ON o.id=f.id GROUP BY f.id
), dispatches AS (
 SELECT i.sales_order_id, d.operation_id, d.source_key, d.units
 FROM cohort o JOIN sales_order_items i ON i.sales_order_id=o.id
 JOIN sales_order_allocations a ON a.sales_order_item_id=i.id
 JOIN inventory_movements h ON h.reference=a.id AND h.source_key='output:' || a.print_run_item_id
 JOIN inventory_movements d ON d.reference=h.operation_id AND d.source_key=h.source_key
 WHERE h.kind='reserve' AND d.kind='dispatch' AND h.actor=? AND d.actor=h.actor
), movements AS (
 SELECT sales_order_id, units AS shipped, 0 AS returned FROM dispatches
 UNION ALL
 SELECT d.sales_order_id, 0, r.units FROM dispatches d
 JOIN inventory_movements r ON r.reference=d.operation_id AND r.source_key=d.source_key
 WHERE r.kind IN ('restock','reject_return') AND r.actor=?
), physical AS (
 SELECT sales_order_id, SUM(shipped) AS shipped, SUM(returned) AS returned FROM movements GROUP BY sales_order_id
)
SELECT o.order_date, o.fulfilment_status='cancelled',
 CASE WHEN terms.id IS NOT NULL THEN COALESCE(o.quick_sale_cents,p.gross_cents) END,
 CASE WHEN terms.id IS NOT NULL THEN COALESCE(o.quick_sale_cents,p.net_cents) END,
 COALESCE(f.receipts,0), COALESCE(f.refunds,0), COALESCE(m.shipped,0), COALESCE(m.returned,0),
 o.production_cost_cents, o.packaging_cost_cents+o.shipping_cost_cents+o.platform_fee_cents+o.other_cost_cents
FROM cohort o LEFT JOIN business_order_revisions terms ON terms.id=o.id AND terms.revision=1
LEFT JOIN business_proposals p ON p.id=o.accepted_proposal_id AND p.id=terms.proposal_id AND p.revision=terms.proposal_revision
LEFT JOIN payments f ON f.id=o.id LEFT JOIN physical m ON m.sales_order_id=o.id`

// Read streams one row per order. Two zero endpoints select all time. Period reads
// return both the overall and monthly totals from the same statement.
func Read(db *gorm.DB, start, end time.Time) (Projection, error) {
	var result Projection
	cohort := db.Table("sales_orders").Select("id, order_date, fulfilment_status, accepted_proposal_id, quick_sale_cents, production_cost_cents, packaging_cost_cents, shipping_cost_cents, platform_fee_cents, other_cost_cents").
		Where("(accepted_proposal_id IS NOT NULL OR quick_sale_cents IS NOT NULL)")
	if !start.IsZero() || !end.IsZero() {
		// SQLite stores timestamps with their original offsets. Keep the SQL
		// prefilter bounded, then compare instants in Go at full precision.
		if lower := start.AddDate(0, 0, -2); lower.Year() >= 1 {
			cohort = cohort.Where("order_date >= ?", lower)
		}
		if upper := end.AddDate(0, 0, 2); upper.Year() <= 9999 {
			cohort = cohort.Where("order_date < ?", upper)
		}
		result.Months = make(map[string]*Totals)
	}
	rows, err := db.Raw(factsSQL, cohort, storage.FulfilmentActor, storage.FulfilmentActor).Rows()
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var date time.Time
		var fact orderFacts
		if err := rows.Scan(&date, &fact.cancelled, &fact.gross, &fact.payable, &fact.receipts, &fact.refunds, &fact.shipped, &fact.returned, &fact.production, &fact.extras); err != nil {
			return result, err
		}
		if result.Months != nil && (date.Before(start) || !date.Before(end)) {
			continue
		}
		if err := result.Total.add(fact); err != nil {
			return result, err
		}
		if result.Months != nil {
			month := date.UTC().Format("2006-01")
			if result.Months[month] == nil {
				result.Months[month] = &Totals{}
			}
			if err := result.Months[month].add(fact); err != nil {
				return result, err
			}
		}
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	for _, month := range result.Months {
		month.finish()
	}
	result.Total.finish()
	return result, nil
}

type orderFacts struct {
	cancelled                                                    bool
	gross, payable, receipts, refunds, shipped, returned, extras int64
	production                                                   sql.NullInt64
}

func (t *Totals) add(f orderFacts) error {
	if f.refunds > f.receipts || f.receipts-f.refunds > f.payable || f.payable > f.gross || f.returned > f.shipped {
		return costing.ErrRange
	}
	t.Orders++
	if f.cancelled {
		t.CancelledOrders++
	}
	for _, item := range []struct {
		sum   *int64
		value int64
	}{
		{&t.Gross, f.gross}, {&t.Payable, f.payable}, {&t.Receipts, f.receipts}, {&t.Refunds, f.refunds}, {&t.Dispatched, f.shipped}, {&t.Returned, f.returned},
	} {
		if !costing.ValidCents(item.value) || item.value > costing.MaxCents-*item.sum {
			return costing.ErrRange
		}
		*item.sum += item.value
	}
	if f.production.Valid {
		if t.CoveredCost == nil {
			t.CoveredCost = new(int64)
		}
		if !costing.ValidCents(f.extras) || !costing.ValidCents(f.production.Int64) || f.production.Int64+f.extras > costing.MaxCents-*t.CoveredCost {
			return costing.ErrRange
		}
		t.CoveredOrders++
		t.CoveredPayable += f.payable
		*t.CoveredCost += f.production.Int64 + f.extras
	}
	return nil
}

func (t *Totals) finish() {
	t.NetPaid = t.Receipts - t.Refunds
	t.Balance = t.Payable - t.NetPaid
	if t.CoveredCost != nil {
		profit := t.CoveredPayable - *t.CoveredCost
		t.CoveredProfit = &profit
		if t.CoveredPayable > 0 {
			margin, ok := costing.DisplayPercent(profit, t.CoveredPayable)
			if ok {
				t.CoveredMargin = &margin
			}
		}
	}
}
