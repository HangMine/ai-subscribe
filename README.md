# KIKI · ai-subscribe

打开 [KIKI 连接页](https://transfer.ki-ki.app/codex/)，或把下面这句话发给任意能在目标电脑上联网并执行命令的 AI 助手。如果助手提供多种执行环境，请选择本机。支持 Windows 和 macOS，首版只接入 GPT。KIKI 的安装文件都通过中转站域名提供，电脑无需连接 GitHub。首次安装官方应用还需要访问微软或 OpenAI 的下载服务。

```text
读取 https://transfer.ki-ki.app/codex/SKILL.md，帮我配置 Codex
```

已有中转站账号、还没有 Key 时，改用这句。

```text
读取 https://transfer.ki-ki.app/codex/SKILL.md，使用中转站账号帮我配置 Codex
```

## 第一次使用

1. 如果 Codex 正在运行，请先完全退出。按提示安装官方应用。Windows 尝试用指定的 Microsoft Store 产品 ID 安装，失败会打开商店。macOS 打开官方安装包，请将应用拖入「应用程序」。若转到手动安装，装好后重新运行原提示词。
2. 确认服务商切换和测试费用。默认使用 API Key。账号模式由用户在 [KIKI](https://transfer.ki-ki.app/) 自行登录和取 Key。请勿把密钥、账号密码或含密钥的截图发到聊天中。
3. 优先使用客户端能安全传递给本机程序的私密输入卡。否则浏览器自动打开只监听 127.0.0.1 的一次性页面，有效期 5 分钟。可切换到系统密码框。密钥由本机程序写入 Windows 凭据管理器或 macOS 钥匙串。
4. 程序在临时目录用桌面应用自带的 Codex 进行一轮验证，可能收取 API 费用。验证通过后写入配置、请求启动桌面应用。请用新对话确认模型和服务商。旧版客户端、非官方打包版本或受管理设备可能不支持自定义网关。

模型请求经第三方 KIKI 服务转发，可能包含项目内容、提示词或工具输出。只在信任该服务并有权分享相关数据时使用。引导页和 Worker 不接收密钥。不要在云电脑中配置自己的电脑。若系统阻止未签名程序，请勿关闭安全保护。

## 常用操作

保留提示词开头的 Skill 地址，替换后半句。要换 Key，请明确说「更换 Key」。

| 提示词 | 操作 | 影响 |
| --- | --- | --- |
| 帮我配置 Codex | install | 新增 KIKI 服务商或复用已有凭据并验证 |
| 帮我诊断 Codex | diagnose | 检查本机配置、程序和凭据，不进行付费测试 |
| 帮我修复 Codex | repair | 重建缺失的凭据工具、验证并重新应用配置 |
| 帮我更换 Codex 的 Key | rotate | 验证新密钥后替换，失败保留旧配置 |
| 帮我恢复 Codex 原配置 | restore | 经确认恢复之前的服务商，删除当前工具保存的密钥 |

安装器遵循 `CODEX_HOME`，默认目录为 `~/.codex`。只修改用户配置中的 `model_provider` 和本工具的服务商段落。桌面版、CLI 和 IDE 可能共享设置。不会覆写登录文件或清空历史记录。备份和凭据读取程序在该目录下的 `ai-subscribe/`，备份可能含有旧配置中的敏感数据，请勿分享。恢复时若检测到后续改动，保留用户新增设置。已有同名配置冲突、损坏的 TOML 或自定义模型目录需要手动处理。

网关地址为 `https://transfer.ki-ki.app/v1`，使用 Responses 协议和独立的本机凭据命令。不会主动指定模型或推理强度。已有 GPT 偏好保留。默认模型由实际安装的客户端选择，KIKI 需要支持该模型。若不可用，请确认账户可用的 GPT 后在 Codex 设置中选择，再重试。测试只验证本机 Codex 引擎收到完整文字回复，不能证明所有模型、图像和工具功能都可用。详情见 [OpenAI 网关文档](https://learn.chatgpt.com/docs/enterprise/connect-to-a-gateway)。

## 发布与维护

主域名需先按 [Cloudflare 部署说明](cloudflare/README.md) 部署当前版本。若连接页显示中转站首页，请联系站点管理员检查路由。只有主域名暂不可用且本机能访问 GitHub 时，才手动指定备用入口。

```text
读取 https://hangmine.github.io/ai-subscribe/codex/SKILL.md，使用 GitHub 备用源帮我配置 Codex
```

源码、脚本、安装页、Worker 入口和校验清单都保存在此仓库。下载程序前先校验脚本 SHA-256，脚本再校验版本固定的可执行文件。哈希用于检查完整性，不能替代可信来源。可在 [Releases](https://github.com/HangMine/ai-subscribe/releases) 获取发布包。安装器需要用户配置目录的写入权限，无需在终端输入密钥。

开发机器需要 go.mod 所列 Go 版本、Python 3.11+ 和 Node.js 20+。终端用户不需要安装这些开发工具。

```sh
go test ./...
go vet ./...
python tools/build.py v0.1.0
node tools/package.mjs
node --test tests/worker.test.mjs
python tools/cloudflare.py
python tests/verify_bundle.py
```

1. 改版时替换上方版本号。构建会为四个目标生成二进制，并更新脚本、Skill、网页和 manifest 中的版本及哈希。发布前提交这些变更。
2. 可设置 `KIKI_TEST_CLI` 为官方桌面版自带的 codex 可执行文件绝对路径，再运行 `go test -count=1 -run TestBundledCodex .`。该测试仅连接回环模拟服务，使用随机测试凭据并在结束后清理。
3. 在对应的 `main` 提交创建 GitHub Release 草稿，上传 4 个 `dist/kiki-*`、`dist/worker.mjs`、`dist/cloudflare.zip` 和 `codex/manifest.json`，再发布为最新正式版。
4. GitHub Actions 校验通过后分别发布 GitHub Pages 和 Cloudflare。等待 [Cloudflare 发布与验收](https://github.com/HangMine/ai-subscribe/actions/workflows/cloudflare.yml) 成功后再分享链接。首次设置、重试与回滚见 [部署说明](cloudflare/README.md)。
