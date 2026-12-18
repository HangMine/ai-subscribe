package main

import (
	"bytes"
	"crypto/rand"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/zalando/go-keyring"
)

const previous = "# original\nmodel = 'gpt-example'\nmodel_provider = 'orig' # keep\nmodel_reasoning_effort = \"high\"\n[model_providers.orig]\nname='old'\n[projects.'D:\\docs']\ntrust_level='trusted'\n[mcp_servers.notes]\ncommand='example'\n"

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func read(t *testing.T, file string) []byte {
	t.Helper()
	b, e := os.ReadFile(file)
	must(t, e)
	return b
}
func simulated(t *testing.T) (installer, string, string) {
	t.Helper()
	keyring.MockInit()
	dir := t.TempDir()
	file := filepath.Join(dir, "config.toml")
	must(t, os.WriteFile(file, []byte(previous), 0600))
	key := filepath.Join(dir, "input")
	must(t, os.WriteFile(key, []byte("only-test-api-key\n"), 0600))
	return installer{dir, desktop{cli: "stub"}, func(_ string, c config, r record) error {
		if c.Model != "gpt-example" || c.Effort != "high" {
			t.Fatal("preferences changed")
		}
		if _, e := keyring.Get(service, r.ID); e != nil {
			t.Fatal(e)
		}
		return nil
	}, func(string) bool { return true }, func() error { return nil }}, file, key
}

func TestInstallRepeatRotateRestore(t *testing.T) {
	app, file, key := simulated(t)
	must(t, app.run(options{action: "install", secret: key}))
	saved := read(t, file)
	if bytes.Contains(saved, []byte("only-test-api")) || !bytes.Contains(saved, []byte(" # keep")) || !bytes.Contains(saved, []byte("[mcp_servers.notes]")) {
		t.Fatal("config drift or key leak")
	}
	state := filepath.Join(app.dir, "ai-subscribe", "state.json")
	old, e := readState(state)
	must(t, e)
	must(t, app.run(options{action: "diagnose"}))
	must(t, app.run(options{action: "install"}))
	if !bytes.Equal(saved, read(t, file)) {
		t.Fatal("not idempotent")
	}
	must(t, os.WriteFile(key, []byte("different-test-key"), 0600))
	must(t, app.run(options{action: "rotate", secret: key}))
	if _, e := keyring.Get(service, old.ID); !errors.Is(e, keyring.ErrNotFound) {
		t.Fatal("stale key")
	}
	newState, e := readState(state)
	must(t, e)
	if v, e := keyring.Get(service, newState.ID); e != nil || v != "different-test-key" {
		t.Fatal("new key missing")
	}
	must(t, app.run(options{action: "restore"}))
	if string(read(t, file)) != previous {
		t.Fatal("revert drift")
	}
	if _, e := keyring.Get(service, newState.ID); !errors.Is(e, keyring.ErrNotFound) {
		t.Fatal("restore left a key")
	}
}

func TestRollback(t *testing.T) {
	for _, kind := range []string{"cancel", "probe", "launch", "edit"} {
		t.Run(kind, func(t *testing.T) {
			app, file, key := simulated(t)
			must(t, app.run(options{action: "install", secret: key}))
			state := filepath.Join(app.dir, "ai-subscribe", "state.json")
			before := read(t, file)
			prior := read(t, state)
			var staged string
			app.prompt = func(string) bool { return kind != "cancel" }
			app.probe = func(_ string, _ config, r record) error {
				staged = r.ID
				if kind == "probe" {
					return errors.New("test 401")
				}
				if kind == "edit" {
					before = append(before, []byte("# external edit\n")...)
					must(t, os.WriteFile(file, before, 0600))
				}
				return nil
			}
			app.launch = func() error { return errors.New("simulated launch failure") }
			if app.run(options{action: "rotate", secret: key}) == nil {
				t.Fatal("expected failure")
			}
			if !bytes.Equal(read(t, file), before) {
				t.Fatal("configuration not rolled back")
			}
			a, e := readState(state)
			must(t, e)
			if !bytes.Contains(prior, []byte(a.ID)) {
				t.Fatal("wrong credential restored")
			}
			if staged != "" {
				if _, e := keyring.Get(service, staged); !errors.Is(e, keyring.ErrNotFound) {
					t.Fatal("staged credential retained")
				}
			}
		})
	}
}

func TestFreshAndEdited(t *testing.T) {
	app, file, key := simulated(t)
	must(t, os.Remove(file))
	app.probe = func(_ string, c config, _ record) error {
		if c.Model != "" || c.Effort != "" {
			t.Fatal("forced model")
		}
		return nil
	}
	must(t, app.run(options{action: "install", secret: key}))
	if strings.Contains(string(read(t, file)), "model =") {
		t.Fatal("forced model")
	}
	must(t, app.run(options{action: "restore"}))
	if _, e := os.Stat(file); !os.IsNotExist(e) {
		t.Fatal("unexpected user config")
	}
	must(t, app.run(options{action: "install", secret: key}))
	changed := string(read(t, file)) + "\n[projects.repo]\ntrust_level='trusted'\n"
	must(t, os.WriteFile(file, []byte(changed), 0600))
	must(t, app.run(options{action: "repair"}))
	must(t, app.run(options{action: "restore"}))
	if strings.TrimSpace(string(read(t, file))) != "[projects.repo]\ntrust_level='trusted'" {
		t.Fatal("later changes lost")
	}
}

