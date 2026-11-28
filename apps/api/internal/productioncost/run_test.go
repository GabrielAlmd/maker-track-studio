package productioncost

import (
	"testing"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/google/uuid"
)

func TestMixedRunCostConservesCentsAndRejectExpense(t *testing.T) {
	a := uuid.MustParse("1c3794d7-ecb9-4dab-9037-42dd9a323483")
	b := uuid.MustParse("2c3794d7-ecb9-4dab-9037-42dd9a323483")
	items := []models.PrintRunItem{
		{ID: a, CostWeight: 2, Attempted: 3, Accepted: 2, Rejected: 1},
		{ID: b, CostWeight: 1, Attempted: 1, Rejected: 1},
	}
	shares, expense, err := allocateRun(101, items, false)
	if err != nil || shares[a].Cents != 67 || shares[b].Cents != 34 || expense != 34 {
		t.Fatal(shares, expense, err)
	}
	first, ok1 := shares[a].OrdinalCents(1, 1)
	second, ok2 := shares[a].OrdinalCents(2, 1)
	if !ok1 || !ok2 || first != 34 || second != 33 {
		t.Fatal(first, second)
	}
	if _, available := shares[b].OrdinalCents(1, 1); available {
		t.Fatal("zero accepted units created a cost range")
	}
	items[0].Accepted, items[0].CostWeight, items[1].CostWeight = 0, 0, 0
	shares, expense, err = allocateRun(101, items, false)
	if err != nil || len(shares) != 0 || expense != 101 {
		t.Fatalf("a failed mixed run still has a known whole run expense: %+v, %d, %v", shares, expense, err)
	}
}
