package handlers

import (
	"archive/zip"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/inventory"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules"
	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	desktopDataFormatVersion = 1
	// RecoveryBackupDirectoryKey is supplied only by the owning runtime.
	RecoveryBackupDirectoryKey = "maker-track-recovery-backup-directory"
	desktopDataSchemaVersion   = 27
	desktopDataMaxImportSize   = 64 << 20
	// Leave room for browser multipart framing under the 64 MiB LAN request cap.
	desktopDataMaxExportSize = desktopDataMaxImportSize - (64 << 10)
)

var errBackupSize = errors.New("Backup exceeds the supported restore size")

type desktopDataManifest struct {
	FormatVersion    int       `json:"format_version"`
	SchemaVersion    int       `json:"schema_version"`
	ExportedAt       time.Time `json:"exported_at"`
	Driver           string    `json:"driver"`
	MigrationEntries []string  `json:"migration_entries,omitempty"`
}

func GetDesktopDataExport(db *gorm.DB, installed *modules.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !desktopDataAvailable(db) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Desktop data export is only available in desktop SQLite mode"})
			return
		}

		path, err := stageDesktopDataBackup(db, installed, "")
		if err != nil {
			backupCreationError(c, err)
			return
		}
		defer os.Remove(path)
		filename := fmt.Sprintf("3d-printing-cost-tracker-export-%s.zip", time.Now().UTC().Format("20060102-150405"))
		c.Header("Content-Type", "application/zip")
		c.FileAttachment(path, filename)
	}
}

func ImportDesktopData(db *gorm.DB, installed *modules.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !desktopDataAvailable(db) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Desktop data import is only available in desktop SQLite mode"})
			return
		}

		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, desktopDataMaxImportSize+(1<<20))
		fileHeader, err := c.FormFile("file")
		if err != nil {
			var tooLarge *http.MaxBytesError
			if errors.As(err, &tooLarge) {
				c.JSON(400, gin.H{"code": "BACKUP_INPUT_SIZE_LIMIT", "error": "Backup upload is too large"})
				return
			}
			c.JSON(http.StatusBadRequest, gin.H{"error": "Backup file is required"})
			return
		}

		if fileHeader.Size > desktopDataMaxImportSize {
			c.JSON(http.StatusBadRequest, gin.H{"code": "BACKUP_INPUT_SIZE_LIMIT", "error": "Backup file is too large"})
			return
		}

		file, err := fileHeader.Open()
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Failed to read backup file"})
			return
		}
		defer file.Close()

		manifest, snapshotBytes, err := readDesktopDataArchive(file, fileHeader.Size)
		if err != nil {
			if errors.Is(err, errBackupSize) {
				c.JSON(http.StatusBadRequest, gin.H{"code": "BACKUP_INPUT_SIZE_LIMIT", "error": err.Error()})
			} else {
				c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			}
			return
		}

		if err := validateDesktopDataManifest(manifest); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		snapshotPath, err := writeImportedSnapshot(snapshotBytes)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to stage imported backup"})
			return
		}
		defer os.Remove(snapshotPath)

		sourceDB, err := gorm.Open(sqlite.Open(snapshotPath), &gorm.Config{Logger: db.Logger})
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Backup file contains an invalid database"})
			return
		}
		sourceDB = sourceDB.WithContext(c.Request.Context())
		sourceSQLDB, err := sourceDB.DB()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to open backup database"})
			return
		}
		// Close before removing the staged file, including on Windows.
		defer sourceSQLDB.Close()
		backupData, err := validateRestoreSource(sourceDB, installed, manifest)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err := installed.CheckBackupTables(db); err != nil {
			c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
			return
		}

		var recoveryErr error
		beforeReplace := func() error {
			directory := c.GetString(RecoveryBackupDirectoryKey)
			_, recoveryErr = SaveDesktopDataBackup(db, installed, directory, 5)
			return recoveryErr
		}
		if err := importDesktopDataSnapshot(db, sourceDB, installed, backupData, beforeReplace, manifest.SchemaVersion); err != nil {
			if recoveryErr != nil {
				backupCreationError(c, recoveryErr)
				return
			}
			if errors.Is(err, models.ErrInvalidModelMaterials) {
				c.JSON(400, gin.H{"error": "Backup contains invalid model material requirements"})
				return
			}
			if errors.Is(err, inventory.ErrInvalid) {
				c.JSON(400, gin.H{"error": "Backup contains invalid inventory history"})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to import desktop data"})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"message":          "Desktop data imported successfully",
			"schema_version":   manifest.SchemaVersion,
			"migration_needed": false,
		})
	}
}

