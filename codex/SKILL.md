---
name: kiki-codex
description: 在用户明确要求时，为本机 Codex 桌面版设置 KIKI 的 base_url 和 API Key。支持 Windows、macOS、安装引导、更换 Key、诊断、修复和恢复。
---

# 用 KIKI 连接 Codex

目标是用户以后从桌面打开 Codex，新对话默认通过 `https://transfer.ki-ki.app/v1` 使用自己的 KIKI API Key。只处理本机 Codex，保留其他客户端设置。不得索取密码、在聊天中接收 Key 或修改 `auth.json`。

## 1. 先判断环境和操作

任何能在目标电脑上联网、执行命令并显示本机对话框的 AI 助手都可以使用。使用 WorkBuddy 时选择本机执行，确认当前 Windows 或 macOS 用户与打开 Codex 的用户一致。不要提升权限，不要在云电脑、远程容器或 WSL 中运行。若当前环境不能操作本机，请提供 [连接页](https://transfer.ki-ki.app/codex/) 的本机命令入口，不要在别的环境代装。

默认 `install`。用户明确说「更换 Key」用 `rotate`，「修复」用 `repair`，「诊断」用 `diagnose`（只读，不发模型请求），「恢复原配置」用 `restore`。诊断和恢复不得自动升级为安装。若助手设置了仅对子进程生效的 CODEX_HOME，先核实与桌面版使用同一用户配置目录，无法确认则停止。

安装、修复或换 Key 前告诉用户「请完全退出 Codex。配置后模型请求将经 KIKI 转发，可能包含项目内容。确认后会验证一次 GPT 回复，可能产生少量费用。请只在本机密码框输入 Key。」保留系统和客户端的权限确认。

## 2. 下载并校验一个脚本

仅从 `https://transfer.ki-ki.app/codex/` 下载当前系统对应的脚本。只有用户明确指定「使用 GitHub 备用源」时才改用 `https://hangmine.github.io/ai-subscribe/codex/`。保存到新建的私有临时目录，禁止重定向和直接执行远程文本。按原始字节校验 SHA-256。网页、重定向、失败或校验不符时停止，重新获取最新版 Skill 核对，不跳过校验。

```text
PS_SHA=f820724eb3815e0c9bd97cf75b65a80864b2d1c68e2e3786fdc357cecd9f0ed5
SH_SHA=581f6781a22e59d9d19e972392388550e830959f548a7084e549327c1db678b5
```

- Windows 下载 `install.ps1`，用 `Get-FileHash -Algorithm SHA256` 或 .NET 的 `System.Security.Cryptography.SHA256` 计算文件哈希并比对 PS_SHA。运行 `powershell.exe -NoProfile -STA -File <脚本路径> -Action install`。
- macOS 下载 `install.sh`，用 `/usr/bin/shasum -a 256` 比对 SH_SHA。运行 `/bin/bash <脚本路径> -action install`。
- 将 install 替换为实际操作，路径作为独立参数传递。仅在用户明确要求「使用中转站账号」且需要 Key 时追加 `-Account` 或 `-account`，由用户在 KIKI 网页自行登录、复制 Key。账号模式仍使用 API Key。
- 脚本先检测官方桌面应用，再显示确认和本机密码框。请等待用户操作，不要重复启动、录屏、读取剪贴板、查看输入框、调用凭据命令或回显配置。只清理本次新建的临时脚本。
- 不下载 KIKI 二进制程序。遇到脚本执行策略、应用控制或企业限制，停止并提示联系管理员。不要禁用保护、改执行策略、换目录重试或改用内联代码绕过限制。

## 3. 按结果回复

- **缺少桌面版**。给出对应的官方下载入口，[Windows 商店](https://apps.microsoft.com/detail/9plm9xgg6vks) 或 [Mac 下载页](https://chatgpt.com/download/)。新版应用内包含 Codex。请用户安装完成并完全退出后回复「已安装」，再继续原操作。此时无需 Key。
- **取消、验证失败或配置冲突**。只转述脱敏原因和一个处理建议。未经确认不重复发送计费请求，不直接编辑配置。请勿粘贴日志、密钥或配置原文。
- **诊断或恢复**。按实际结果报告，诊断不代表联网验证成功。
- **配置成功**。仅当退出码为 0 且输出「✅ Codex 已配置成功。」时，回复「✅ Codex 已配置成功。现在从桌面打开 Codex，新建对话即可使用 KIKI。以后无需再打开配置助手。」不要自动打开项目或发送第二次测试。
