package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

func failure(s string) error {
	s = strings.ToLower(s)
	switch {
	case strings.Contains(s, "insufficient_quota"), strings.Contains(s, "insufficient balance"), strings.Contains(s, "余额不足"), strings.Contains(s, "402 payment"):
		return errors.New("KIKI 额度不足，请检查余额和订阅。")
	case strings.Contains(s, "invalid_api_key"), strings.Contains(s, "401 unauthorized"), strings.Contains(s, "status 401"):
		return errors.New("密钥无效或已过期。请执行「更换 Key」。")
	case strings.Contains(s, "model_not_found"), strings.Contains(s, "model is not supported"), strings.Contains(s, "unsupported_model"), strings.Contains(s, "model not found"), strings.Contains(s, "模型不可用"), strings.Contains(s, "no available channel"):
		return errors.New("当前模型不可用。请在 KIKI 确认可用 GPT，在 Codex 选择该模型后重试。")
	case strings.Contains(s, "429"):
		return errors.New("请求受限，请检查 KIKI 额度或稍后重试。")
	case strings.Contains(s, "403 forbidden"):
		return errors.New("KIKI 拒绝请求，请检查密钥权限及模型分组。")
	case strings.Contains(s, "failed to execute"), strings.Contains(s, "credential command"), strings.Contains(s, "auth command"):
		return errors.New("Codex 无法使用系统凭据。请检查凭据库授权和桌面应用版本。")
	case strings.Contains(s, "timed out"), strings.Contains(s, "connection"), strings.Contains(s, "error sending request"), strings.Contains(s, "stream disconnected"):
		return errors.New("无法完成连接，请检查本机网络和 KIKI 服务是否正常。")
	}
	return errors.New("未能验证 GPT 回复。请检查 Codex 版本、模型权限和 KIKI 的 Responses 接口。")
}

func verify(cli string, c config, r record) error {
	// Run only the official desktop CLI in a fresh empty directory. Do not pass
	// personal projects, inherited API credentials, MCP entries or user hooks.
	data := "model_provider = " + quote(provider) + "\n"
	if c.Model != "" {
		data += "model = " + quote(c.Model) + "\n"
	}
	if c.Effort != "" {
		data += "model_reasoning_effort = " + quote(c.Effort) + "\n"
	}
	data += block(r.Exe, r.ID)
	return runProbe(cli, data)
}

func runProbe(cli, data string) error {
	dir, err := os.MkdirTemp("", "kiki-check-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	data = strings.Replace(data, "wire_api =", "request_max_retries = 0\nstream_max_retries = 0\nwire_api =", 1)
	if err = os.WriteFile(filepath.Join(dir, "config.toml"), []byte(data), 0600); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, cli, "exec", "--ephemeral", "--json", "--skip-git-repo-check", "--ignore-rules", "--sandbox", "read-only", "-c", "features.shell_tool=false", "-c", "features.multi_agent=false", "-c", "web_search=\"disabled\"", "Do not use any tools. Reply only OK.")
	cmd.Dir = dir
	for _, env := range os.Environ() {
		name, _, _ := strings.Cut(env, "=")
		switch strings.ToUpper(name) {
		case "SYSTEMROOT", "WINDIR", "PATH", "PATHEXT", "LOCALAPPDATA", "APPDATA", "USERPROFILE", "HOME", "TMPDIR", "TMP", "TEMP", "LANG", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "ALL_PROXY", "SSL_CERT_FILE":
			cmd.Env = append(cmd.Env, env)
		}
	}
	cmd.Env = append(cmd.Env, "CODEX_HOME="+dir)
	cmd.WaitDelay = 3 * time.Second
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	output, e := cmd.Output()
	if ctx.Err() != nil {
		return errors.New("GPT 验证超时，请检查网络后重试。")
	}
	var ok, done bool
	var msg string
	for _, line := range bytes.Split(output, []byte("\n")) {
		var event struct {
			Type, Message string
			Item          struct{ Type, Text string }
			Error         struct{ Message string }
		}
		if json.Unmarshal(line, &event) != nil {
			continue
		}
		switch event.Type {
		case "item.completed":
			if event.Item.Type == "agent_message" && strings.TrimSpace(event.Item.Text) != "" {
				ok = true
			}
		case "turn.completed":
			done = true
		case "turn.failed", "error":
			msg += event.Message + " " + event.Error.Message
		}
	}
	// Windows may keep a child pipe open after the CLI exits successfully.
	// ErrWaitDelay only describes pipe cleanup; require a complete reply too.
	if (e != nil && !errors.Is(e, exec.ErrWaitDelay)) || !ok || !done {
		return failure(msg + " " + stderr.String())
	}
	return nil
}
