package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"

	"github.com/zalando/go-keyring"
)

var idPattern = regexp.MustCompile("^[A-Z2-7]{26}$")
var digestPattern = regexp.MustCompile("^[a-f0-9]{64}$")
var errVault = errors.New("无法安全访问系统凭据库。请允许访问后重试。")

func credential(id string) error {
	st, err := os.Stdout.Stat()
	if err != nil || st.Mode()&os.ModeNamedPipe == 0 || !idPattern.MatchString(id) {
		return errVault
	}
	v, e := keyring.Get(service, id)
	if e != nil {
		return errVault
	}
	if _, err = validateKey(v); err != nil {
		return errVault
	}
	_, err = fmt.Fprintln(os.Stdout, v)
	return err
}

func installHelper(base string) (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	blob, err := os.ReadFile(exe)
	if err != nil {
		return "", err
	}
	name := "kiki-" + digest(blob)[:20]
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	path := filepath.Join(base, name)
	old, found, e := readRegular(path)
	if e != nil {
		return "", e
	}
	if !found || !bytes.Equal(old, blob) {
		if err = atomicWrite(path, blob, 0700); err != nil {
			return "", err
		}
	}
	return path, nil
}

type options struct {
	action, secret string
	account        bool
}
type installer struct {
	dir     string
	desktop desktop
	probe   func(string, config, record) error
	prompt  func(string) bool
	launch  func() error
}

func readState(name string) (r record, err error) {
	b, found, err := readRegular(name)
	if err != nil || !found {
		return r, err
	}
	if json.Unmarshal(b, &r) != nil || !idPattern.MatchString(r.ID) || !digestPattern.MatchString(r.Original) || r.Exe == "" {
		return r, errConfig
	}
	return r, nil
}

