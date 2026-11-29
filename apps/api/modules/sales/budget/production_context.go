package budget

import (
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"gorm.io/gorm"
)

// ConfirmedProductionAssumptions resolves the immutable assumptions accepted
// by the customer. A Quick Sale without a production estimate has no snapshot
// to reuse and can use current catalogue defaults during planning.
func ConfirmedProductionAssumptions(tx *gorm.DB, line storage.SalesOrderItem) (*Assumptions, error) {
	terms, err := readRevision[OrderRevision](tx, line.SalesOrderID, 1)
	if err != nil {
		return nil, err
	}
	if terms.ProposalRevision == 0 {
		if terms.QuickSalePricing != nil && terms.QuickSalePricing.Production != nil {
			return &terms.QuickSalePricing.Production.Assumptions, nil
		}
		return nil, nil
	}
	proposal, err := readRevision[Proposal](tx, terms.ProposalID, terms.ProposalRevision)
	if err != nil {
		return nil, err
	}
	estimate, err := readRevision[Record](tx, proposal.BudgetID, proposal.BudgetRevision)
	if err != nil {
		return nil, err
	}
	for _, item := range estimate.Items {
		if line.BudgetLineID != nil && item.ID == *line.BudgetLineID {
			return &item.Assumptions, nil
		}
	}
	return nil, conflict("missing_line", "The order line's confirmed production assumptions are unavailable")
}
