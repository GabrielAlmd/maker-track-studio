package desktopruntime

import (
	"context"
	"fmt"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/appmodules"
	"github.com/GabrielAlmd/maker-track-studio/apps/api/models"
	"os"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/handlers"
)

// BackupConfig enables one daily backup at TimeUTC (HH:MM), in UTC. Scheduling
// is opt-in and never creates a second SQLite-owning process.
type BackupConfig struct {
	Directory string
	TimeUTC   string
	Retention int
	// OnError receives a generic failure indication; never expose backup paths.
	OnError func()
}

func (b BackupConfig) validate() error {
	if b.Directory == "" || b.Retention < 1 || b.Retention > 3650 {
		return fmt.Errorf("backup directory and retention (1..3650) required")
	}
	if _, err := time.Parse("15:04", b.TimeUTC); err != nil || len(b.TimeUTC) != 5 {
		return fmt.Errorf("backup time must be HH:MM UTC")
	}
	return nil
}

func nextBackup(now time.Time, clock string) time.Time {
	parsed, _ := time.Parse("15:04", clock)
	now = now.UTC()
	next := time.Date(now.Year(), now.Month(), now.Day(), parsed.Hour(), parsed.Minute(), 0, 0, time.UTC)
	if !next.After(now) {
		next = next.AddDate(0, 0, 1)
	}
	return next
}

func (r *Runtime) startBackups(config BackupConfig) {
	r.workers.Add(1)
	go func() {
		defer r.workers.Done()
		for {
			timer := time.NewTimer(time.Until(nextBackup(time.Now(), config.TimeUTC)))
			select {
			case <-r.stopped.Done():
				timer.Stop()
				return
			case <-timer.C:
				ctx, cancel := context.WithTimeout(r.stopped, 2*time.Minute)
				err := r.Backup(ctx, config.Directory, config.Retention)
				cancel()
				if err != nil && r.stopped.Err() == nil && config.OnError != nil {
					config.OnError()
				}
			}
		}
	}()
}

// Backup takes the same workspace gate as HTTP operations and restore.
func (r *Runtime) Backup(ctx context.Context, directory string, retention int) error {
	if err := r.acquire(ctx); err != nil {
		return err
	}
	defer func() { <-r.gate }()
	_, err := handlers.SaveDesktopDataBackup(r.db.WithContext(ctx), directory, retention)
	return err
}

// PrepareManualUpgrade is native-only. Reject new workspace operations before
// waiting for active work. On failure the same running application can resume.
func (r *Runtime) PrepareManualUpgrade(ctx context.Context, directory string, record func(string, string) error) (err error) {
	if !r.preparingUpdate.CompareAndSwap(false, true) {
		return fmt.Errorf("upgrade already pending")
	}
	defer func() {
		if err != nil {
			r.preparingUpdate.Store(false)
		}
	}()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-r.stopped.Done():
		return fmt.Errorf("workspace stopped")
	case r.gate <- struct{}{}:
	}
	defer func() { <-r.gate }()
	if r.stopped.Err() != nil {
		return fmt.Errorf("workspace stopped")
	}
	// A unique directory preserves every pre-upgrade recovery point across retries.
	dir, err := os.MkdirTemp(directory, "recovery-")
	if err != nil {
		return err
	}
	path, err := handlers.SaveDesktopDataBackup(r.db.WithContext(ctx), dir, 1)
	if err != nil {
		return err
	}
	if err = handlers.VerifyUpgradeBackup(ctx, path, appmodules.Default()); err != nil {
		return err
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	workspace, err := r.UpgradeIdentity(ctx)
	if err != nil {
		return err
	}
	return record(path, workspace)
}

// UpgradeIdentity reads the migrated workspace's existing installation identity.
// A restored or different workspace must not acknowledge another upgrade.
func (r *Runtime) UpgradeIdentity(ctx context.Context) (string, error) {
	var config models.AppConfig
	if err := r.db.WithContext(ctx).Take(&config, "key = ?", models.DraftScopeKey).Error; err != nil {
		return "", err
	}
	if config.Value == "" {
		return "", fmt.Errorf("missing workspace identity")
	}
	return config.Value, nil
}