func (app installer) run(o options) error {
	file := filepath.Join(app.dir, "config.toml")
	base := filepath.Join(app.dir, "ai-subscribe")
	state := filepath.Join(base, "state.json")
	if st, err := os.Lstat(base); err == nil && !st.IsDir() {
		return errConfig
	}
	if o.action != "diagnose" {
		if err := os.MkdirAll(base, 0700); err != nil {
			return err
		}
		lock := filepath.Join(base, "busy")
		f, err := os.OpenFile(lock, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return errors.New("配置程序正在运行或目录不可写。若上次意外退出，请确认进程已结束后清理 ai-subscribe/busy。")
		}
		_ = f.Close()
		defer os.Remove(lock)
	}
	raw, had, err := readRegular(file)
	if err != nil {
		return err
	}
	c, err := parse(raw)
	if err != nil {
		return err
	}
	old, err := readState(state)
	if err != nil {
		return err
	}
	if o.action == "restore" {
		if old.ID == "" {
			return errors.New("当前没有 KIKI 安装记录。")
		}
		backup, ok, e := readRegular(filepath.Join(base, old.Original+".toml"))
		if e != nil || !ok {
			return errConfig
		}
		result, e := revert(raw, backup, old)
		if e != nil {
			return e
		}
		if !app.prompt("恢复接入 KIKI 前的服务商设置，并移除本工具保存的 KIKI 密钥？") {
			return errCancel
		}
		if e = commit(file, raw, had, result, !old.HadConfig); e != nil {
			return e
		}
		if e = keyring.Delete(service, old.ID); e != nil && !errors.Is(e, keyring.ErrNotFound) {
			return errors.New("配置已恢复，但系统凭据清理未完成，请允许访问后再次恢复。")
		}
		return os.Remove(state)
	}
	if _, err = strip(raw, old); err != nil {
		return err
	}
	if o.action == "diagnose" {
		if app.desktop.cli == "" {
			return errors.New("未找到官方桌面应用，请执行「安装 Codex」。")
		}
		if old.ID == "" || c.Provider != provider || c.Providers[provider] == nil {
			return errors.New("KIKI 未配置或未启用，请执行「配置 Codex」。")
		}
		if _, err = os.Stat(old.Exe); err != nil {
			return errors.New("凭据工具缺失，请执行「修复 Codex」。")
		}
		if _, err = keyring.Get(service, old.ID); err != nil {
			return errVault
		}
		return nil
	}
	if c.Model != "" && !strings.HasPrefix(strings.ToLower(c.Model), "gpt-") {
		return errors.New("当前配置指定了非 GPT 模型。请先在 Codex 设置中选择 GPT 或恢复默认模型。")
	}
	if c.Catalog != "" {
		return errors.New("检测到自定义模型目录。请先在 Codex 中确认并取消该目录覆盖，以便验证默认 GPT。")
	}
	if app.desktop.cli == "" {
		return errors.New("未找到官方 Codex 桌面应用。")
	}
	previous := ""
	if c.Provider != provider && (had || hasLogin(app.dir)) {
		previous = "将把新对话切换到 KIKI，这也可能影响同一配置的 CLI 和 IDE。原配置将备份。\n\n"
	}
	if !app.prompt(previous + "Codex 的模型请求将发送到 transfer.ki-ki.app，可能包含项目内容。继续将测试一轮 GPT 对话，可能产生少量费用。请先完全退出已打开的 Codex 桌面应用。是否继续？") {
		return errCancel
	}
	exe, err := installHelper(base)
	if err != nil {
		return err
	}
	next := old
	next.Exe = exe
	if old.ID == "" {
		next.HadConfig = had
		next.Original = digest(raw)
		if err = atomicWrite(filepath.Join(base, next.Original+".toml"), raw, 0600); err != nil {
			return err
		}
	}
	need := old.ID == "" || o.action == "rotate" || o.secret != "" || o.account
	if !need {
		_, e := keyring.Get(service, old.ID)
		if e != nil && !errors.Is(e, keyring.ErrNotFound) {
			return errVault
		}
		need = e != nil
	}
	if need {
		if o.account && o.secret == "" {
			if openURL(gateway) != nil {
				return errors.New("请在浏览器中打开 https://transfer.ki-ki.app 并登录。")
			}
			if !app.prompt("请在 KIKI 网页自行登录，打开 API 密钥管理，创建或复制密钥。准备好后继续。") {
				return errCancel
			}
		}
		key, e := input(o.secret)
		if e != nil {
			return e
		}
		next.ID = rand.Text()
		if e = keyring.Set(service, next.ID, key); e != nil {
			return errVault
		}
		defer func() {
			if need {
				_ = keyring.Delete(service, next.ID)
			}
		}()
		if got, e := keyring.Get(service, next.ID); e != nil || got != key {
			return errVault
		}
	}
	result, err := configure(raw, old, next)
	if err != nil {
		return err
	}
	if old.ID == "" || digest(raw) == old.Installed {
		next.Installed = digest(result)
	} else {
		next.Installed = ""
	}
	if err = app.probe(app.desktop.cli, c, next); err != nil {
		return err
	}
	if err = commit(file, raw, had, result, false); err != nil {
		return err
	}
	undo := func() error { return commit(file, result, true, raw, !had) }
	b, _ := json.MarshalIndent(next, "", "  ")
	err = atomicWrite(state, b, 0600)
	if err == nil {
		err = app.launch()
	}
	if err != nil {
		if undo() != nil {
			need = false
			return errors.New("切换时配置发生变化，已停止覆盖，请检查 Codex 设置。")
		}
		if old.ID == "" {
			_ = os.Remove(state)
		} else {
			b, _ = json.Marshal(old)
			_ = atomicWrite(state, b, 0600)
		}
		return errors.New("无法保存设置或启动 Codex，已恢复原配置。")
	}
	need = false
	if old.ID != "" && old.ID != next.ID {
		if e := keyring.Delete(service, old.ID); e != nil && !errors.Is(e, keyring.ErrNotFound) {
			return errors.New("新密钥已生效，旧凭据未能从系统凭据库清理，请在 KIKI 撤销旧密钥。")
		}
	}
	return nil
}

func hasLogin(dir string) bool { _, err := os.Stat(filepath.Join(dir, "auth.json")); return err == nil }

func main() {
	if len(os.Args) > 1 && os.Args[1] == "credential" {
		if len(os.Args) != 3 || credential(os.Args[2]) != nil {
			os.Exit(1)
		}
		return
	}
	var o options
	flag.StringVar(&o.action, "action", "install", "install | diagnose | repair | rotate | restore")
	flag.StringVar(&o.secret, "secret-file", "", "private client input path, or - for a secure pipe")
	flag.BoolVar(&o.account, "account", false, "open KIKI account page first")
	flag.Parse()
	if flag.NArg() != 0 {
		os.Exit(2)
	}
	home, e := os.UserHomeDir()
	if e != nil {
		os.Exit(1)
	}
	dir := os.Getenv("CODEX_HOME")
	if dir == "" {
		dir = filepath.Join(home, ".codex")
	}
	if !filepath.IsAbs(dir) {
		fmt.Fprintln(os.Stderr, "CODEX_HOME 必须是绝对路径。")
		os.Exit(1)
	}
	var d desktop
	message := "✅ Codex 已配置成功。"
	switch o.action {
	case "diagnose":
		d = findDesktop()
		message = "本地配置与凭据正常。未发送付费请求。"
	case "restore":
		message = "已恢复原配置，请重新打开 Codex。"
	case "install", "repair", "rotate":
		d, e = ensureDesktop()
	default:
		os.Exit(2)
	}
	if e == nil {
		e = (installer{dir, d, verify, confirm, d.launch}).run(o)
	}
	if e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
	fmt.Println(message)
}
