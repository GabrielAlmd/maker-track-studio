//go:build !linux && !windows

package updater

import (
	"errors"
	"os"
)

func freeSpace(string, int64) error { return errors.New("platform") }
func secureDirectory(string) error  { return errors.New("platform") }
func markInternet(string) error     { return errors.New("platform") }

func lockSession(*os.File) error { return errors.New("platform") }
func syncDir(string) error       { return errors.New("platform") }
