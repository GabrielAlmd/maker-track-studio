package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/dto"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

var errArchivedPurchaseFilament = errors.New("select an active filament")
var errDuplicatePurchaseFilament = errors.New("filament already exists")
var errPurchaseBatchConflict = errors.New("This purchase operation was already used or its purchases were removed")

type PurchaseFilamentInput struct {
	ProductURL string `json:"product_url"`
	Brand      string `json:"brand" binding:"required,max=200"`
	Type       string `json:"type" binding:"required,max=200"`
	Color      string `json:"color" binding:"required,max=200"`
}

type PurchaseLineInput struct {
	purchaseDetailsInput
	FilamentID  uuid.UUID              `json:"filament_id"`
	NewFilament *PurchaseFilamentInput `json:"new_filament"`
	Price       float64                `json:"price" binding:"required,gt=0"`
	Amount      float64                `json:"amount" binding:"required,gt=0"`
}

type FilamentPurchaseBatchInput struct {
	OperationID  uuid.UUID           `json:"operation_id,omitempty"`
	PurchaseDate time.Time           `json:"purchase_date" binding:"required"`
	Items        []PurchaseLineInput `json:"items" binding:"required,min=1,max=100,dive"`
}

// CreateFilamentPurchaseBatch saves all lines and new filaments atomically using
// the existing schema, preserving compatibility with backups and older records.
func CreateFilamentPurchaseBatch(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		var input FilamentPurchaseBatchInput
		if err := c.ShouldBindJSON(&input); err != nil {
			c.JSON(400, gin.H{"error": "Invalid purchase input"})
			return
		}
		for _, item := range input.Items {
			if (item.FilamentID == uuid.Nil) == (item.NewFilament == nil) || math.IsInf(item.Price/item.Amount, 0) || !validPurchaseAmount(item.Amount) || !item.valid() {
				c.JSON(400, gin.H{"error": "Each line requires an existing or new filament and valid costs"})
				return
			}
			if f := item.NewFilament; f != nil {
				f.Brand, f.Type, f.Color = strings.TrimSpace(f.Brand), strings.TrimSpace(f.Type), strings.TrimSpace(f.Color)
				if f.Brand == "" || f.Type == "" || f.Color == "" || !optionalPurchaseURL(&f.ProductURL) {
					c.JSON(400, gin.H{"error": "New filament requires brand, type, color and a valid optional product URL"})
					return
				}
			}
		}
		receipt := models.PurchaseBatchReceipt{ID: input.OperationID}
		if receipt.ID != uuid.Nil {
			payload, err := json.Marshal(input)
			if err != nil {
				c.JSON(400, gin.H{"error": "Invalid purchase input"})
				return
			}
			sum := sha256.Sum256(payload)
			receipt.PayloadHash = hex.EncodeToString(sum[:])
			receipt.PurchaseIDs = make([]uuid.UUID, 0, len(input.Items))
		}
		result := make([]dto.FilamentPurchaseDTO, 0, len(input.Items))
		err := printerTransaction(db, func(tx *gorm.DB) error {
			if receipt.ID != uuid.Nil {
				var previous models.PurchaseBatchReceipt
				err := tx.Take(&previous, "id = ?", receipt.ID).Error
				switch {
				case err == nil:
					if previous.PayloadHash != receipt.PayloadHash {
						return errPurchaseBatchConflict
					}
					result, err = replayPurchaseBatch(tx, previous.PurchaseIDs)
					return err
				case !errors.Is(err, gorm.ErrRecordNotFound):
					return err
				}
			}
			for _, item := range input.Items {
				id := item.FilamentID
				if f := item.NewFilament; f != nil {
					brand, err := canonicalFilamentBrand(tx, f.Brand)
					if err != nil {
						return err
					}
					var matches int64
					if err := tx.Model(&models.Filament{}).Where(
						"LOWER(TRIM(brand)) = LOWER(?) AND LOWER(TRIM(type)) = LOWER(?) AND LOWER(TRIM(color)) = LOWER(?)",
						brand, f.Type, f.Color,
					).Count(&matches).Error; err != nil {
						return err
					}
					if matches > 0 {
						return errDuplicatePurchaseFilament
					}
					filament := models.Filament{ProductURL: f.ProductURL, Brand: brand, Type: f.Type, Color: f.Color, AvgPrice: item.Price / item.Amount, PersonalScore: 3}
					if err := tx.Create(&filament).Error; err != nil {
						return err
					}
					id = filament.ID
				} else {
					var filament models.Filament
					if err := tx.Where("id = ?", id).First(&filament).Error; err != nil {
						return err
					}
					if filament.Archived {
						return errArchivedPurchaseFilament
					}
				}
				p := models.FilamentPurchase{FilamentID: id, Price: item.Price, Amount: item.Amount, PurchaseDate: input.PurchaseDate}
				item.apply(&p)
				if err := tx.Create(&p).Error; err != nil {
					return err
				}
				if err := syncPurchaseStock(tx, p, nil); err != nil {
					return err
				}
				result = append(result, purchaseDTO(p))
				if receipt.ID != uuid.Nil {
					receipt.PurchaseIDs = append(receipt.PurchaseIDs, p.ID)
				}
			}
			if receipt.ID != uuid.Nil {
				return tx.Create(&receipt).Error
			}
			return nil
		})
		if errors.Is(err, errPurchaseBatchConflict) {
			c.JSON(http.StatusConflict, gin.H{"error": errPurchaseBatchConflict.Error()})
			return
		}
		if errors.Is(err, errArchivedPurchaseFilament) {
			c.JSON(http.StatusConflict, gin.H{"error": errArchivedPurchaseFilament.Error(), "code": "PURCHASE_FILAMENT_ARCHIVED"})
			return
		}
		if errors.Is(err, errDuplicatePurchaseFilament) {
			c.JSON(409, gin.H{"error": "Select the existing filament for this brand, type and color"})
			return
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(404, gin.H{"error": "Filament not found"})
			return
		}
		if err != nil {
			c.JSON(500, gin.H{"error": "Failed to record purchase"})
			return
		}
		c.JSON(201, result)
	}
}

func replayPurchaseBatch(tx *gorm.DB, ids []uuid.UUID) ([]dto.FilamentPurchaseDTO, error) {
	var purchases []models.FilamentPurchase
	if err := tx.Where("id IN ?", ids).Find(&purchases).Error; err != nil {
		return nil, err
	}
	if len(purchases) != len(ids) {
		return nil, errPurchaseBatchConflict
	}
	byID := make(map[uuid.UUID]models.FilamentPurchase, len(purchases))
	for _, purchase := range purchases {
		byID[purchase.ID] = purchase
	}
	result := make([]dto.FilamentPurchaseDTO, 0, len(ids))
	for _, id := range ids {
		result = append(result, purchaseDTO(byID[id]))
	}
	return result, nil
}
