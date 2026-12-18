package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/pelletier/go-toml/v2"
	"github.com/pelletier/go-toml/v2/unstable"
)

const (
	provider = "kiki_ai_subscribe"
	gateway  = "https://transfer.ki-ki.app"
	endpoint = gateway + "/v1"
	service  = "app.ki-ki.transfer.codex"
	start    = "# >>> ai-subscribe KIKI"
	end      = "# <<< ai-subscribe KIKI"
)

var errConfig = errors.New("配置存在冲突或 TOML 无效。请在 Codex 设置中检查服务商配置，原文件未被覆盖。")

type config struct {
	Model     string                    `toml:"model"`
	Provider  string                    `toml:"model_provider"`
	Effort    string                    `toml:"model_reasoning_effort"`
	Providers map[string]map[string]any `toml:"model_providers"`
	Catalog   string                    `toml:"model_catalog_json"`
}

func parse(b []byte) (c config, err error) {
	if toml.Unmarshal(b, &c) != nil {
		return c, errConfig
	}
	return c, nil
}

func quote(s string) string { b, _ := json.Marshal(s); return string(b) }

func block(exe, id string) string {
	return fmt.Sprintf("%s\n[model_providers.%s]\nname = \"KIKI\"\nbase_url = %s\nwire_api = \"responses\"\nrequires_openai_auth = false\n[model_providers.%s.auth]\ncommand = %s\nargs = [\"credential\", %s]\n%s\n", start, provider, quote(endpoint), provider, quote(exe), quote(id), end)
}

// Only replace the value token of the root key. A matching string in a project,
// a comment or a multiline prompt is not a root key.
func selectProvider(src []byte, name string) ([]byte, error) {
	var p unstable.Parser
	p.Reset(src)
	for p.NextExpression() {
		e := p.Expression()
		if e.Kind != unstable.KeyValue {
			break
		}
		k := e.Key()
		if !k.Next() || !k.IsLast() || string(k.Node().Data) != "model_provider" {
			continue
		}
		v := e.Value()
		if v.Kind != unstable.String || v.Raw.Length == 0 {
			return nil, errConfig
		}
		off := int(v.Raw.Offset)
		tail := int(v.Raw.Offset + v.Raw.Length)
		if name == "" {
			off = bytes.LastIndexByte(src[:off], '\n') + 1
			if j := bytes.IndexByte(src[tail:], '\n'); j >= 0 {
				tail += j + 1
			} else {
				tail = len(src)
			}
			return []byte(string(src[:off]) + string(src[tail:])), nil
		}
		return []byte(string(src[:off]) + quote(name) + string(src[tail:])), nil
	}
	if p.Error() != nil {
		return nil, errConfig
	}
	if name == "" {
		return src, nil
	}
	return []byte("model_provider = " + quote(name) + "\n" + string(src)), nil
}

type record struct {
	ID, Exe, Original, Installed string
	HadConfig                    bool
}

func digest(b []byte) string { return fmt.Sprintf("%x", sha256.Sum256(b)) }

func strip(src []byte, r record) ([]byte, error) {
	c, err := parse(src)
	if err != nil {
		return nil, err
	}
	_, exists := c.Providers[provider]
	if !exists && !bytes.Contains(src, []byte(start)) {
		return src, nil
	}
	if r.ID == "" || !exists || bytes.Count(src, []byte(start)) != 1 || bytes.Count(src, []byte(end)) != 1 {
		return nil, errConfig
	}
	norm := strings.ReplaceAll(string(src), "\r\n", "\n")
	own := block(r.Exe, r.ID)
	if !strings.Contains(norm, own) {
		return nil, errConfig
	}
	if !bytes.Contains(src, []byte(own)) {
		own = strings.ReplaceAll(own, "\n", "\r\n")
	}
	clean := bytes.Replace(src, []byte(own), nil, 1)
	remaining, err := parse(clean)
	if err != nil || remaining.Providers[provider] != nil {
		return nil, errConfig
	}
	return clean, nil
}

func configure(src []byte, previous, next record) ([]byte, error) {
	clean, err := strip(src, previous)
	if err != nil {
		return nil, err
	}
	raw, err := selectProvider(clean, provider)
	if err != nil {
		return nil, err
	}
	if len(raw) > 0 && raw[len(raw)-1] != '\n' {
		raw = append(raw, '\n')
	}
	out := append(raw, []byte(block(next.Exe, next.ID))...)
	c, err := parse(out)
	if err != nil || c.Provider != provider || c.Providers[provider]["base_url"] != endpoint {
		return nil, errConfig
	}
	return out, nil
}

func revert(current, backup []byte, r record) ([]byte, error) {
	if r.ID == "" || digest(backup) != r.Original {
		return nil, errConfig
	}
	if digest(current) == r.Installed {
		return backup, nil
	}
	old, err := parse(backup)
	if err != nil {
		return nil, err
	}
	clean, err := strip(current, r)
	if err != nil {
		return nil, err
	}
	now, err := parse(clean)
	if err != nil {
		return nil, err
	}
	if now.Provider == provider {
		clean, err = selectProvider(clean, old.Provider)
		if err != nil {
			return nil, err
		}
	}
	if _, err = parse(clean); err != nil {
		return nil, err
	}
	return clean, nil
}

func atomicWrite(path string, b []byte, mode os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".kiki-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Chmod(mode)
	}
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

func readRegular(file string) ([]byte, bool, error) {
	st, e := os.Lstat(file)
	if os.IsNotExist(e) {
		return nil, false, nil
	}
	if e != nil || !st.Mode().IsRegular() || st.Size() > 16<<20 {
		return nil, false, errConfig
	}
	b, e := os.ReadFile(file)
	return b, true, e
}

func commit(file string, before []byte, had bool, after []byte, remove bool) error {
	now, exists, err := readRegular(file)
	if err != nil || exists != had || !bytes.Equal(now, before) {
		return errors.New("配置刚刚发生变化。请关闭 Codex 后重试。")
	}
	if remove && len(bytes.TrimSpace(after)) == 0 {
		if exists {
			return os.Remove(file)
		}
		return nil
	}
	if exists && bytes.Equal(before, after) {
		return nil
	}
	return atomicWrite(file, after, 0600)
}
