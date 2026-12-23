package updater

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestExportInstaller(t *testing.T) {
	for _, tag := range []string{"v1.1.0", "v1.1.0-rc.1"} {
		t.Run(tag, func(t *testing.T) {
			m := manager(t, filepath.Join(t.TempDir(), "updates"), "1.0.1")
			if strings.Contains(tag, "-rc.") {
				if err := m.Set(Preferences{"rc", "notify", "daily"}, true); err != nil {
					t.Fatal(err)
				}
			}
			payload := []byte("inert installer fixture")
			provider(t, m, tag, payload, false)
			dest := t.TempDir()
			if _, err := m.ExportInstaller(dest, ""); err == nil {
				t.Fatal("export before verification")
			}
			m.Check()
			wait(t, m, "available")
			m.Download()
			s := wait(t, m, "verified")
			if _, err := m.ExportInstaller(dest, s.Path+".stale"); err == nil {
				t.Fatal("accepted stale selection")
			}
			path, err := m.ExportInstaller(dest, s.Path)
			if err != nil {
				t.Fatal(err)
			}
			if path != filepath.Join(dest, filepath.Base(s.Path)) {
				t.Fatal(path)
			}
			content, err := os.ReadFile(path)
			if err != nil || !bytes.Equal(content, payload) {
				t.Fatalf("export: %q, %v", content, err)
			}
			if runtime.GOOS == "windows" {
				zone, err := os.ReadFile(path + ":Zone.Identifier")
				if err != nil || !bytes.Contains(zone, []byte("ZoneId=3")) {
					t.Fatalf("MOTW: %q, %v", zone, err)
				}
			}
			if err := os.WriteFile(path, []byte("existing copy"), 0600); err != nil {
				t.Fatal(err)
			}
			if _, err := m.ExportInstaller(dest, s.Path); err == nil {
				t.Fatal("overwrote destination")
			}
			existing, _ := os.ReadFile(path)
			staged, _ := os.ReadFile(s.Path)
			if string(existing) != "existing copy" || !bytes.Equal(staged, payload) {
				t.Fatal("destination overwrote staging or vice versa")
			}
			entries, err := os.ReadDir(dest)
			if err != nil || len(entries) != 1 {
				t.Fatalf("temporary files remain: %v, %v", entries, err)
			}
			if m.saved.Target != "" || m.Status().Phase != "verified" {
				t.Fatal("export armed handoff")
			}
			if err := os.WriteFile(s.Path, []byte("tampered"), 0600); err != nil {
				t.Fatal(err)
			}
			dest2 := t.TempDir()
			if _, err := m.ExportInstaller(dest2, s.Path); err == nil {
				t.Fatal("exported tampered staging")
			}
			if m.Status().Path != "" || m.Status().Phase != "failed" {
				t.Fatal("stale verified path after tamper")
			}
			if entries, err := os.ReadDir(dest2); err != nil || len(entries) != 0 {
				t.Fatal("partial output after failure")
			}
		})
	}
}

func TestPublishInstallerRejectsInvalidDigest(t *testing.T) {
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	if err := publishInstaller(root, "setup.exe", strings.NewReader("inert"), 5, strings.Repeat("0", 64)); err == nil {
		t.Fatal("published incorrect digest")
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 0 {
		t.Fatalf("temporary output not removed: %v, %v", entries, err)
	}
}
