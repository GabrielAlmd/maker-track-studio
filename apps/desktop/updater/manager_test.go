package updater

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func response(code int, b []byte) *http.Response {
	return &http.Response{StatusCode: code, Header: make(http.Header), ContentLength: int64(len(b)), Body: io.NopCloser(bytes.NewReader(b))}
}
func manager(t *testing.T, dir, version string) *Manager {
	t.Helper()
	m, err := Open(t.Context(), dir, version, "synthetic-store", "nsis")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(m.Close)
	m.github.now = func() time.Time { return time.Unix(1800000000, 0) }
	return m
}
func wait(t *testing.T, m *Manager, phase string) Status {
	t.Helper()
	deadline := time.Now().Add(4 * time.Second)
	for time.Now().Before(deadline) {
		m.mu.Lock()
		done := m.cancel == nil
		m.mu.Unlock()
		s := m.Status()
		if done && s.Phase == phase {
			return s
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("wanted %s, got %+v", phase, m.Status())
	return Status{}
}
func provider(t *testing.T, m *Manager, tag string, payload []byte, wrong bool) *atomic.Int32 {
	t.Helper()
	r := release(tag)
	a := &r.Assets[2]
	hash := fmt.Sprintf("%x", sha256.Sum256(payload))
	a.Size = int64(len(payload))
	a.Digest = "sha256:" + hash
	manifest := []byte(hash + "  ./desktop-windows/" + a.Name + "\n")
	r.Assets[3].Size = int64(len(manifest))
	r.Assets[3].Digest = fmt.Sprintf("sha256:%x", sha256.Sum256(manifest))
	// A purported signature is never authority to start a process.
	r.Assets = append(r.Assets, Asset{Name: "SHA256SUMS.sig", State: "uploaded", Size: 4, URL: assetURL(tag, "SHA256SUMS.sig")})
	list, _ := json.Marshal([]Release{r})
	var calls atomic.Int32
	m.github.client.Transport = transport(func(req *http.Request) (*http.Response, error) {
		calls.Add(1)
		switch req.URL.String() {
		case apiURL + "?per_page=30&page=1":
			return response(200, list), nil
		case r.Assets[3].URL:
			return response(200, manifest), nil
		case a.URL:
			if wrong {
				return response(200, bytes.Repeat([]byte{'?'}, len(payload))), nil
			}
			return response(200, payload), nil
		}
		return nil, errors.New("unexpected source")
	})
	return &calls
}
func TestAutomationConsentAndManualHandoff(t *testing.T) {
	for _, mode := range []string{"manual", "notify", "download", "exit"} {
		t.Run(mode, func(t *testing.T) {
			dir := filepath.Join(t.TempDir(), "updates")
			m := manager(t, dir, "1.0.1")
			if s := m.Status(); s.Preferences != (Preferences{"stable", "notify", "daily"}) {
				t.Fatal(s)
			}
			pref := Preferences{"beta", mode, "weekly"}
			if m.Set(pref, false) == nil {
				t.Fatal("accepted preview without consent")
			}
			if err := m.Set(pref, true); err != nil {
				t.Fatal(err)
			}
			requests := provider(t, m, "v1.1.0-beta.1", []byte("inert package fixture"), false)
			m.check(true, true)
			if mode == "manual" {
				if requests.Load() != 0 || m.Status().Phase != "idle" {
					t.Fatal("automatic request in manual mode")
				}
				m.Check()
			}
			if mode == "manual" || mode == "notify" {
				wait(t, m, "available")
				if requests.Load() != 1 {
					t.Fatal("unexpected download")
				}
				m.Download()
			}
			s := wait(t, m, "verified")
			if s.Path == "" || m.saved.Target != "" {
				t.Fatal(s)
			}
			if err := m.Prepare(func(string, func(string, string) error) error { return errors.New("backup failed") }); err == nil || m.saved.Target != "" {
				t.Fatal("failed backup armed handoff")
			}
			if err := m.Prepare(func(_ string, save func(string, string) error) error {
				return save("synthetic-backup.zip", "synthetic-store")
			}); err != nil {
				t.Fatal(err)
			}
			clean := mode != "exit"
			m.FinishShutdown(clean)
			m.Close()
			restarted := manager(t, dir, "1.1.0-beta.1")
			expected := "success"
			if !clean {
				expected = "recovery"
			}
			if s = restarted.Status(); s.Phase != expected || s.Preferences != pref || s.Backup == "" {
				t.Fatal(s)
			}
			if err := restarted.Acknowledge(); err != nil {
				t.Fatal(err)
			}
		})
	}
}
func TestTamperAndCancellation(t *testing.T) {
	m := manager(t, filepath.Join(t.TempDir(), "updates"), "1.0.1")
	provider(t, m, "v1.1.0", []byte("inert fixture"), true)
	m.Check()
	wait(t, m, "available")
	m.Download()
	if s := wait(t, m, "failed"); s.Problem != "integrity" || s.Path != "" {
		t.Fatal(s)
	}
	provider(t, m, "v1.1.0", []byte("inert fixture"), false)
	m.Check()
	wait(t, m, "available")
	m.Download()
	s := wait(t, m, "verified")
	if err := os.WriteFile(s.Path, []byte("changed bytes"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := m.Prepare(func(string, func(string, string) error) error { t.Fatal("tampered file handed off"); return nil }); err == nil {
		t.Fatal("tamper accepted")
	}
	started := make(chan struct{})
	m.github.client.Transport = transport(func(r *http.Request) (*http.Response, error) {
		close(started)
		<-r.Context().Done()
		return nil, r.Context().Err()
	})
	m.Check()
	<-started
	m.Check()
	m.Cancel()
	wait(t, m, "cancelled")
}
func TestOfflineRateCadenceAndSwitch(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "updates")
	m := manager(t, dir, "1.0.1")
	p := Preferences{"rc", "notify", "startup"}
	if err := m.Set(p, true); err != nil {
		t.Fatal(err)
	}
	provider(t, m, "v1.1.0-rc.1", []byte("preview"), false)
	m.check(true, true)
	wait(t, m, "available")
	if m.due(true) || m.due(false) {
		t.Fatal("startup loop")
	}
	m.Close()
	m = manager(t, dir, "1.0.1")
	if m.Status().Phase != "cached" {
		t.Fatal(m.Status())
	}
	m.github.client.Transport = transport(func(*http.Request) (*http.Response, error) { return nil, errors.New("offline") })
	m.Check()
	if s := wait(t, m, "failed"); s.Problem != "network" || s.LastCheck == 0 || s.Latest == "" {
		t.Fatal(s)
	}
	if err := m.Set(Preferences{"stable", "notify", "daily"}, false); err != nil {
		t.Fatal(err)
	}
	if m.Status().Latest != "" {
		t.Fatal("preview retained")
	}
	var calls atomic.Int32
	m.github.client.Transport = transport(func(*http.Request) (*http.Response, error) {
		calls.Add(1)
		r := response(429, nil)
		r.Header.Set("Retry-After", "120")
		return r, nil
	})
	m.Check()
	s := wait(t, m, "failed")
	if s.RetryAt != m.github.now().Unix()+120 {
		t.Fatal(s)
	}
	m.Check()
	if calls.Load() != 1 {
		t.Fatal("backoff bypassed")
	}
	m.Close()
	m = manager(t, dir, "1.0.1")
	m.Check()
	if m.Status().Problem != "rate" {
		t.Fatal("backoff lost")
	}
}
func TestBoundedConditionalPagesAndRedirects(t *testing.T) {
	g := newGithub()
	calls := 0
	g.client.Transport = transport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Host != "api.github.com" || r.Header.Get("Authorization") != "" {
			t.Fatal("source or credential")
		}
		if r.Header.Get("If-None-Match") == "fixture" {
			return response(304, nil), nil
		}
		resp := response(200, []byte("[]"))
		resp.Header.Set("ETag", "fixture")
		if r.URL.Query().Get("page") == "1" {
			resp.Header.Set("Link", `<https://api.github.com/ignored>; rel="next"`)
		}
		return resp, nil
	})
	for i := 0; i < 2; i++ {
		if _, err := g.list(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	if calls != 4 {
		t.Fatal(calls)
	}
	g.client.Transport = transport(func(*http.Request) (*http.Response, error) {
		r := response(200, []byte("[]"))
		r.Header.Set("Link", `<next>; rel="next"`)
		return r, nil
	})
	if _, err := g.list(t.Context()); err == nil {
		t.Fatal("pagination silently truncated")
	}
	from, _ := http.NewRequest("GET", assetURL("v1.0.1", "SHA256SUMS"), nil)
	for raw, allowed := range map[string]bool{"https://release-assets.githubusercontent.com/file?token=ephemeral": true, "http://release-assets.githubusercontent.com/file": false, "https://example.org/file": false, "https://release-assets.githubusercontent.com:8443/file": false, "https://x@release-assets.githubusercontent.com/file": false} {
		target, _ := url.Parse(raw)
		if (redirect(&http.Request{URL: target}, []*http.Request{from}) == nil) != allowed {
			t.Fatal(raw)
		}
	}
}
func TestArchiveLayout(t *testing.T) {
	const base = "maker-track-studio-windows-amd64-1.1.0"
	for _, extra := range []string{"", "../outside", "link"} {
		t.Run(strings.ReplaceAll(extra, "/", "_"), func(t *testing.T) {
			f, err := os.CreateTemp(t.TempDir(), "archive")
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			w := zip.NewWriter(f)
			for _, name := range []string{"Maker Track Studio.exe", "LICENSE", "README.md", "THIRD_PARTY_FONTS_OFL-1.1.txt"} {
				r, _ := w.Create(base + "/" + name)
				io.WriteString(r, "synthetic")
			}
			if extra != "" {
				h := &zip.FileHeader{Name: extra}
				if extra == "link" {
					h.SetMode(os.ModeSymlink)
				}
				r, _ := w.CreateHeader(h)
				io.WriteString(r, "fixture")
			}
			w.Close()
			if (validateArchive(f, base+".zip") == nil) != (extra == "") {
				t.Fatal(extra)
			}
		})
	}
}

func TestExclusiveStagingAndInterruptedDownload(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "updates")
	m := manager(t, dir, "1.0.1")
	if next, err := Open(t.Context(), dir, "1.0.1", "other", "nsis"); err == nil {
		next.Close()
		t.Fatal("second owner")
	}
	if err := os.WriteFile(filepath.Join(dir, ".partial-interrupted"), []byte("partial"), 0600); err != nil {
		t.Fatal(err)
	}
	m.Close()
	m = manager(t, dir, "1.0.1")
	if _, err := os.Stat(filepath.Join(dir, ".partial-interrupted")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	if err := m.Set(Preferences{"stable", "exit", "daily"}, false); err == nil {
		t.Fatal("unattended mode without consent")
	}
}

func TestZIPDirectoryBounds(t *testing.T) {
	for _, tc := range []struct {
		count, comment int
		valid          bool
	}{
		{4, 0, true}, {6, 0, false}, {4, 20000, false},
	} {
		var payload bytes.Buffer
		archive := zip.NewWriter(&payload)
		for i := 0; i < tc.count; i++ {
			_, err := archive.CreateHeader(&zip.FileHeader{Name: fmt.Sprintf("file%d", i), Comment: strings.Repeat("x", tc.comment)})
			if err != nil {
				t.Fatal(err)
			}
		}
		if err := archive.Close(); err != nil {
			t.Fatal(err)
		}
		if got := boundedZipDirectory(bytes.NewReader(payload.Bytes()), int64(payload.Len())); got != tc.valid {
			t.Fatalf("count=%d comment=%d accepted=%v", tc.count, tc.comment, got)
		}
	}
}
