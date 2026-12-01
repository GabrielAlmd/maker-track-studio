package desktopruntime

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestManualUpgradeDrainsAndRecovers(t *testing.T) {
	r, _ := testWorkspace(t)
	dir := t.TempDir()
	if err := r.acquire(t.Context()); err != nil {
		t.Fatal(err)
	}
	result := make(chan error, 1)
	go func() {
		result <- r.PrepareManualUpgrade(t.Context(), dir, func(path, workspace string) error {
			if _, e := os.Stat(path); e != nil {
				return e
			}
			return errors.New("journal unavailable")
		})
	}()
	deadline := time.Now().Add(time.Second)
	for !r.preparingUpdate.Load() && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if err := r.acquire(t.Context()); err == nil {
		t.Fatal("admitted new request")
	}
	select {
	case <-result:
		t.Fatal("backup did not wait")
	default:
	}
	<-r.gate
	if err := <-result; err == nil || err.Error() != "journal unavailable" {
		t.Fatalf("unexpected backup result %v", err)
	}
	if err := r.acquire(t.Context()); err != nil {
		t.Fatal("workspace remained frozen")
	}
	<-r.gate
	if err := r.PrepareManualUpgrade(t.Context(), dir, func(string, string) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if err := r.acquire(t.Context()); err == nil {
		t.Fatal("wrote after backup")
	}
	if err := r.Shutdown(context.Background()); err != nil {
		t.Fatal(err)
	}
	matches, _ := filepath.Glob(filepath.Join(dir, "recovery-*", "*.zip"))
	if len(matches) != 2 {
		t.Fatal("prior backup lost", matches)
	}
}
