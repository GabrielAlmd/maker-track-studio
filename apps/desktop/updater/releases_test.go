package updater

import (
	"strings"
	"testing"
	"time"
)

func release(tag string) Release {
	r := Release{Tag: tag, Published: time.Unix(1, 0).UTC(), Preview: strings.Contains(strings.Split(tag, "+")[0], "-")}
	for _, name := range packageNames(tag) {
		r.Assets = append(r.Assets, Asset{Name: name, State: "uploaded", Size: 100, URL: assetURL(tag, name)})
	}
	return r
}

func TestSelection(t *testing.T) {
	list := []Release{release("v2.0.0-alpha.1"), release("v1.2.3-rc.2"), release("v1.2.3-rc.10"), release("v1.2.2"), release("1.2.3-beta.20")}
	for channel, want := range map[string]string{"stable": "v1.2.2", "rc": "v1.2.3-rc.10", "beta": "v1.2.3-rc.10", "alpha": "v2.0.0-alpha.1"} {
		for i, dist := range []string{"linux", "portable", "nsis"} {
			c, _, err := selectRelease(list, "1.0.1", channel, dist)
			if err != nil || c == nil || c.Tag != want || c.Package.Name != packageNames(want)[i] {
				t.Fatalf("%s %s: %#v %v", channel, dist, c, err)
			}
		}
	}
	for _, current := range []string{"2.0.0", "2.0.0+build.10", "2.0.0-rc.1"} {
		if c, _, _ := selectRelease(list, current, "stable", "linux"); c != nil {
			t.Fatal("downgrade")
		}
	}
	for _, tag := range []string{"01.0.0", "1.0", "1.0.2-rc.01", "1.0.2-nightly.1", "1.0.2+", "v1.0.2\n"} {
		if parseVersion(tag) != nil {
			t.Fatal(tag)
		}
	}
	for _, change := range []func(*Release){func(r *Release) { r.Draft = true }, func(r *Release) { r.Preview = true }, func(r *Release) { r.Published = time.Time{} }, func(r *Release) { r.Assets = r.Assets[:3] }, func(r *Release) { r.Assets[0].URL += "?other" }, func(r *Release) { r.Assets = append(r.Assets, r.Assets[0]) }, func(r *Release) { r.Assets[2].State = "new" }} {
		r := release("v1.0.2")
		change(&r)
		if c, _, _ := selectRelease([]Release{r}, "1.0.1", "stable", "linux"); c != nil {
			t.Fatal(c)
		}
	}
	if parseVersion("1.0.1+release.3").compare(parseVersion("v1.0.1")) != 0 {
		t.Fatal("metadata precedence")
	}
}