func TestUnsafeConfig(t *testing.T) {
	for _, s := range []string{"broken = [", "[model_providers.kiki_ai_subscribe]\nbase_url='http://unexpected'", "model='other'", "model_catalog_json='unknown'"} {
		app, file, key := simulated(t)
		must(t, os.WriteFile(file, []byte(s), 0600))
		if e := app.run(options{action: "install", secret: key}); e == nil || string(read(t, file)) != s {
			t.Fatal("conflict overwritten")
		}
	}
}

func TestLocalPage(t *testing.T) {
	const origin = "http://127.0.0.1:3030"
	token := rand.Text()
	out := make(chan answer, 1)
	h := handler(origin, token, out)
	for _, test := range []struct {
		host, origin, token, body string
		want                      int
	}{
		{"http://bad.example", origin, token, "fake-secret", 403}, {origin, "https://bad.example", token, "fake-secret", 403},
		{origin, origin, "", "fake-secret", 403}, {origin, origin, token, "bad", 400}, {origin, origin, token, "fake-secret", 204}, {origin, origin, token, "fake-secret", 410},
	} {
		r := httptest.NewRequest("POST", test.host+"/save", strings.NewReader(test.body))
		r.Header.Set("Origin", test.origin)
		r.Header.Set("X-KIKI-Once", test.token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != test.want || w.Body.Len() > 0 {
			t.Fatalf("unexpected status %d", w.Code)
		}
	}
	if (<-out).key != "fake-secret" {
		t.Fatal("missing input")
	}
	for _, path := range []string{"/dialog", "/cancel"} {
		h = handler(origin, token, out)
		r := httptest.NewRequest("POST", origin+path, nil)
		r.Header.Set("Origin", origin)
		r.Header.Set("X-KIKI-Once", token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		a := <-out
		if path == "/dialog" && a.err != errFallback || path == "/cancel" && a.err != errCancel {
			t.Fatal("route")
		}
	}
}
func TestErrorPrivacy(t *testing.T) {
	for _, s := range []string{"401 Unauthorized", "429", "insufficient_quota", "model_not_found", "403 Forbidden", "stream disconnected", "other"} {
		if strings.Contains(failure(s+" fake-sensitive-value").Error(), "fake-sensitive-value") {
			t.Fatal("raw error leak")
		}
	}
}

// This opt-in test only targets an in-process loopback gateway. Supply the
// desktop's own codex executable, never a real gateway or real credentials.
func TestBundledCodex(t *testing.T) {
	cli := os.Getenv("KIKI_TEST_CLI")
	if cli == "" {
		t.Skip("set KIKI_TEST_CLI for the desktop integration test")
	}
	bin := filepath.Join(t.TempDir(), "kiki")
	if runtime.GOOS == "windows" {
		bin += ".exe"
	}
	must(t, exec.Command("go", "build", "-o", bin, ".").Run())
	token := rand.Text()
	var called bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/responses" {
			http.NotFound(w, r)
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+token {
			w.WriteHeader(401)
			return
		}
		called = true
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"type\":\"response.created\",\"response\":{\"id\":\"resp_test\",\"output\":[]}}\n\n"+
			"data: {\"type\":\"response.output_item.done\",\"output_index\":0,\"item\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"content\":[{\"type\":\"output_text\",\"text\":\"OK\",\"annotations\":[]}],\"status\":\"completed\"}}\n\n"+
			"data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp_test\",\"status\":\"completed\",\"output\":[]}}\n\n")
	}))
	defer srv.Close()
	// Keep the OS keyring integration in a separate process from MockInit.
	id := rand.Text()
	cmd := exec.Command(os.Args[0], "-test.run=^TestCredentialFixture$")
	cmd.Env = append(os.Environ(), "KIKI_FIXTURE_ID="+id)
	cmd.Stdin = strings.NewReader(token)
	if err := cmd.Run(); err != nil {
		t.Fatal("could not set test credential")
	}
	defer func() {
		cleanup := exec.Command(os.Args[0], "-test.run=^TestCredentialFixture$")
		cleanup.Env = append(os.Environ(), "KIKI_FIXTURE_ID="+id)
		must(t, cleanup.Run())
	}()
	data := strings.Replace(block(bin, id), endpoint, srv.URL+"/v1", 1)
	must(t, runProbe(cli, "model_provider = "+quote(provider)+"\n"+data))
	srv.Close()
	if !called {
		t.Fatal("no authenticated response")
	}
}

func TestCredentialFixture(t *testing.T) {
	id := os.Getenv("KIKI_FIXTURE_ID")
	if !idPattern.MatchString(id) {
		t.Skip("test subprocess")
	}
	var token string
	if _, err := fmt.Fscan(os.Stdin, &token); err != nil {
		must(t, keyring.Delete(service, id))
		return
	}
	must(t, keyring.Set(service, id, token))
}
