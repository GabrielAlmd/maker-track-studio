package models

import (
	"time"

	"github.com/google/uuid"
)

// DraftScopeKey is internal installation metadata. Backup export and import
// copy only managed application settings, excluding this key.
const DraftScopeKey = "workflow_draft_scope"

func NewDraftScope() AppConfig {
	now := time.Now()
	return AppConfig{Key: DraftScopeKey, Value: uuid.NewString(), Type: "string", CreatedAt: now, UpdatedAt: now}
}
