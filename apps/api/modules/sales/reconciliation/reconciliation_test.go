package reconciliation

import (
	"database/sql"
	"errors"
	"testing"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/internal/costing"
)

func TestCohortBoundsAndCapturedZero(t *testing.T) {
	var total Totals
	fact := orderFacts{gross: 1, payable: 1, production: sql.NullInt64{Valid: true}}
	if err := total.add(fact); err != nil {
		t.Fatal(err)
	}
	total.finish()
	if total.CoveredCost == nil || *total.CoveredCost != 0 || *total.CoveredProfit != 1 || *total.CoveredMargin != 10000 {
		t.Fatal(total)
	}
	for _, large := range []orderFacts{
		{gross: costing.MaxCents, payable: costing.MaxCents},
		{production: sql.NullInt64{Valid: true, Int64: costing.MaxCents}, extras: 1},
	} {
		current := total
		if err := current.add(large); !errors.Is(err, costing.ErrRange) {
			t.Fatalf("expected checked overflow: %v", err)
		}
	}
}
