package updater

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
)

type Preferences struct {
	Channel   string `json:"channel"`
	Mode      string `json:"mode"`
	Frequency string `json:"frequency"`
}

func (p Preferences) valid() bool {
	return slices.Contains(levels, p.Channel) && slices.Contains([]string{"manual", "notify", "download", "exit"}, p.Mode) && slices.Contains([]string{"startup", "daily", "weekly"}, p.Frequency)
}

type Status struct {
	Installed    string      `json:"installed"`
	Distribution string      `json:"distribution"`
	Phase        string      `json:"phase"`
	Problem      string      `json:"problem"`
	Preferences  Preferences `json:"preferences"`
	LastCheck    int64       `json:"lastCheck"`
	RetryAt      int64       `json:"retryAt"`
	Latest       string      `json:"latest"`
	Notes        string      `json:"notes"`
	Size         int64       `json:"size"`
	Received     int64       `json:"received"`
	Path         string      `json:"path"`
	Backup       string      `json:"backup"`
}
type record struct {
	Workspace                       string
	CleanShutdown                   bool
	Preferences                     Preferences
	LastCheck, LastAttempt, RetryAt int64
	Cached                          *Release
	Target, Backup                  string
}
type Manager struct {
	workspace string
	mu        sync.Mutex
	store     *storage
	github    *github
	ctx       context.Context
	stop      context.CancelFunc
	cancel    context.CancelFunc
	workers   sync.WaitGroup
	stale     bool
	saved     record
	state     Status
	current   *Candidate
	sum       string
	closed    bool
}

func Open(parent context.Context, dir, installed, workspace, dist string) (*Manager, error) {
	s, err := openStorage(dir)
	if err != nil {
		return nil, errors.New("storage")
	}
	ctx, stop := context.WithCancel(parent)
	m := &Manager{workspace: workspace, store: s, github: newGithub(), ctx: ctx, stop: stop, saved: record{Preferences: Preferences{"stable", "notify", "daily"}}, state: Status{Installed: installed, Distribution: dist, Phase: "idle"}}
	fail := func() (*Manager, error) { s.close(); stop(); return nil, errors.New("storage") }
	info, err := s.root.Lstat("settings.json")
	if err == nil {
		if !info.Mode().IsRegular() || info.Size() > 1<<20 {
			return fail()
		}
		b, err := s.root.ReadFile("settings.json")
		if err != nil || json.Unmarshal(b, &m.saved) != nil || !m.saved.Preferences.valid() {
			return fail()
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return fail()
	}
	if r := m.saved.Cached; r != nil {
		if c, _, _ := selectRelease([]Release{*r}, installed, m.saved.Preferences.Channel, dist); c != nil {
			m.display(c)
			m.state.Phase = "cached"
		}
	}
	if m.saved.Target != "" {
		m.state.Phase = "recovery"
		if workspace != "" && workspace == m.saved.Workspace && m.saved.CleanShutdown && strings.TrimPrefix(m.saved.Target, "v") == strings.TrimPrefix(installed, "v") {
			m.state.Phase = "success"
		}
	}
	if m.saved.Target == "" && (parseVersion(installed) == nil || dist == "unknown") {
		m.state.Phase = "unsupported"
	}
	return m, nil
}
func (m *Manager) persist(r record) error {
	if err := m.store.atomic("settings.json", func(f *os.File) error { return json.NewEncoder(f).Encode(r) }); err != nil {
		return errors.New("storage")
	}
	m.saved = r
	return nil
}
func (m *Manager) Status() Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := m.state
	s.Preferences = m.saved.Preferences
	s.LastCheck = m.saved.LastCheck
	s.RetryAt = m.saved.RetryAt
	s.Backup = m.saved.Backup
	return s
}
func (m *Manager) display(c *Candidate) {
	m.current = c
	m.sum = ""
	m.state.Path = ""
	m.state.Received = 0
	m.state.Latest = ""
	m.state.Size = 0
	m.state.Notes = ""
	if c != nil {
		m.state.Latest = c.Tag
		m.state.Size = c.Package.Size
		m.state.Notes = c.Notes
	}
}
func (m *Manager) Set(p Preferences, consent bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed || !p.valid() {
		return errors.New("preferences")
	}
	old := m.saved.Preferences
	if !consent && (p.Channel != "stable" && old.Channel != p.Channel || p.Mode == "exit" && old.Mode != "exit") {
		return errors.New("consent")
	}
	if old == p {
		return nil
	}
	r := m.saved
	r.Preferences = p
	r.Cached = nil
	r.LastAttempt = 0
	if err := m.persist(r); err != nil {
		return err
	}
	if m.cancel != nil {
		m.stale = true
		m.cancel()
	}
	m.display(nil)
	if m.saved.Target == "" {
		m.state.Phase = "idle"
		m.state.Problem = ""
	}
	return nil
}
func (m *Manager) Cancel() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.cancel != nil {
		m.cancel()
	}
}
func (m *Manager) due(startup bool) bool {
	if m.saved.Preferences.Mode == "manual" {
		return false
	}
	var interval time.Duration
	switch m.saved.Preferences.Frequency {
	case "startup":
		if !startup {
			return false
		}
		interval = time.Hour
	case "daily":
		interval = 24 * time.Hour
	case "weekly":
		interval = 7 * 24 * time.Hour
	}
	return m.github.now().Unix()-m.saved.LastAttempt >= int64(interval/time.Second)
}
func (m *Manager) Schedule() {
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return
	}
	m.workers.Add(1)
	m.mu.Unlock()
	go func() {
		defer m.workers.Done()
		m.check(true, true)
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-m.ctx.Done():
				return
			case <-ticker.C:
				m.check(true, false)
			}
		}
	}()
}
func (m *Manager) Check() { m.check(false, false) }
func (m *Manager) check(auto, startup bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed || m.cancel != nil || m.saved.Target != "" || auto && !m.due(startup) {
		return
	}
	if m.state.Distribution == "unknown" || parseVersion(m.state.Installed) == nil {
		m.state.Phase = "unsupported"
		return
	}
	if m.github.now().Unix() < m.saved.RetryAt {
		m.state.Phase = "failed"
		m.state.Problem = "rate"
		return
	}
	r := m.saved
	r.LastAttempt = m.github.now().Unix()
	if err := m.persist(r); err != nil {
		m.failed(err)
		return
	}
	m.start("checking", func(ctx context.Context) error {
		list, err := m.github.list(ctx)
		if err != nil {
			return err
		}
		m.mu.Lock()
		if ctx.Err() != nil {
			m.mu.Unlock()
			return ctx.Err()
		}
		c, incomplete, err := selectRelease(list, m.state.Installed, m.saved.Preferences.Channel, m.state.Distribution)
		if err != nil {
			m.mu.Unlock()
			return err
		}
		r := m.saved
		r.Cached = nil
		r.LastCheck = m.github.now().Unix()
		r.RetryAt = 0
		if c != nil {
			for i := range list {
				if list[i].Tag == c.Tag {
					cached := list[i]
					cached.Assets = []Asset{}
					for _, asset := range list[i].Assets {
						if slices.Contains(packageNames(c.Tag), asset.Name) {
							cached.Assets = append(cached.Assets, asset)
						}
					}
					r.Cached = &cached
					break
				}
			}
		}
		err = m.persist(r)
		if err != nil {
			m.mu.Unlock()
			return err
		}
		m.display(c)
		m.state.Phase = "current"
		if incomplete {
			m.state.Phase = "incompatible"
		}
		download := false
		if c != nil {
			m.state.Phase = "available"
			download = auto && (r.Preferences.Mode == "download" || r.Preferences.Mode == "exit")
			if download {
				m.state.Phase = "downloading"
			}
		}
		m.mu.Unlock()
		if download {
			return m.fetch(ctx, *c)
		}
		return nil
	})
}
func (m *Manager) start(phase string, work func(context.Context) error) {
	ctx, cancel := context.WithCancel(m.ctx)
	m.cancel = cancel
	m.stale = false
	m.state.Phase = phase
	m.state.Problem = ""
	m.workers.Add(1)
	go func() {
		defer m.workers.Done()
		err := work(ctx)
		m.mu.Lock()
		defer m.mu.Unlock()
		if !m.stale {
			if ctx.Err() != nil {
				m.state.Phase = "cancelled"
				m.state.Path = ""
			} else if err != nil {
				m.failed(err)
			}
		}
		cancel()
		m.cancel = nil
	}()
}
func (m *Manager) failed(err error) {
	var rate *limitError
	if errors.As(err, &rate) {
		r := m.saved
		r.RetryAt = rate.until.Unix()
		if e := m.persist(r); e != nil {
			m.saved.RetryAt = r.RetryAt
			err = e
		}
	}
	m.state.Phase = "failed"
	m.state.Problem = err.Error()
}
func (m *Manager) Download() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed || m.cancel != nil || m.current == nil || m.state.Phase != "available" {
		return
	}
	c := *m.current
	m.start("downloading", func(ctx context.Context) error { return m.fetch(ctx, c) })
}
func (m *Manager) fetch(ctx context.Context, c Candidate) error {
	sum, err := m.github.download(ctx, m.store, c, func(n int64) { m.mu.Lock(); m.state.Received = n; m.mu.Unlock() })
	if err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	m.sum = sum
	m.state.Path = filepath.Join(m.store.root.Name(), c.Package.Name)
	m.state.Received = c.Package.Size
	m.state.Phase = "verified"
	m.store.clean(c.Package.Name, true)
	return nil
}