func backupCreationError(c *gin.Context, err error) {
	if errors.Is(err, errBackupSize) {
		c.Header("X-Backup-Error", "BACKUP_SIZE_LIMIT")
		c.JSON(500, gin.H{"code": "BACKUP_SIZE_LIMIT", "error": "Workspace exceeds the portable backup size limit"})
		return
	}
	c.Header("X-Backup-Error", "BACKUP_CREATION_FAILED")
	c.JSON(500, gin.H{"code": "BACKUP_CREATION_FAILED", "error": "Could not create a verified recovery backup"})
}

func validateRestoreSource(sourceDB *gorm.DB, installed *modules.Registry, manifest *desktopDataManifest) (map[string]any, error) {
	var integrity string
	if err := sourceDB.Raw("PRAGMA integrity_check").Scan(&integrity).Error; err != nil || integrity != "ok" {
		return nil, errors.New("Backup database is invalid (integrity check failed)")
	}
	if err := installed.CheckBackupTables(sourceDB); err != nil {
		return nil, err
	}
	if manifest.SchemaVersion >= 2 && !sourceDB.Migrator().HasTable(&models.Printer{}) {
		return nil, errors.New("Backup is missing printer data")
	}
	if manifest.SchemaVersion >= 3 && (!sourceDB.Migrator().HasColumn(&models.Printer{}, "cost_config") ||
		!sourceDB.Migrator().HasColumn(&models.PrintJob{}, "printer_id") ||
		!sourceDB.Migrator().HasColumn(&models.PrintJob{}, "printer_cost")) {
		return nil, errors.New("Backup is missing printer cost data")
	}
	if manifest.SchemaVersion >= 5 && (!sourceDB.Migrator().HasColumn(&models.PrintJobFilament{}, "estimated_weight_g") ||
		!sourceDB.Migrator().HasColumn(&models.PrintJobFilament{}, "waste_weight_g") ||
		!sourceDB.Migrator().HasColumn(&models.PrintJobFilament{}, "measurement_state")) {
		return nil, errors.New("Backup is missing material measurement data")
	}
	if manifest.SchemaVersion >= 6 && (!sourceDB.Migrator().HasTable(&models.PrintRun{}) || !sourceDB.Migrator().HasTable(&models.PrintRunItem{}) || !sourceDB.Migrator().HasTable(&models.ProductionOperation{}) || !sourceDB.Migrator().HasColumn(&models.PrintJob{}, "workflow_version") || !sourceDB.Migrator().HasColumn(&models.PrintJob{}, "revision") || !sourceDB.Migrator().HasColumn(&models.PrintJobFilament{}, "print_run_id")) {
		return nil, errors.New("Backup is missing production data")
	}
	if manifest.SchemaVersion >= 19 && !sourceDB.Migrator().HasColumn(&models.PrintRun{}, "estimated_time_minutes") {
		return nil, errors.New("Backup is missing production estimates")
	}
	if manifest.SchemaVersion >= models.RunCostBackupSchema && (!sourceDB.Migrator().HasColumn(&models.PrintRun{}, "cost") ||
		!sourceDB.Migrator().HasColumn(&models.PrintRunItem{}, "cost_weight")) {
		return nil, errors.New("Backup is missing production cost evidence columns")
	}
	if manifest.SchemaVersion >= models.ProductionContextBackupSchema && (!sourceDB.Migrator().HasColumn(&models.PrintRun{}, "source_label") ||
		!sourceDB.Migrator().HasColumn(&models.PrintRun{}, "estimated_time_basis") || !sourceDB.Migrator().HasColumn(&models.PrintRunItem{}, "source_model") ||
		!sourceDB.Migrator().HasColumn(&models.PrintRunItem{}, "model_minutes_per_unit") || !sourceDB.Migrator().HasColumn(&models.PrintJobFilament{}, "source_tool") ||
		!sourceDB.Migrator().HasColumn(&models.PrintJobFilament{}, "model_estimate_sources")) {
		return nil, errors.New("Backup is missing production estimate provenance columns")
	}
	if manifest.SchemaVersion >= 23 && (!sourceDB.Migrator().HasColumn(&models.Filament{}, "product_url") ||
		!sourceDB.Migrator().HasColumn(&models.FilamentPurchase{}, "purchase_url") ||
		!sourceDB.Migrator().HasColumn(&models.FilamentPurchase{}, "supplier") ||
		!sourceDB.Migrator().HasColumn(&models.FilamentPurchase{}, "supplier_reference")) {
		return nil, errors.New("Backup is missing filament supplier fields")
	}
	if manifest.SchemaVersion >= 21 && (!sourceDB.Migrator().HasColumn(&models.Filament{}, "warnings_disabled") || !sourceDB.Migrator().HasColumn(&models.Filament{}, "archived")) {
		return nil, errors.New("Backup is missing material lifecycle settings")
	}
	if manifest.SchemaVersion >= 20 && !sourceDB.Migrator().HasTable(&models.ModelMaterialRequirement{}) {
		return nil, errors.New("Backup is missing model material requirements")
	}
	if manifest.SchemaVersion >= 7 && !sourceDB.Migrator().HasTable(&inventory.Movement{}) {
		return nil, errors.New("Backup is missing inventory history")
	}
	if manifest.SchemaVersion >= 8 && !sourceDB.Migrator().HasColumn(&inventory.Movement{}, "source_key") {
		return nil, errors.New("Backup is missing inventory source references")
	}
	if manifest.SchemaVersion >= 9 && (!sourceDB.Migrator().HasColumn(&inventory.Movement{}, "counted_quantity") || !sourceDB.Migrator().HasColumn(&inventory.Movement{}, "expected_revision")) {
		return nil, errors.New("Backup is missing inventory count history")
	}
	if manifest.SchemaVersion >= 10 && !sourceDB.Migrator().HasColumn(&models.Filament{}, "stock_threshold_mg") {
		return nil, errors.New("Backup is missing inventory thresholds")
	}
	if manifest.SchemaVersion >= 11 && (!sourceDB.Migrator().HasColumn(&inventory.Movement{}, "units") || !sourceDB.Migrator().HasColumn(&inventory.Movement{}, "reference")) {
		return nil, errors.New("Backup is missing finished goods fields")
	}
	backupData, err := installed.ValidateBackups(sourceDB, manifest.SchemaVersion)
	if err != nil {
		return nil, err
	}
	return backupData, checkBackupForeignKeys(sourceDB)
}

