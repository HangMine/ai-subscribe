package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type desktop struct{ cli, app string }

func windowsShell() string {
	return filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
}
func ps(script string) *exec.Cmd {
	return exec.Command(windowsShell(), "-NoProfile", "-NonInteractive", "-Command", script)
}
func startCmd(cmd *exec.Cmd) error {
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
func openURL(url string) error {
	if runtime.GOOS == "windows" {
		return startCmd(exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", url))
	}
	return exec.Command("/usr/bin/open", url).Run()
}

func findDesktop() desktop {
	if runtime.GOOS == "windows" {
		b, err := ps("$p=Get-AppxPackage -Name OpenAI.Codex | Where-Object PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0' | Select-Object -First 1; [Console]::OutputEncoding=[Text.Encoding]::UTF8; if ($p) {[Console]::Write($p.InstallLocation)}").Output()
		if err == nil && len(b) > 0 {
			cli := filepath.Join(strings.TrimSpace(string(b)), "app", "resources", "codex.exe")
			if st, e := os.Stat(cli); e == nil && st.Mode().IsRegular() {
				return desktop{cli, "shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App"}
			}
		}
	} else if runtime.GOOS == "darwin" {
		h, _ := os.UserHomeDir()
		for _, d := range []string{"/Applications", filepath.Join(h, "Applications")} {
			for _, name := range []string{"Codex.app", "ChatGPT.app"} {
				app := filepath.Join(d, name)
				cli := filepath.Join(app, "Contents/Resources/codex")
				if st, e := os.Stat(cli); e != nil || !st.Mode().IsRegular() {
					continue
				}
				if exec.Command("/usr/bin/codesign", "--verify", "-R", `anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2"`, app).Run() == nil {
					return desktop{cli, app}
				}
			}
		}
	}
	return desktop{}
}

func ensureDesktop() (desktop, error) {
	if d := findDesktop(); d.cli != "" {
		return d, nil
	}
	if runtime.GOOS == "windows" {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
		defer cancel()
		winget := filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "WindowsApps", "winget.exe")
		cmd := exec.CommandContext(ctx, winget, "install", "--id", "9PLM9XGG6VKS", "--exact", "--source", "msstore", "--disable-interactivity")
		if cmd.Run() == nil {
			if d := findDesktop(); d.cli != "" {
				return d, nil
			}
		}
		_ = openURL("https://apps.microsoft.com/detail/9plm9xgg6vks")
	} else if runtime.GOOS == "darwin" {
		_ = openURL("https://persistent.oaistatic.com/codex-app-prod/Codex.dmg")
	} else {
		return desktop{}, errors.New("请在 Windows 或 macOS 本机执行。")
	}
	return desktop{}, errors.New("请完成官方桌面应用安装（Mac 请拖入「应用程序」），随后重新运行配置。")
}

func (d desktop) launch() error {
	if runtime.GOOS == "windows" {
		return startCmd(exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), d.app))
	}
	return exec.Command("/usr/bin/open", d.app).Run()
}

func confirm(message string) bool {
	if runtime.GOOS == "windows" {
		cmd := ps("Add-Type -AssemblyName PresentationFramework; if ([Windows.MessageBox]::Show($env:KIKI_NOTICE,'KIKI / Codex','YesNo','Question','No') -ne 'Yes') {exit 1}")
		cmd.Env = append(os.Environ(), "KIKI_NOTICE="+message)
		return cmd.Run() == nil
	}
	return exec.Command("/usr/bin/osascript", "-e", `on run argv
display dialog (item 1 of argv) with title "KIKI / Codex" buttons {"取消","继续"} default button "继续" cancel button "取消"
end run`, message).Run() == nil
}

func passwordDialog() (string, error) {
	var c *exec.Cmd
	if runtime.GOOS == "windows" {
		c = ps(`Add-Type -AssemblyName PresentationFramework
$box=New-Object Windows.Controls.PasswordBox
$box.Margin=14
$button=New-Object Windows.Controls.Button
$button.Content="OK"; $button.IsDefault=$true; $button.Height=32
$panel=New-Object Windows.Controls.StackPanel
$panel.Children.Add($box) | Out-Null
$panel.Children.Add($button) | Out-Null
$w=New-Object Windows.Window
$w.Title="KIKI API Key | transfer.ki-ki.app"
$w.Width=430; $w.SizeToContent="Height"; $w.WindowStartupLocation="CenterScreen"
$w.Content=$panel
$button.Add_Click({$w.DialogResult=$true})
if ($w.ShowDialog()) {[Console]::Write($box.Password)} else {exit 1}`)
	} else {
		c = exec.Command("/usr/bin/osascript", "-e", `text returned of (display dialog "KIKI API Key · transfer.ki-ki.app" default answer "" with hidden answer)`)
	}
	b, err := c.Output()
	if err != nil {
		return "", errCancel
	}
	return validateKey(string(b))
}
