package handlers

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func TestBackupExpandedEntryBoundary(t *testing.T) {
	// Use a disposable sparse file to avoid allocating the input in memory.
	padding, err := os.CreateTemp(t.TempDir(), "padding")
	if err != nil {
		t.Fatal(err)
	}
	defer padding.Close()
	if err := padding.Truncate(desktopDataMaxImportSize + 1); err != nil {
		t.Fatal(err)
	}
	for _, size := range []int64{desktopDataMaxImportSize - 1, desktopDataMaxImportSize, desktopDataMaxImportSize + 1} {
		var archive bytes.Buffer
		writer := zip.NewWriter(&archive)
		if err := writeZipEntry(writer, "manifest.json", []byte(`{"driver":"sqlite","format_version":1,"schema_version":27}`)); err != nil {
			t.Fatal(err)
		}
		entry, err := writer.Create("app.db")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := io.CopyN(entry, io.NewSectionReader(padding, 0, size), size); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		_, data, err := readDesktopDataArchive(bytes.NewReader(archive.Bytes()), int64(archive.Len()))
		if size > desktopDataMaxImportSize {
			if !errors.Is(err, errBackupSize) {
				t.Fatalf("size %d: %v", size, err)
			}
		} else if err != nil || int64(len(data)) != size {
			t.Fatalf("size %d: got %d bytes, %v", size, len(data), err)
		}
	}
}

func TestBackupPublicationFailureLeavesPreviousArchive(t *testing.T) {
	dir := t.TempDir()
	old := "maker-track-backup-20260101T000000.000000000Z-1.zip"
	if err := os.WriteFile(filepath.Join(dir, old), []byte("previous"), 0600); err != nil {
		t.Fatal(err)
	}
	staged := filepath.Join(dir, ".candidate.tmp")
	if err := os.WriteFile(staged, []byte("candidate"), 0600); err != nil {
		t.Fatal(err)
	}
	// A directory at the destination makes rename fail, including as root.
	if err := os.Mkdir(filepath.Join(dir, "collision"), 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := publishDesktopDataBackup(staged, dir, "collision", 1, os.Remove); err == nil {
		t.Fatal("failed rename reported success")
	}
	if _, err := os.Stat(staged); !os.IsNotExist(err) {
		t.Fatalf("staging file: %v", err)
	}
	if got, err := os.ReadFile(filepath.Join(dir, old)); err != nil || string(got) != "previous" {
		t.Fatal("failed rename pruned previous archive")
	}
}

func TestBackupMultipartHeadroom(t *testing.T) {
	path := filepath.Join(t.TempDir(), "candidate")
	if err := os.WriteFile(path, nil, 0600); err != nil {
		t.Fatal(err)
	}
	for _, size := range []int64{desktopDataMaxExportSize - 1, desktopDataMaxExportSize, desktopDataMaxExportSize + 1} {
		if err := os.Truncate(path, size); err != nil {
			t.Fatal(err)
		}
		err := verifyRecoveryBackup(context.Background(), path, nil)
		if err == nil || errors.Is(err, errBackupSize) != (size > desktopDataMaxExportSize) {
			t.Fatalf("ZIP size %d: %v", size, err)
		}
	}
}

func TestRetentionCleanupErrorKeepsPublishedBackup(t *testing.T) {
	dir := t.TempDir()
	old := filepath.Join(dir, "maker-track-backup-20260101T000000.000000000Z-1.zip")
	staged := filepath.Join(dir, ".candidate.tmp")
	newName := "maker-track-backup-20260102T000000.000000000Z-2.zip"
	for path, content := range map[string]string{old: "previous", staged: "verified candidate"} {
		if err := os.WriteFile(path, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	removeOld := func(path string) error {
		if path != old {
			t.Fatalf("tried to remove %q", path)
		}
		return os.ErrPermission
	}
	if _, err := publishDesktopDataBackup(staged, dir, newName, 1, removeOld); !errors.Is(err, os.ErrPermission) {
		t.Fatalf("retention failure: %v", err)
	}
	for path, content := range map[string]string{old: "previous", filepath.Join(dir, newName): "verified candidate"} {
		got, err := os.ReadFile(path)
		if err != nil || string(got) != content {
			t.Fatalf("retention lost %q", path)
		}
	}
	if _, err := os.Stat(staged); !os.IsNotExist(err) {
		t.Fatalf("staging file: %v", err)
	}
}