func checkBackupForeignKeys(db *gorm.DB) error {
	rows, err := db.Raw("PRAGMA foreign_key_check").Rows()
	if err != nil {
		return errors.New("Backup database foreign key check failed")
	}
	defer rows.Close()
	if rows.Next() {
		return errors.New("Backup database has invalid foreign keys")
	}
	if rows.Err() != nil {
		return errors.New("Backup database foreign key check failed")
	}
	return nil
}

func desktopDataAvailable(db *gorm.DB) bool {
	return db.Dialector.Name() == "sqlite"
}

func writeDesktopDataArchive(db *gorm.DB, destination io.Writer) error {
	snapshotPath, err := createSQLiteSnapshot(db)
	if err != nil {
		return err
	}
	defer os.Remove(snapshotPath)

	info, err := os.Stat(snapshotPath)
	if err != nil {
		return err
	}
	if info.Size() > desktopDataMaxImportSize {
		return errBackupSize
	}
	snapshotDB, err := gorm.Open(sqlite.Open(snapshotPath), &gorm.Config{Logger: db.Logger})
	if err != nil {
		return err
	}

	snapshotSQLDB, err := snapshotDB.DB()
	if err != nil {
		return err
	}
	defer snapshotSQLDB.Close()
	if err := snapshotDB.WithContext(db.Statement.Context).Connection(func(conn *gorm.DB) error {
		// The exported file must exclude unmanaged settings even in free pages.
		if err := conn.Exec("PRAGMA secure_delete = ON").Error; err != nil {
			return err
		}
		return removeUnmanagedAppConfig(conn)
	}); err != nil {
		return err
	}
	if err := snapshotSQLDB.Close(); err != nil {
		return err
	}

	snapshot, err := os.Open(snapshotPath)
	if err != nil {
		return err
	}

	defer snapshot.Close()
	manifest, err := buildDesktopDataManifest(db)
	if err != nil {
		return err
	}

	manifestBytes, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}

	if len(manifestBytes) > desktopDataMaxImportSize {
		return errBackupSize
	}
	writer := zip.NewWriter(destination)
	if err := writeZipEntry(writer, "manifest.json", manifestBytes); err != nil {
		return err
	}
	entry, err := writer.Create("app.db")
	if err != nil {
		return err
	}
	if _, err := io.Copy(entry, snapshot); err != nil {
		return err
	}
	return writer.Close()
}

