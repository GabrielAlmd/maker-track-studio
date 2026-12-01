package updater

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type limitError struct{ until time.Time }

func (*limitError) Error() string { return "rate" }

type page struct {
	etag     string
	next     bool
	releases []Release
}
type github struct {
	client *http.Client
	now    func() time.Time
	pages  []page
}

func redirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	if len(via) == 0 || len(via) > 3 || via[0].URL.Host != "github.com" || u.Scheme != "https" || u.Host != "release-assets.githubusercontent.com" || u.User != nil || u.Fragment != "" {
		return errors.New("source")
	}
	return nil
}
func newGithub() *github {
	return &github{client: &http.Client{CheckRedirect: redirect, Timeout: 5 * time.Minute}, now: time.Now}
}
func (g *github) get(ctx context.Context, target, etag string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, errors.New("source")
	}
	req.Header.Set("User-Agent", "Maker-Track-Studio-Updater")
	if strings.HasPrefix(target, apiURL+"?") {
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	}
	if etag != "" {
		req.Header.Set("If-None-Match", etag)
	}
	resp, err := g.client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errors.New("network")
	}
	if resp.StatusCode == 403 || resp.StatusCode == 429 {
		resp.Body.Close()
		now := g.now()
		until := now.Add(time.Minute)
		retry := resp.Header.Get("Retry-After")
		if n, err := strconv.ParseInt(retry, 10, 32); err == nil && n >= 0 {
			until = now.Add(time.Duration(n) * time.Second)
		} else if at, err := http.ParseTime(retry); err == nil && at.After(now) {
			until = at
		}
		if n, err := strconv.ParseInt(resp.Header.Get("X-RateLimit-Reset"), 10, 64); err == nil && time.Unix(n, 0).After(until) {
			until = time.Unix(n, 0)
		}
		return nil, &limitError{until}
	}
	if resp.StatusCode != 200 && !(etag != "" && resp.StatusCode == 304) {
		resp.Body.Close()
		return nil, errors.New("network")
	}
	return resp, nil
}
func bounded(r io.Reader, limit int64) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil || int64(len(b)) > limit {
		return nil, errors.New("metadata")
	}
	return b, nil
}
func (g *github) list(ctx context.Context) ([]Release, error) {
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	var pages []page
	var all []Release
	for i := 0; i < 5; i++ {
		var p page
		if i < len(g.pages) {
			p = g.pages[i]
		}
		resp, err := g.get(ctx, fmt.Sprintf("%s?per_page=30&page=%d", apiURL, i+1), p.etag)
		if err != nil {
			return nil, err
		}
		if resp.StatusCode == 304 {
			resp.Body.Close()
		} else {
			b, err := bounded(resp.Body, 2<<20)
			resp.Body.Close()
			p = page{etag: resp.Header.Get("ETag"), next: strings.Contains(resp.Header.Get("Link"), `rel="next"`)}
			if err != nil || !bytes.HasPrefix(bytes.TrimSpace(b), []byte("[")) || json.Unmarshal(b, &p.releases) != nil || len(p.releases) > 30 {
				return nil, errors.New("metadata")
			}
		}
		pages = append(pages, p)
		all = append(all, p.releases...)
		if !p.next {
			g.pages = pages
			return all, nil
		}
	}
	return nil, errors.New("metadata")
}
func checkDigest(digest string, b []byte) bool {
	sum := sha256.Sum256(b)
	return digest == "" || digest == "sha256:"+hex.EncodeToString(sum[:])
}
func (g *github) expected(ctx context.Context, c Candidate) (string, error) {
	resp, err := g.get(ctx, c.Manifest.URL, "")
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	b, err := bounded(resp.Body, c.Manifest.Size)
	if err != nil || int64(len(b)) != c.Manifest.Size || !checkDigest(c.Manifest.Digest, b) {
		return "", errors.New("integrity")
	}
	platform := "windows"
	if strings.HasSuffix(c.Package.Name, ".tar.gz") {
		platform = "linux"
	}
	var sum string
	for _, line := range strings.Split(string(b), "\n") {
		fields := strings.Fields(line)
		if len(fields) != 2 {
			continue
		}
		name := strings.TrimPrefix(fields[1], "*")
		if name != c.Package.Name && name != "./desktop-"+platform+"/"+c.Package.Name {
			continue
		}
		if sum != "" || !digestPattern.MatchString("sha256:"+fields[0]) {
			return "", errors.New("integrity")
		}
		sum = fields[0]
	}
	if sum == "" || c.Package.Digest != "" && c.Package.Digest != "sha256:"+sum {
		return "", errors.New("integrity")
	}
	return sum, nil
}