// Prepare runs only from the explicit manual handoff, after the draft-close
// check. The callback freezes the owned workspace through normal shutdown.
func (m *Manager) Prepare(backup func(string, func(string) error) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed || m.cancel != nil || m.state.Phase != "verified" || m.current == nil {
		return errors.New("unavailable")
	}
	c := m.current
	if err := m.store.verified(c.Package.Name, c.Package.Size, m.sum); err != nil {
		m.failed(err)
		return err
	}
	err := backup(m.store.root.Name(), func(path string) error {
		r := m.saved
		r.Workspace = m.workspace
		r.CleanShutdown = false
		r.Target = c.Tag
		r.Backup = path
		return m.persist(r)
	})
	if err != nil {
		m.state.Problem = "backup"
		return errors.New("backup")
	}
	m.state.Phase = "prepared"
	return nil
}
func (m *Manager) Acknowledge() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed || m.state.Phase != "success" && m.state.Phase != "recovery" {
		return errors.New("unavailable")
	}
	r := m.saved
	r.Target = ""
	r.Cached = nil
	if err := m.persist(r); err != nil {
		return err
	}
	m.display(nil)
	m.state.Phase = "idle"
	return nil
}
func (m *Manager) Close() {
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return
	}
	m.closed = true
	m.stop()
	m.mu.Unlock()
	m.workers.Wait()
	m.store.close()
}

func (m *Manager) FinishShutdown(clean bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.state.Phase == "prepared" && clean {
		r := m.saved
		r.CleanShutdown = true
		_ = m.persist(r)
	}
}