func writeZipEntry(writer *zip.Writer, name string, data []byte) error {
	entry, err := writer.Create(name)
	if err != nil {
		return err
	}
	_, err = entry.Write(data)
	return err
}

func createSQLiteSnapshot(db *gorm.DB) (string, error) {
	tempFile, err := os.CreateTemp("", "desktop-export-*.db")
	if err != nil {
		return "", err
	}
	tempPath := tempFile.Name()
	if err := tempFile.Close(); err != nil {
		_ = os.Remove(tempPath)
		return "", err
	}
	// VACUUM INTO accepts an existing empty file. Keep its private 0600 mode.

	if err := db.Exec("VACUUM INTO ?", tempPath).Error; err != nil {
		_ = os.Remove(tempPath)
		return "", err
	}

	return tempPath, nil
}

func buildDesktopDataManifest(db *gorm.DB) (*desktopDataManifest, error) {
	migrationEntries, err := loadMigrationEntries(db)
	if err != nil {
		return nil, err
	}

	return &desktopDataManifest{
		FormatVersion:    desktopDataFormatVersion,
		SchemaVersion:    desktopDataSchemaVersion,
		ExportedAt:       time.Now().UTC(),
		Driver:           db.Dialector.Name(),
		MigrationEntries: migrationEntries,
	}, nil
}

func loadMigrationEntries(db *gorm.DB) ([]string, error) {
	if !db.Migrator().HasTable("schema_migrations") {
		return nil, nil
	}

	var entries []string
	if err := db.Table("schema_migrations").Order("version asc").Pluck("version", &entries).Error; err != nil {
		return nil, err
	}
	return entries, nil
}

func readDesktopDataArchive(payload io.ReaderAt, size int64) (*desktopDataManifest, []byte, error) {
	if size > desktopDataMaxImportSize {
		return nil, nil, errBackupSize
	}
	reader, err := zip.NewReader(payload, size)
	if err != nil {
		return nil, nil, errors.New("Backup file must be a valid ZIP archive")
	}

	var (
		manifest      desktopDataManifest
		manifestFound bool
		snapshotBytes []byte
	)

	seen := map[string]bool{}
	for _, file := range reader.File {
		if file.UncompressedSize64 > desktopDataMaxImportSize {
			return nil, nil, errBackupSize
		}
		if seen[file.Name] {
			return nil, nil, errors.New("Backup archive contains duplicate files")
		}
		seen[file.Name] = true
		switch file.Name {
		case "manifest.json":
			body, err := readZipFile(file)
			if err != nil {
				return nil, nil, errors.New("Failed to read backup manifest")
			}
			if err := json.Unmarshal(body, &manifest); err != nil {
				return nil, nil, errors.New("Backup manifest is invalid")
			}
			manifestFound = true
		case "app.db":
			body, err := readZipFile(file)
			if err != nil {
				return nil, nil, errors.New("Failed to read backup database")
			}
			snapshotBytes = body
		default:
			return nil, nil, errors.New("Backup archive contains unsupported files")
		}
	}

	if !manifestFound {
		return nil, nil, errors.New("Backup manifest is missing")
	}
	if len(snapshotBytes) == 0 {
		return nil, nil, errors.New("Backup database is missing")
	}

	return &manifest, snapshotBytes, nil
}

