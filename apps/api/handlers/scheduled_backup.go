package handlers

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/modules"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

var managedBackupName = regexp.MustCompile(`^maker-track-backup-[0-9]{8}T[0-9]{6}\.[0-9]{9}Z-[0-9]+\.zip$`)

// SaveDesktopDataBackup shares the desktop ZIP format and consistent SQLite
// snapshot path. Publish only complete, synced files; prune only after success.
// Callers must serialize access to the destination and the workspace.
func SaveDesktopDataBackup(db *gorm.DB, installed *modules.Registry, directory string, retention int) (string, error) {
	if strings.TrimSpace(directory) == "" || retention < 1 {
		return "", fmt.Errorf("backup directory and positive retention required")
	}
	if err := os.MkdirAll(directory, 0o700); err != nil {
		return "", err
	}
	staged, err := stageDesktopDataBackup(db, installed, directory)
	if err != nil {
		return "", err
	}
	suffix := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(staged), ".maker-track-backup-"), ".tmp")
	name := "maker-track-backup-" + time.Now().UTC().Format("20060102T150405.000000000Z") + "-" + suffix + ".zip"
	return publishDesktopDataBackup(staged, directory, name, retention, os.Remove)
}

func publishDesktopDataBackup(staged, directory, name string, retention int, removeOld func(string) error) (string, error) {
	defer os.Remove(staged)
	path := filepath.Join(directory, name)
	if err := os.Rename(staged, path); err != nil {
		return "", err
	}
	if err := syncBackupDirectory(directory); err != nil {
		return "", err
	}
	entries, err := os.ReadDir(directory)
	if err != nil {
		return "", err
	}
	var names []string
	for _, entry := range entries {
		if entry.Name() != name && entry.Type().IsRegular() && managedBackupName.MatchString(entry.Name()) {
			names = append(names, entry.Name())
		}
	}
	sort.Strings(names)
	for len(names) >= retention {
		if err := removeOld(filepath.Join(directory, names[0])); err != nil {
			return "", err
		}
		names = names[1:]
	}
	if err := syncBackupDirectory(directory); err != nil {
		return "", err
	}
	return path, nil
}

func syncBackupDirectory(path string) error {
	// Windows cannot fsync a directory with os.Open; file.Sync above is required
	// on both platforms. Linux also persists rename/unlink directory entries.
	if runtime.GOOS == "windows" {
		return nil
	}
	directory, err := os.Open(path)
	if err != nil {
		return err
	}
	defer directory.Close()
	return directory.Sync()
}

// Keep the candidate private until the supported reader and a disposable restore
// have both accepted the exact staged bytes.
func stageDesktopDataBackup(db *gorm.DB, installed *modules.Registry, directory string) (path string, err error) {
	file, err := os.CreateTemp(directory, ".maker-track-backup-*.tmp")
	if err != nil {
		return "", err
	}
	defer func() {
		if err != nil {
			os.Remove(file.Name())
		}
	}()
	err = writeDesktopDataArchive(db, file)
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return "", err
	}
	if closeErr != nil {
		return "", closeErr
	}
	ctx := db.Statement.Context
	if err = verifyRecoveryBackup(ctx, file.Name(), installed); err != nil {
		return "", err
	}
	if err = ctx.Err(); err != nil {
		return "", err
	}
	return file.Name(), nil
}

func verifyRecoveryBackup(ctx context.Context, path string, installed *modules.Registry) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if info.Size() > desktopDataMaxExportSize {
		return errBackupSize
	}
	manifest, snapshot, err := readDesktopDataArchive(f, info.Size())
	if err != nil {
		return err
	}
	if err = validateDesktopDataManifest(manifest); err != nil {
		return err
	}
	file, err := writeImportedSnapshot(snapshot)
	if err != nil {
		return err
	}
	defer os.Remove(file)
	db, err := gorm.Open(sqlite.Open(file), &gorm.Config{Logger: logger.Discard})
	if err != nil {
		return err
	}
	sql, err := db.DB()
	if err != nil {
		return err
	}
	defer sql.Close()
	db = db.WithContext(ctx)
	modulesData, err := validateRestoreSource(db, installed, manifest)
	if err != nil {
		return err
	}
	return importDesktopDataSnapshot(db, db, installed, modulesData, func() error { return nil }, manifest.SchemaVersion)
}
