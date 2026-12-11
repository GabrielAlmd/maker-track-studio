package handlers

import (
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func GetDraftScope(db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		var scope models.AppConfig
		c.Header("Cache-Control", "no-store")
		if err := db.Take(&scope, "key = ?", models.DraftScopeKey).Error; err != nil || uuid.Validate(scope.Value) != nil {
			c.JSON(500, gin.H{"error": "Workflow draft scope is unavailable"})
			return
		}
		c.JSON(200, gin.H{"scope": scope.Value})
	}
}
