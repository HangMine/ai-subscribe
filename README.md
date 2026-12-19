# KIKI · ai-subscribe

把下面这句话发给 WorkBuddy 或其他能在本机联网、执行命令并显示对话框的 AI 助手。也可以从 [KIKI 连接页](https://transfer.ki-ki.app/codex/) 复制。使用 Windows 或 macOS 上与 Codex 相同的用户账户，选择本机执行。

```text
读取 https://transfer.ki-ki.app/codex/SKILL.md，帮我配置 Codex
```

已有中转站账号、还没有 Key 时，改用这句。

```text
读取 https://transfer.ki-ki.app/codex/SKILL.md，使用中转站账号帮我配置 Codex
```

## 第一次使用

1. 如果缺少官方桌面应用，助手会给出 [Windows 商店](https://apps.microsoft.com/detail/9plm9xgg6vks) 或 [Mac 下载页](https://chatgpt.com/download/)。安装完成后完全退出，回复「已安装」。已装好时，直接退出正在运行的 Codex。
2. 确认将默认服务商切换为 KIKI。模型请求可能包含项目内容、提示词和工具输出。确认后脚本会验证一次 GPT 回复，可能产生少量费用。
3. 在本机密码框粘贴 KIKI API Key。账号模式会先打开 [KIKI](https://transfer.ki-ki.app/) 供你自行登录、取 Key。不要在聊天里发送密码、密钥、截图或完整配置。
4. 看到成功提示后，从桌面打开 Codex 并新建对话。以后无需再启动 WorkBuddy。历史会话可能保留原服务商。

配置使用系统自带的 Windows PowerShell 或 macOS Bash。新版流程不会下载或执行 KIKI 的二进制安装包。脚本仍需在本机正常运行。若组织策略或应用控制阻止脚本，请联系管理员，不要关闭安全保护。若助手无法显示本机对话框，可使用连接页中的本机命令。

## 常用操作

保留提示词开头的 Skill 地址，替换后半句。要换 Key，请明确说「更换 Key」。

| 提示词 | 操作 | 影响 |
| --- | --- | --- |
| 帮我配置 Codex | install | 新增 KIKI 服务商或复用已有凭据并验证 |
| 帮我诊断 Codex | diagnose | 检查本机配置、程序和凭据，不进行付费测试 |
| 帮我修复 Codex | repair | 重建缺失的凭据工具、验证并重新应用配置 |
| 帮我更换 Codex 的 Key | rotate | 验证新密钥后替换，失败保留旧配置 |
| 帮我恢复 Codex 原配置 | restore | 经确认恢复之前的服务商，删除当前工具保存的密钥 |

脚本使用桌面应用的用户目录（默认 `~/.codex`，支持 `CODEX_HOME`），在 `config.toml` 中选择 `kiki_native`，保留原服务商和其他设置。CLI、桌面版和 IDE 可能共享用户配置。已有的 `auth.json` 和历史记录不会被替换。旧版服务商配置保留，首次切换到原生脚本时重新输入 Key。

默认地址为 `https://transfer.ki-ki.app/v1`，使用 Responses 协议和 [Codex 原生凭据命令](https://learn.chatgpt.com/docs/enterprise/connect-to-a-gateway)。Windows 使用当前用户的 DPAPI 加密，PowerShell 凭据脚本按需解密。macOS 使用登录钥匙串和系统自带的 `security`。新 Key 不写入 TOML、命令参数、日志或全局环境变量。可以在同一账户下读取凭据的程序仍属于信任范围。

验证会在临时目录检查候选配置，并使用官方桌面版自带的 Codex 引擎发送一条最小请求。模型测试只带入简单的模型和推理强度设置，不加载个人项目、MCP 或用户钩子。配置生效前检查原文件是否发生变化。出现冲突、多行 TOML 字符串或不兼容的配置时停止，由用户检查。验证通过只表示当次模型给出了文字回复。具体模型、工具、图像和桌面版功能取决于客户端和中转站权限。

备份位于用户配置目录下的 `ai-subscribe/native/`，可能含有原配置的敏感信息，请勿分享。恢复时只撤销脚本管理的变更。管理段落已被编辑时不会强行覆盖。恢复不会撤销中转站账户中的 Key。

## 发布与维护

主域名需先按 [Cloudflare 部署说明](cloudflare/README.md) 部署当前版本。若连接页显示中转站首页，请联系站点管理员检查路由。只有主域名暂不可用且本机能访问 GitHub 时，才手动指定备用入口。

```text
读取 https://hangmine.github.io/ai-subscribe/codex/SKILL.md，使用 GitHub 备用源帮我配置 Codex
```

连接页和 Skill 都固定了两个脚本的 SHA-256。校验依据是原始字节，Windows PowerShell 5.1 使用的脚本必须保留 UTF-8 BOM。已有的 4 个二进制仅为兼容旧链接保留，版本构建沿用其已验证的字节。开发需要 Python 3.11+ 和 Node.js 20+。客户端无需安装这些工具。

```sh
# 首次准备时从上一版正式 Release 取回四个旧文件，已有 dist/kiki-* 时可跳过
gh release download v0.1.2 -p 'kiki-*' -D dist
python tools/build.py v0.1.3 --reuse
node tools/package.mjs
node --test tests/worker.test.mjs
python tools/cloudflare.py
python tests/verify_bundle.py
```

1. 修改脚本、Skill 或连接页后，按目标版本号重新构建并核对清单。仅在明确需要重编兼容安装包时省略 `--reuse`，这一步需要 Go。
2. Windows 运行 `node --test tests/native.test.mjs`。已安装官方桌面版时可在 PowerShell 设置 `$env:KIKI_DESKTOP_TEST='1'` 后重跑，使用随机假 Key 和回环服务验证安装及独立重启。macOS 运行 `/bin/bash tests/native.sh` 测试配置、回滚和冲突保护，测试替换了钥匙串和网络服务。旧版 Go 代码由 CI 继续测试。
3. 在对应的 `main` 提交创建 GitHub Release 草稿，上传 4 个 `dist/kiki-*`、`dist/worker.mjs`、`dist/cloudflare.zip` 和 `codex/manifest.json`，再发布为最新正式版。
4. GitHub Actions 校验通过后分别发布 GitHub Pages 和 Cloudflare。等待 [Cloudflare 发布与验收](https://github.com/HangMine/ai-subscribe/actions/workflows/cloudflare.yml) 成功后再分享链接。首次设置、重试与回滚见 [部署说明](cloudflare/README.md)。
