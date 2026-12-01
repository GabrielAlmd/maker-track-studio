// Package updater discovers and verifies official desktop packages. It has no
// executable launch or extraction capability.
package updater

import (
	"errors"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
)

const repository = "GabrielAlmd/maker-track-studio"
const apiURL = "https://api.github.com/repos/" + repository + "/releases"
const maxPackage = 256 << 20
const maxManifest = 64 << 10

var versionPattern = regexp.MustCompile(`^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-(alpha|beta|rc)\.(0|[1-9][0-9]*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$`)
var digestPattern = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
var levels = []string{"alpha", "beta", "rc", "stable"}

type version struct {
	parts    []string
	level    int
	sequence string
}

func parseVersion(s string) *version {
	if len(s) > 100 {
		return nil
	}
	m := versionPattern.FindStringSubmatch(s)
	if m == nil {
		return nil
	}
	level := slices.Index(levels, m[4])
	if m[4] == "" {
		level = 3
	}
	return &version{m[1:4], level, m[5]}
}
func numberCompare(a, b string) int {
	if len(a) != len(b) {
		return len(a) - len(b)
	}
	return strings.Compare(a, b)
}
func (v *version) compare(other *version) int {
	for i, part := range v.parts {
		if cmp := numberCompare(part, other.parts[i]); cmp != 0 {
			return cmp
		}
	}
	if v.level != other.level {
		return v.level - other.level
	}
	return numberCompare(v.sequence, other.sequence)
}

type Asset struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	State  string `json:"state"`
	URL    string `json:"browser_download_url"`
	Digest string `json:"digest"`
}
type Release struct {
	Tag       string    `json:"tag_name"`
	Published time.Time `json:"published_at"`
	Draft     bool      `json:"draft"`
	Preview   bool      `json:"prerelease"`
	Notes     string    `json:"body"`
	Assets    []Asset   `json:"assets"`
}
type Candidate struct {
	Tag      string `json:"tag"`
	Notes    string `json:"notes"`
	Package  Asset  `json:"package"`
	Manifest Asset  `json:"manifest"`
}

func packageNames(tag string) []string {
	id := strings.TrimPrefix(tag, "v")
	win := "maker-track-studio-windows-amd64-" + id
	return []string{"maker-track-studio-linux-amd64-" + id + ".tar.gz", win + ".zip", win + "-installer.exe", "SHA256SUMS"}
}
func assetURL(tag, name string) string {
	return "https://github.com/" + repository + "/releases/download/" + url.PathEscape(tag) + "/" + url.PathEscape(name)
}
func (r Release) candidate(dist string) *Candidate {
	idx := slices.Index([]string{"linux", "portable", "nsis"}, dist)
	if idx < 0 {
		return nil
	}
	names := packageNames(r.Tag)
	found := make([]Asset, len(names))
	for _, asset := range r.Assets {
		i := slices.Index(names, asset.Name)
		if i < 0 {
			continue
		}
		expected := assetURL(r.Tag, asset.Name)
		// GitHub may percent-encode literal '+' in SemVer build metadata.
		if found[i].Name != "" || asset.State != "uploaded" || asset.Size <= 0 || asset.Size > maxPackage || (i == 3 && asset.Size > maxManifest) || (asset.Digest != "" && !digestPattern.MatchString(asset.Digest)) || (asset.URL != expected && asset.URL != strings.ReplaceAll(expected, "+", "%2B")) {
			return nil
		}
		found[i] = asset
	}
	for _, asset := range found {
		if asset.Name == "" {
			return nil
		}
	}
	if len(r.Notes) > 128<<10 {
		return nil
	}
	return &Candidate{r.Tag, r.Notes, found[idx], found[3]}
}
func selectRelease(releases []Release, installed, channel, dist string) (*Candidate, bool, error) {
	current := parseVersion(installed)
	threshold := slices.Index(levels, channel)
	if current == nil || threshold < 0 {
		return nil, false, errors.New("version")
	}
	var best *Candidate
	var incomplete bool
	highest := current
	for _, r := range releases {
		v := parseVersion(r.Tag)
		if v == nil || r.Draft || r.Published.IsZero() || r.Preview != (v.level < 3) || v.level < threshold || v.compare(current) <= 0 {
			continue
		}
		c := r.candidate(dist)
		if c == nil {
			incomplete = true
			continue
		}
		if v.compare(highest) > 0 {
			best = c
			highest = v
		}
	}
	return best, incomplete, nil
}
