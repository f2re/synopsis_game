package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSupportedNodeVersion(t *testing.T) {
	for _, v := range []string{"v20.19.0", "v20.19.1", "v22.23.4", "v24.0.0"} {
		if !supportedNodeVersion(v) {
			t.Fatalf("should accept %q", v)
		}
	}
	for _, v := range []string{"v18.20.0", "v20.18.9", "20.19.0", "invalid"} {
		if supportedNodeVersion(v) {
			t.Fatalf("should reject %q", v)
		}
	}
}
func TestProjectDetection(t *testing.T) {
	base := t.TempDir()
	if validProjectRoot(base) {
		t.Fatal("empty folder incorrectly accepted")
	}
	files := []string{"package.json", "scripts/dev.mjs", "apps/web/package.json", "apps/server/package.json", "content/packs/kn01_level1.json"}
	for _, path := range files {
		whole := filepath.Join(base, path)
		if err := os.MkdirAll(filepath.Dir(whole), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(whole, []byte("ok"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	if !validProjectRoot(base) {
		t.Fatal("valid project incorrectly rejected")
	}
}
func TestArguments(t *testing.T) {
	if q := quoteCmdArgs([]string{"-C", "apps/server", "install", "--frozen-lockfile"}); q != "-C apps/server install --frozen-lockfile" {
		t.Fatal(q)
	}
}
