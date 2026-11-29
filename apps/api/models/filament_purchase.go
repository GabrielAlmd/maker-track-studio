package models

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type FilamentPurchase struct {
	Supplier          string    `gorm:"not null;default:''"`
	SupplierReference string    `gorm:"not null;default:''"`
	PurchaseURL       string    `gorm:"not null;default:''"`
	ID                uuid.UUID `gorm:"type:uuid;primaryKey"`
	FilamentID        uuid.UUID `gorm:"type:uuid;not null"`
	Filament          Filament  `gorm:"foreignKey:FilamentID"`
	Price             float64   `gorm:"not null"`
	Amount            float64   `gorm:"not null"` // in kg
	PurchaseDate      time.Time `gorm:"not null"`
	CreatedAt         time.Time
	UpdatedAt         time.Time
}

func (FilamentPurchase) TableName() string {
	return "filament_purchases"
}

func (fp *FilamentPurchase) BeforeCreate(_ *gorm.DB) error {
	ensureUUID(&fp.ID)
	return nil
}

// PurchaseBatchReceipt records the identity of an explicit purchase commit so
// retrying a lost reply cannot create new purchases or inventory movements.
type PurchaseBatchReceipt struct {
	ID          uuid.UUID   `gorm:"type:uuid;primaryKey"`
	PayloadHash string      `gorm:"not null"`
	PurchaseIDs []uuid.UUID `gorm:"serializer:json;not null"`
}

func ValidatePurchaseBatchReceipt(receipt PurchaseBatchReceipt) error {
	hash, err := hex.DecodeString(receipt.PayloadHash)
	if receipt.ID == uuid.Nil || err != nil || len(hash) != sha256.Size || len(receipt.PurchaseIDs) < 1 || len(receipt.PurchaseIDs) > 100 {
		return errors.New("invalid purchase batch receipt")
	}
	seen := make(map[uuid.UUID]bool, len(receipt.PurchaseIDs))
	for _, id := range receipt.PurchaseIDs {
		if id == uuid.Nil || seen[id] {
			return errors.New("invalid purchase batch receipt")
		}
		seen[id] = true
	}
	return nil
}
