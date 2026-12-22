package updater

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

type blockedExportReader struct {
	started chan struct{}
	proceed chan struct{}
	payload *strings.Reader
}

func (r *blockedExportReader) Read(p []byte) (int, error) {
	select {
	case <-r.started:
	default:
		close(r.started)
	}
	<-r.proceed
	return r.payload.Read(p)
}

// Exercise a destination collision introduced during the transfer, and verify
// that the temporary file cannot be opened for writes/deletion while checked.
func TestWindowsExportPublicationGuards(t *testing.T) {
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	payload := "inert fixture"
	sum := fmt.Sprintf("%x", sha256.Sum256([]byte(payload)))
	reader := &blockedExportReader{make(chan struct{}), make(chan struct{}), strings.NewReader(payload)}
	done := make(chan error, 1)
	go func() { done <- publishInstaller(root, "setup.exe", reader, int64(len(payload)), sum) }()
	released := false
	defer func() {
		if !released {
			close(reader.proceed)
			<-done
		}
	}()
	select {
	case <-reader.started:
	case err := <-done:
		released = true
		t.Fatalf("publish exited early: %v", err)
	case <-time.After(5 * time.Second):
		t.Fatal("publish did not start")
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || !strings.HasSuffix(entries[0].Name(), ".tmp") {
		t.Fatalf("expected private temporary file: %v, %v", entries, err)
	}
	path := filepath.Join(dir, entries[0].Name())
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, access := range []uint32{windows.GENERIC_WRITE, windows.DELETE} {
		h, err := windows.CreateFile(p, access, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil, windows.OPEN_EXISTING, 0, 0)
		if err == nil {
			windows.CloseHandle(h)
			t.Fatal("temporary installer accepted conflicting access")
		}
	}
	sd, err := windows.GetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		t.Fatal(err)
	}
	acl, _, err := sd.DACL()
	if err != nil || acl == nil || acl.AceCount != 1 {
		t.Fatal("expected private file ACL")
	}
	dest := filepath.Join(dir, "setup.exe")
	if err := os.WriteFile(dest, []byte("existing"), 0600); err != nil {
		t.Fatal(err)
	}
	close(reader.proceed)
	released = true
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("published despite destination collision")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("publication did not finish")
	}
	content, err := os.ReadFile(dest)
	if err != nil || string(content) != "existing" {
		t.Fatalf("destination changed: %q, %v", content, err)
	}
	entries, err = os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatalf("temporary file not removed: %v, %v", entries, err)
	}
}
