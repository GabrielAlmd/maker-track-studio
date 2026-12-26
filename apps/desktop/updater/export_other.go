//go:build !windows

package updater

import (
	"crypto/rand"
	"errors"
	"io"
	"os"
)

// NSIS is not a supported native distribution on other platforms. This
// implementation exercises the shared copy contract with inert test fixtures.
func publishInstaller(root *os.Root, name string, input io.Reader, size int64, sum string) error {
	tmp := ".maker-track-export-" + rand.Text() + ".tmp"
	out, err := root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return errors.New("storage")
	}
	defer root.Remove(tmp)
	defer out.Close()
	if err := copyInstaller(out, input, size, sum); err != nil {
		return err
	}
	if out.Close() != nil {
		return errors.New("storage")
	}
	if err := root.Link(tmp, name); err != nil {
		if errors.Is(err, os.ErrExist) {
			return errors.New("destination")
		}
		return errors.New("storage")
	}
	return nil
}