func readZipFile(file *zip.File) ([]byte, error) {
	rc, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()

	body, err := io.ReadAll(io.LimitReader(rc, desktopDataMaxImportSize+1))
	if err != nil {
		return nil, err
	}
	if len(body) > desktopDataMaxImportSize {
		return nil, errBackupSize
	}
	return body, nil
}

func validateDesktopDataManifest(manifest *desktopDataManifest) error {
	if manifest.FormatVersion != desktopDataFormatVersion {
		return fmt.Errorf("Unsupported backup format version: %d", manifest.FormatVersion)
	}
	if manifest.Driver != "sqlite" {
		return errors.New("Backup was not generated from a SQLite desktop database")
	}
	if manifest.SchemaVersion < 1 || manifest.SchemaVersion > desktopDataSchemaVersion {
		return fmt.Errorf("Backup schema version %d is not compatible with this build", manifest.SchemaVersion)
	}
	return nil
}

func writeImportedSnapshot(snapshotBytes []byte) (string, error) {
	tempFile, err := os.CreateTemp("", "desktop-import-*.db")
	if err != nil {
		return "", err
	}
	_, err = tempFile.Write(snapshotBytes)
	closeErr := tempFile.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(tempFile.Name())
		return "", err
	}

	return tempFile.Name(), nil
}

