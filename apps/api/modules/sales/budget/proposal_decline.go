package budget

import (
	"errors"
	"strings"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules/sales/storage"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const ProposalDeclineBackupSchema = 27
const proposalDeclineResource = "proposal_decline"

type ProposalDecline struct {
	ID         uuid.UUID `json:"id" gorm:"type:uuid;primaryKey"`
	Revision   int64     `json:"revision" gorm:"primaryKey;autoIncrement:false"`
	Reason     string    `json:"reason" gorm:"not null"`
	DeclinedAt time.Time `json:"declined_at" gorm:"not null"`
}

func (ProposalDecline) TableName() string { return "business_proposal_declines" }

type DeclineCommand struct {
	Command
	Reason string `json:"reason"`
}

func declineProposal(db *gorm.DB, id uuid.UUID, input DeclineCommand) (ProposalDecline, error) {
	input.Reason = strings.TrimSpace(input.Reason)
	return execute(db, proposalDeclineResource, id, input.Command, input, func(tx *gorm.DB) (ProposalDecline, uuid.UUID, int64, error) {
		var event ProposalDecline
		if err := requireBusinessEnabled(tx); err != nil {
			return event, id, 0, err
		}
		if !validText(input.Reason, 1, 500) {
			return event, id, 0, invalid("reason", "Provide a reason of 1 to 500 characters")
		}
		p, err := readRevision[Proposal](tx, id, input.ExpectedRevision)
		var missingRevision *problem
		if errors.As(err, &missingRevision) && missingRevision.Code == "not_found" {
			current, latestErr := readRevision[Proposal](tx, id, 0)
			if latestErr != nil {
				return event, id, 0, latestErr
			}
			return event, id, 0, stale(current.Revision)
		}
		if err != nil {
			return event, id, 0, err
		}
		now := time.Now().UTC()
		if err := requireOpenProposal(tx, p, now); err != nil {
			return event, id, 0, err
		}
		event = ProposalDecline{ID: id, Revision: p.Revision, Reason: input.Reason, DeclinedAt: now}
		return event, id, p.Revision, tx.Create(&event).Error
	})
}

func requireOpenProposal(tx *gorm.DB, p Proposal, now time.Time) error {
	status, _, err := proposalLifecycle(tx, p, now)
	if err != nil {
		return err
	}
	switch status {
	case "issued":
		if now.Before(*p.IssuedAt) {
			return conflict("proposal_clock_conflict", "Check the system clock before recording a proposal decision")
		}
		return nil
	case "declined":
		return conflict("proposal_declined", "This proposal revision has been declined")
	case "superseded":
		return conflict("superseded", "Use the latest issued revision")
	case "accepted":
		return conflict("already_confirmed", "This proposal already has a confirmed order")
	default:
		return conflict("ineligible_revision", "Use a current, unexpired issued proposal")
	}
}

// Both commands read this state only after acquiring the SQLite writer lock.
// The decline row is the terminal activity record for the exact issued revision.
func proposalLifecycle(tx *gorm.DB, p Proposal, now time.Time) (string, *ProposalDecline, error) {
	if p.IssuedAt == nil {
		return "draft", nil, nil
	}
	var decline ProposalDecline
	result := tx.Limit(1).Find(&decline, "id = ? AND revision = ?", p.ID, p.Revision)
	if result.Error != nil {
		return "", nil, result.Error
	}
	if result.RowsAffected == 1 {
		return "declined", &decline, nil
	}
	var newer int64
	if err := tx.Model(&Proposal{}).Where("id = ? AND revision > ? AND issued_at IS NOT NULL", p.ID, p.Revision).Count(&newer).Error; err != nil {
		return "", nil, err
	}
	if newer > 0 {
		return "superseded", nil, nil
	}
	var accepted int64
	if err := tx.Model(&storage.SalesOrder{}).Where("accepted_proposal_id = ?", p.ID).Count(&accepted).Error; err != nil {
		return "", nil, err
	}
	if accepted > 0 {
		return "accepted", nil, nil
	}
	if p.Terms.ValidUntil < now.UTC().Format(time.DateOnly) {
		return "expired", nil, nil
	}
	return "issued", nil, nil
}
