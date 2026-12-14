package updater

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
)

type storage struct {
	root *os.Root
	lock *os.File
}

func openStorage(dir string) (*storage, error) {
	if !filepath.IsAbs(dir) || filepath.Clean(dir) != dir {
		return nil, errors.New("storage")
	}
	// Inspect components directly: Windows may spell a real directory with
	// different case or an 8.3 alias when resolving it.
	for path := filepath.Clean(dir); ; path = filepath.Dir(path) {
		info, err := os.Lstat(path)
		if err == nil && !info.IsDir() {
			return nil, errors.New("unsafe update directory")
		}
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		if filepath.Dir(path) == path {
			break
		}
	}
	if err := os.MkdirAll(filepath.Dir(dir), 0700); err != nil {
		return nil, err
	}
	if err := secureDirectory(dir); err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	// Keep the lock inode across restarts. Two workspaces may share one user profile.
	if info, err := root.Lstat("session.lock"); err == nil && !info.Mode().IsRegular() {
		root.Close()
		return nil, errors.New("storage")
	}
	lock, err := root.OpenFile("session.lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		root.Close()
		return nil, err
	}
	if err = lockSession(lock); err != nil {
		lock.Close()
		root.Close()
		return nil, err
	}
	s := &storage{root, lock}
	s.clean("", false)
	return s, nil
}
func (s *storage) close() { s.lock.Close(); s.root.Close() }
func (s *storage) atomic(name string, write func(*os.File) error) error {
	tmp := ".partial-" + rand.Text()
	f, err := s.root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
	if err != nil {
		return errors.New("storage")
	}
	defer s.root.Remove(tmp)
	defer f.Close()
	if err := write(f); err != nil {
		return err
	}
	if f.Sync() != nil || f.Close() != nil {
		return errors.New("storage")
	}
	if err := s.root.Rename(tmp, name); err != nil {
		return errors.New("storage")
	}
	return syncDir(s.root.Name())
}

type progressWriter struct {
	count  int64
	report func(int64)
}

func (p *progressWriter) Write(b []byte) (int, error) {
	p.count += int64(len(b))
	p.report(p.count)
	return len(b), nil
}
func (g *github) download(ctx context.Context, s *storage, c Candidate, progress func(int64)) (string, error) {
	sum, err := g.expected(ctx, c)
	if err != nil {
		return "", err
	}
	name := c.Package.Name
	if s.verified(name, c.Package.Size, sum) == nil {
		return sum, nil
	}
	if err := freeSpace(s.root.Name(), c.Package.Size); err != nil {
		return "", errors.New("space")
	}
	resp, err := g.get(ctx, c.Package.URL, "")
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.ContentLength >= 0 && resp.ContentLength != c.Package.Size {
		return "", errors.New("integrity")
	}
	err = s.atomic(name, func(f *os.File) error {
		h := sha256.New()
		n, err := io.Copy(io.MultiWriter(f, h, &progressWriter{report: progress}), io.LimitReader(resp.Body, c.Package.Size+1))
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil {
			return errors.New("download")
		}
		if n != c.Package.Size || hex.EncodeToString(h.Sum(nil)) != sum {
			return errors.New("integrity")
		}
		if err := validateArchive(f, name); err != nil {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return markInternet(f.Name())
	})
	return sum, err
}
func (s *storage) verified(name string, size int64, sum string) error {
	info, err := s.root.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() != size {
		return errors.New("integrity")
	}
	f, err := s.root.Open(name)
	if err != nil {
		return errors.New("storage")
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, size+1))
	if err != nil || n != size || hex.EncodeToString(h.Sum(nil)) != sum {
		return errors.New("integrity")
	}
	if err = validateArchive(f, name); err != nil {
		return err
	}
	return markInternet(f.Name())
}
func (s *storage) clean(keep string, packages bool) {
	entries, err := s.root.FS().Open(".")
	if err != nil {
		return
	}
	defer entries.Close()
	dir, ok := entries.(interface {
		ReadDir(int) ([]os.DirEntry, error)
	})
	if !ok {
		return
	}
	for {
		batch, err := dir.ReadDir(64)
		for _, e := range batch {
			n := e.Name()
			if e.Type().IsRegular() && n != keep && (strings.HasPrefix(n, ".partial-") || (packages && strings.HasPrefix(n, "maker-track-studio-"))) {
				_ = s.root.Remove(n)
			}
		}
		if err != nil {
			return
		}
	}
}