func importDesktopDataSnapshot(targetDB, sourceDB *gorm.DB, installed *modules.Registry, backupData map[string]any, beforeReplace func() error, schemaVersion int) error {
	var (
		appConfigs        []models.AppConfig
		filaments         []models.Filament
		modelsList        []models.Model
		modelMaterials    []models.ModelMaterialRequirement
		filamentPurchases []models.FilamentPurchase
		purchaseReceipts  []models.PurchaseBatchReceipt
		printJobs         []models.PrintJob
		printJobFilaments []models.PrintJobFilament
		printers          []models.Printer
		runs              []models.PrintRun
		items             []models.PrintRunItem
		operations        []models.ProductionOperation
		movements         []inventory.Movement
	)

	// Version 1 snapshots have no printers table. They are upgraded inside the
	// target transaction with one migrated printer while historical jobs remain
	// unassigned and continue to use their imported global cost configuration.
	legacySnapshot := !sourceDB.Migrator().HasTable(&models.Printer{})
	if !legacySnapshot {
		if err := sourceDB.Order("created_at asc").Find(&printers).Error; err != nil {
			return err
		}
	}
	activePrinters, defaultPrinters := 0, 0
	for _, printer := range printers {
		if err := models.ValidatePrinter(printer); err != nil {
			return err
		}
		if !printer.IsArchived {
			activePrinters++
		}
		if printer.IsDefault {
			defaultPrinters++
		}
	}
	if (activePrinters > 0 && defaultPrinters != 1) || (activePrinters == 0 && defaultPrinters != 0) {
		return errors.New("Backup has an invalid default printer configuration")
	}

	if err := sourceDB.Order("key asc").Find(&appConfigs).Error; err != nil {
		return err
	}
	managedConfigs := appConfigs[:0]
	for _, config := range appConfigs {
		if isManagedAppConfigKey(config.Key) {
			managedConfigs = append(managedConfigs, config)
		}
	}
	appConfigs = managedConfigs
	if err := sourceDB.Order("created_at asc").Find(&filaments).Error; err != nil {
		return err
	}
	for i := range filaments {
		filament := &filaments[i]
		if !optionalPurchaseURL(&filament.ProductURL) {
			return errors.New("Backup contains an invalid filament product URL")
		}
		if filament.StockThresholdMG < 0 || filament.StockThresholdMG > inventory.MaxQuantity {
			return fmt.Errorf("invalid inventory threshold")
		}
	}
	if err := sourceDB.Order("created_at asc").Find(&modelsList).Error; err != nil {
		return err
	}
	if sourceDB.Migrator().HasTable(&models.ModelMaterialRequirement{}) {
		if err := readModelMaterialBackup(sourceDB, modelsList, filaments, &modelMaterials); err != nil {
			return err
		}
	}
	if err := sourceDB.Order("created_at asc").Find(&filamentPurchases).Error; err != nil {
		return err
	}
	for i := range filamentPurchases {
		purchase := &filamentPurchases[i]
		details := purchaseDetailsInput{Supplier: &purchase.Supplier, SupplierRef: &purchase.SupplierReference, PurchaseURL: &purchase.PurchaseURL}
		if !details.valid() {
			return errors.New("Backup contains invalid purchase details")
		}
	}
	// The receipt table was added without changing the underlying business data
	// format. Backups made before receipts existed are still valid.
	if sourceDB.Migrator().HasTable(&models.PurchaseBatchReceipt{}) {
		if err := sourceDB.Find(&purchaseReceipts).Error; err != nil {
			return err
		}
		for _, receipt := range purchaseReceipts {
			if err := models.ValidatePurchaseBatchReceipt(receipt); err != nil {
				return err
			}
		}
	}
	if err := sourceDB.Order("created_at asc").Find(&printJobs).Error; err != nil {
		return err
	}
	printerIDs := make(map[string]bool, len(printers))
	for _, printer := range printers {
		printerIDs[printer.ID.String()] = true
	}
	for _, job := range printJobs {
		if job.PrinterID == nil {
			if job.PrinterCost != nil {
				return errors.New("Backup contains an unassigned printer cost snapshot")
			}
			continue
		}
		if !printerIDs[job.PrinterID.String()] {
			return errors.New("Backup references a missing printer")
		}
		if err := models.ValidatePrinterCostSnapshot(job.PrinterCost); err != nil {
			return err
		}
	}
	if err := sourceDB.Order("created_at asc").Find(&printJobFilaments).Error; err != nil {
		return err
	}
	for i := range printJobFilaments {
		row := &printJobFilaments[i]
		if row.MeasurementState == "" {
			row.MeasurementState = "legacy_unverified"
		}
		if row.MeasurementState != "legacy_unverified" && row.MeasurementState != "estimated" && row.MeasurementState != "verified" {
			return errors.New("Backup has an invalid material measurement state")
		}
		if row.MeasurementState != "legacy_unverified" && (row.WeightUsed <= 0 || math.IsNaN(row.WeightUsed) || math.IsInf(row.WeightUsed, 0)) ||
			row.EstimatedWeightG != nil && (*row.EstimatedWeightG <= 0 || math.IsNaN(*row.EstimatedWeightG) || math.IsInf(*row.EstimatedWeightG, 0)) ||
			row.WasteWeightG != nil && (*row.WasteWeightG < 0 || *row.WasteWeightG > row.WeightUsed || math.IsNaN(*row.WasteWeightG) || math.IsInf(*row.WasteWeightG, 0)) {
			return errors.New("Backup has invalid material grams")
		}
	}

	if sourceDB.Migrator().HasTable(&models.PrintRun{}) {
		if err := sourceDB.Find(&runs).Error; err != nil {
			return err
		}
		if err := sourceDB.Find(&items).Error; err != nil {
			return err
		}
		if err := sourceDB.Find(&operations).Error; err != nil {
			return err
		}
		if err := validateProductionBackup(printJobs, runs, items, printJobFilaments, operations, printerIDs, schemaVersion); err != nil {
			return err
		}
	}
	if sourceDB.Migrator().HasTable(&inventory.Movement{}) {
		columns := "sequence, operation_id, source_id, item_type, item_id, kind, quantity, reason, actor, created_at"
		if sourceDB.Migrator().HasColumn(&inventory.Movement{}, "source_key") {
			columns += ", source_key"
		}
		if sourceDB.Migrator().HasColumn(&inventory.Movement{}, "counted_quantity") {
			columns += ", counted_quantity, expected_revision"
		}
		if sourceDB.Migrator().HasColumn(&inventory.Movement{}, "units") {
			columns += ", units, reference"
		}
		if err := sourceDB.Select(columns).Order("sequence").Find(&movements).Error; err != nil {
			return err
		}
		if err := inventory.ValidateOutputSources(movements, runs, items); err != nil {
			return err
		}
		if err := inventory.ValidateHistory(movements, filaments, modelsList); err != nil {
			return err
		}
	}
	// All source rows have been read and validated; take the recovery snapshot
	// immediately before the first destructive operation.
	if err := beforeReplace(); err != nil {
		return err
	}

	// Bound the number of SQL parameters for large backups.
	tx := targetDB.Session(&gorm.Session{CreateBatchSize: 50}).Begin()
	if tx.Error != nil {
		return tx.Error
	}

	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
			panic(r)
		}
	}()

	deleteSession := tx.Session(&gorm.Session{AllowGlobalUpdate: true})
	if err := installed.DeleteBackups(tx); err != nil {
		tx.Rollback()
		return err
	}
	for _, model := range []any{
		&models.PrintJobFilament{}, &models.ModelMaterialRequirement{},
		&inventory.Movement{}, &models.PrintRunItem{}, &models.PrintRun{}, &models.ProductionOperation{},
		&models.FilamentPurchase{}, &models.PurchaseBatchReceipt{},
		&models.PrintJob{},
		&models.Printer{},
		&models.Model{},
		&models.Filament{},
		&models.AppConfig{},
	} {
		if err := deleteSession.Delete(model).Error; err != nil {
			tx.Rollback()
			return err
		}
	}

	if err := createBatch(tx, &filaments); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &printers); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &modelsList); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &modelMaterials); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &movements); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &purchaseReceipts); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &filamentPurchases); err != nil {
		tx.Rollback()
		return err
	}
	// SQLite rejects DEFAULT inside a multi-row VALUES list. GORM emits it
	// when nullable print_time_minutes values are mixed with explicit times.
	if err := createBatch(tx.Session(&gorm.Session{CreateBatchSize: 1}), &printJobs); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &runs); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &items); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx, &operations); err != nil {
		tx.Rollback()
		return err
	}
	if err := installed.RestoreBackups(tx, backupData); err != nil {
		tx.Rollback()
		return err
	}
	// Material estimate/waste nulls require the same SQLite-safe row batches.
	if err := createBatch(tx.Session(&gorm.Session{CreateBatchSize: 1}), &printJobFilaments); err != nil {
		tx.Rollback()
		return err
	}
	if err := createBatch(tx.Clauses(clause.OnConflict{UpdateAll: true}), &appConfigs); err != nil {
		tx.Rollback()
		return err
	}
	needsPrinterMigration := legacySnapshot
	for _, job := range printJobs {
		if job.PrinterID == nil || job.PrinterCost == nil {
			needsPrinterMigration = true
			break
		}
	}
	if needsPrinterMigration {
		if err := models.MigrateLegacyPrintJobCosts(tx); err != nil {
			tx.Rollback()
			return err
		}
	}

	if err := models.NormalizeLegacyProduction(tx); err != nil {
		tx.Rollback()
		return err
	}
	// Restored data may have identical IDs and revisions but different history.
	// Rotate the local draft scope in the same transaction as replacement.
	scope := models.NewDraftScope()
	if err := tx.Create(&scope).Error; err != nil {
		tx.Rollback()
		return err
	}
	if err := checkBackupForeignKeys(tx); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit().Error
}

func createBatch[T any](tx *gorm.DB, values *[]T) error {
	if len(*values) == 0 {
		return nil
	}
	return tx.Create(values).Error
}

func removeUnmanagedAppConfig(db *gorm.DB) error {
	var configs []models.AppConfig
	if err := db.Find(&configs).Error; err != nil {
		return err
	}
	for _, config := range configs {
		if !isManagedAppConfigKey(config.Key) {
			if err := db.Delete(&config).Error; err != nil {
				return err
			}
		}
	}
	return nil
}
