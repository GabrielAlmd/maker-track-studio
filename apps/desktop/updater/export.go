package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
)

// ExportInstaller copies a verified NSIS package into an explicitly chosen
// directory. The private staged copy remains authoritative for backup and
// any future automated install. The exported copy is never executed by us.
func (m *Manager) ExportInstaller(dir, expectedPath string) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed || m.cancel != nil || m.state.Phase != "verified" || m.state.Distribution != "nsis" || m.current == nil || m.state.Path != expectedPath || expectedPath == "" {
		return "", errors.New("unavailable")
	}
	c := m.current
	if err := m.store.verified(c.Package.Name, c.Package.Size, m.sum); err != nil {
		m.failed(err)
		m.state.Path = ""
		return "", err
	}
	return m.store.exportInstaller(dir, c.Package.Name, c.Package.Size, m.sum)
}

func (s *storage) exportInstaller(dir, name string, size int64, sum string) (string, error) {
	if !filepath.IsAbs(dir) || filepath.Clean(dir) != dir || filepath.Base(name) != name || filepath.Ext(name) != ".exe" {
		return "", errors.New("storage")
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return "", errors.New("storage")
	}
	defer root.Close()
	if _, err := root.Lstat(name); !errors.Is(err, os.ErrNotExist) {
		return "", errors.New("destination")
	}
	if err := freeSpace(dir, size); err != nil {
		return "", errors.New("space")
	}
	input, err := s.root.Open(name)
	if err != nil {
		return "", errors.New("storage")
	}
	defer input.Close()
	if err := publishInstaller(root, name, input, size, sum); err != nil {
		return "", err
	}
	return filepath.Join(dir, name), nil
}

func copyInstaller(out *os.File, input io.Reader, size int64, sum string) error {
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(out, h), io.LimitReader(input, size+1))
	if err != nil {
		return errors.New("storage")
	}
	if n != size || hex.EncodeToString(h.Sum(nil)) != sum {
		return errors.New("integrity")
	}
	if out.Sync() != nil {
		return errors.New("storage")
	}
	return nil
}
