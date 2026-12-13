package diagnostics

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

func TestBuildIdentityInDiagnosticEvent(t *testing.T) {
	const commit = "0123456789abcdef0123456789abcdef01234567"
	const buildID = "build-123"
	for _, tc := range []struct {
		name    string
		version string
		want    string
	}{
		{"bare dev", "dev", "dev"},
		{"stable", "1.1.0", "1.1.0"},
		{"development package", "1.1.0-dev", "1.1.0-dev"},
		{"alpha", "1.1.0-alpha.0", "1.1.0-alpha.0"},
		{"beta", "1.1.0-beta.2", "1.1.0-beta.2"},
		{"release candidate", "1.1.0-rc.12", "1.1.0-rc.12"},
		{"preview development package", "1.1.0-rc.2.dev", "1.1.0-rc.2.dev"},
		{"largest core", "65535.65535.65535", "65535.65535.65535"},
		{"largest length", "1.1.0-rc." + strings.Repeat("9", 91), "1.1.0-rc." + strings.Repeat("9", 91)},
		{"missing", "", "unknown"},
		{"standalone marker", "standalone", "unknown"},
		{"missing patch", "1.1", "unknown"},
		{"leading zero", "01.1.0", "unknown"},
		{"leading zero in sequence", "1.1.0-beta.02", "unknown"},
		{"missing sequence", "1.1.0-rc", "unknown"},
		{"unsupported channel", "1.1.0-nightly.1", "unknown"},
		{"oversized core", "1.65536.0", "unknown"},
		{"oversized version", "1.1.0-rc." + strings.Repeat("9", 92), "unknown"},
		{"tag prefix", "v1.1.0", "unknown"},
		{"free-text metadata", "1.1.0+private-identifier", "unknown"},
		{"trailing space", "1.1.0-dev ", "unknown"},
		{"control character", "1.1.0-dev\n", "unknown"},
		{"path", "1.1.0-rc.2/fixture", "unknown"},
		{"credential", "1.1.0-rc.2?token=fixture", "unknown"},
		{"non-ASCII", "1.1.0-rc.２", "unknown"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sink := &memorySink{}
			logger, err := New(DefaultConfig(), Identity{Version: tc.version, Commit: commit, BuildID: buildID}, sink)
			if err != nil {
				t.Fatal(err)
			}
			logger.Emit(Input{Event: AppStarting})
			if err := logger.Close(context.Background()); err != nil {
				t.Fatal(err)
			}
			var event wireEvent
			if err := json.Unmarshal(sink.Bytes(), &event); err != nil {
				t.Fatal(err)
			}
			if event.AppVersion != tc.want || event.Commit != commit || event.BuildID != buildID {
				t.Fatalf("got app_version=%q commit=%q build_id=%q, want %q %q %q",
					event.AppVersion, event.Commit, event.BuildID, tc.want, commit, buildID)
			}
		})
	}
}
