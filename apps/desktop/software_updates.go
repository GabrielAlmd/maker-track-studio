package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"time"

	"github.com/GabrielAlmd/maker-track-studio/apps/api/desktopruntime"
	"github.com/GabrielAlmd/maker-track-studio/apps/desktop/updater"
	wails "github.com/wailsapp/wails/v2/pkg/runtime"
)

func detectDistribution(platform, arch, exe string) string {
	if arch != "amd64" {
		return "unknown"
	}
	dir := filepath.Dir(exe)
	if platform == "windows" && filepath.Base(exe) == "Maker Track Studio.exe" {
		if info, err := os.Lstat(filepath.Join(dir, ".maker-track-nsis")); err == nil && info.Mode().IsRegular() && info.Size() == 4 {
			return "nsis"
		}
	} else if platform != "linux" || filepath.Base(exe) != "Maker Track Studio" {
		return "unknown"
	}
	for _, name := range []string{"README.md", "LICENSE", "THIRD_PARTY_FONTS_OFL-1.1.txt"} {
		info, err := os.Lstat(filepath.Join(dir, name))
		if err != nil || !info.Mode().IsRegular() {
			return "unknown"
		}
	}
	if platform == "windows" {
		return "portable"
	}
	return "linux"
}
func (a *App) openUpdates(ctx context.Context, runtimeDB *desktopruntime.Runtime) *updater.Manager {
	path, err := localePreferencePath()
	if err != nil {
		return nil
	}
	exe, err := os.Executable()
	if err != nil {
		return nil
	}
	scope, err := runtimeDB.UpgradeIdentity(ctx)
	if err != nil {
		return nil
	}
	m, err := updater.Open(ctx, filepath.Join(filepath.Dir(path), "updates"), version, scope, detectDistribution(runtime.GOOS, runtime.GOARCH, exe))
	if err != nil {
		return nil
	}
	m.Schedule()
	return m
}
func (a *App) manager() (*updater.Manager, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.stopping || a.updates == nil || a.failureCode != "" {
		return nil, errors.New("unavailable")
	}
	return a.updates, nil
}
func (a *App) GetUpdateStatus() (updater.Status, error) {
	m, e := a.manager()
	if e != nil {
		return updater.Status{}, e
	}
	return m.Status(), nil
}
func (a *App) SetUpdatePreferences(p updater.Preferences, consent bool) error {
	m, e := a.manager()
	if e != nil {
		return e
	}
	return m.Set(p, consent)
}
func (a *App) CheckForUpdates() error {
	m, e := a.manager()
	if e != nil {
		return e
	}
	m.Check()
	return nil
}
func (a *App) DownloadUpdate() error {
	m, e := a.manager()
	if e != nil {
		return e
	}
	m.Download()
	return nil
}
func (a *App) CancelUpdate() error {
	m, e := a.manager()
	if e != nil {
		return e
	}
	m.Cancel()
	return nil
}
func (a *App) AcknowledgeUpdate() error {
	m, e := a.manager()
	if e != nil {
		return e
	}
	return m.Acknowledge()
}

// Called only by the explicit manual upgrade button. No installer is launched.
func (a *App) CloseForManualUpgrade() error {
	m, e := a.manager()
	if e != nil {
		return e
	}
	if m.Status().Phase != "verified" {
		return errors.New("unavailable")
	}
	a.mu.Lock()
	a.manualQuit = true
	a.mu.Unlock()
	wails.Quit(a.ctx)
	return nil
}
func (a *App) beforeClose(ctx context.Context) bool {
	a.mu.Lock()
	prepare := a.manualQuit
	a.manualQuit = false
	m := a.updates
	r := a.apiRuntime
	a.mu.Unlock()
	if a.vetoDirty(ctx) {
		return true
	}
	if !prepare {
		return false
	}
	if m == nil || r == nil {
		return true
	}
	err := m.Prepare(func(dir string, record func(string, string) error) error {
		bound, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		return r.PrepareManualUpgrade(bound, dir, record)
	})
	return err != nil
}

// ExportUpdateInstaller asks the user where to save a manual installation copy.
// The renderer never supplies a filesystem path. Cancellation is not an error.
func (a *App) ExportUpdateInstaller() (string, error) {
	m, err := a.manager()
	if err != nil {
		return "", err
	}
	status := m.Status()
	if status.Distribution != "nsis" || status.Phase != "verified" || status.Path == "" {
		return "", errors.New("unavailable")
	}
	title := "Save a copy of the verified installer"
	if locale, _ := readLocalePreference(); locale.Locale == "pt-PT" {
		title = "Guardar uma cópia do instalador verificado"
	}
	dir, err := wails.OpenDirectoryDialog(a.ctx, wails.OpenDialogOptions{
		Title: title, DefaultDirectory: updateDownloadsDirectory(),
	})
	if err != nil {
		return "", errors.New("storage")
	}
	if dir == "" {
		return "", nil
	}
	return m.ExportInstaller(filepath.Clean(dir), status.Path)
}
