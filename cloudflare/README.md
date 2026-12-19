# Cloudflare 安装文件发布

连接页、提示词、Skill、系统原生脚本和 4 个旧版兼容文件全部使用 `transfer.ki-ki.app`。新用户只下载对应系统的脚本，4 个二进制文件仅保留给旧链接。用户端默认不连 GitHub。推荐部署完整的 `cloudflare.zip`，所有文件都在 Cloudflare 托管。仅为下列 10 个 HTTPS 路径配置精确路由，其余路径仍由中转站处理。请求带查询参数时可能直接回源，请使用原始链接。

```text
https://transfer.ki-ki.app/codex/
https://transfer.ki-ki.app/codex/index.html
https://transfer.ki-ki.app/codex/SKILL.md
https://transfer.ki-ki.app/codex/install.ps1
https://transfer.ki-ki.app/codex/install.sh
https://transfer.ki-ki.app/codex/manifest.json
https://transfer.ki-ki.app/codex/bin/kiki-windows-amd64.exe
https://transfer.ki-ki.app/codex/bin/kiki-windows-arm64.exe
https://transfer.ki-ki.app/codex/bin/kiki-darwin-amd64
https://transfer.ki-ki.app/codex/bin/kiki-darwin-arm64
```

### 日常发布

发布最新正式版后，`Verify published release` 先校验发布包。成功后 [Publish Codex to Cloudflare](https://github.com/HangMine/ai-subscribe/actions/workflows/cloudflare.yml) 从 `main` 重新校验版本、文件哈希、Worker 和压缩包，再通过 Wrangler 发布新的 Worker 版本及静态资源。路由、DNS 和 GitHub Pages 由各自的配置管理。推送代码、创建草稿和发布预发布版都不会更新 Cloudflare。

发布后自动请求上面 10 个地址，检查状态码、文件类型和 SHA-256，遇到跳转或内容不符会重试，持续失败则标记任务失败。可在仓库根目录运行 `node tests/verify_live.mjs` 复查。验收失败不会自动回滚，需先检查当前线上版本，再决定重试或回滚。

若需重发，在上述工作流选择 **Run workflow** 和 `main`。只会部署与 `main` 清单匹配的最新正式版。认证失败时检查生产环境中的令牌权限和有效期。

### 首次配置

1. 先按下文的完整部署包说明创建 `ai-subscribe-codex`、绑定 `INSTALLERS` 并配置 10 条路由。更改路由时需另行处理。
2. 在 GitHub 的 Settings → Environments 创建 `cloudflare-production`，仅允许 `main` 分支部署。
3. 在 Cloudflare 的 [账户 API 令牌](https://dash.cloudflare.com/?to=/:account/api-tokens) 中选择 Specified Workers，仅授予 `ai-subscribe-codex` 的 Editor 权限。把账户 ID 和专用令牌分别保存为该 GitHub 环境的 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN` 密钥。不要提交密钥或使用本机登录凭据。
4. 从 `main` 手动运行一次工作流，确认部署和线上验收均通过。

### 给 Cloudflare AI 的提示词

下载 [完整部署包](https://github.com/HangMine/ai-subscribe/releases/latest/download/cloudflare.zip)，作为附件提供。首次部署或升级均可用这段话。

```text
在 ki-ki.app 区域部署或更新 ai-subscribe-codex Worker，使用我上传的 cloudflare.zip。
先检查 transfer.ki-ki.app 已开启代理，若已有其他 Worker 占用目标路径请先告知我。
按压缩包中的 wrangler.toml 部署 worker.mjs，并把 installers 目录作为 Workers Static Assets 绑定到 INSTALLERS，启用 run_worker_first。
只绑定配置里的 10 条精确 HTTPS 路由。保留现有 DNS、源站、登录、API 和其他业务路由，不添加任何通配符，不设置自定义域，不需要 API Key。
部署后逐个 GET 验证这 10 条路由。检查连接页的两种提示词都指向 https://transfer.ki-ki.app/codex/SKILL.md，脚本和 4 个安装包均无跳转且 SHA-256 与 manifest.json 一致。确认 INSTALLERS 已绑定，无需回源 GitHub。
如果不能使用附件或没有部署权限，请说明具体缺少的操作，不要报告已上线。
```

### 完整部署包

解压 `cloudflare.zip` 后在解压目录运行。包内已包含配置、脚本和 4 个安装文件，不需要克隆仓库。

```sh
npx wrangler@4 deploy --dry-run
npx wrangler@4 deploy
```

### 仅能粘贴代码时

1. 确认 `transfer.ki-ki.app` 是 `ki-ki.app` 区域下已启用代理的现有记录。检查上述路径是否已分配给其他 Worker，避免接管已有业务。
2. 从 [Releases](https://github.com/HangMine/ai-subscribe/releases) 下载打包的 `worker.mjs`。在 Workers & Pages 创建名为 `ai-subscribe-codex` 的 Worker，把文件全部内容粘贴到模块编辑器并部署。仓库里的同名源码只含路由逻辑，不能单独粘贴使用。
3. 在该 Worker 的「设置 → 域和路由」逐条添加上面 10 个 Route。已有旧版 6 条路由时保留，并补上 4 条安装包路径。不要绑定整个主机或通配符。无需设置自定义域、密钥、KV 或环境变量。
4. 在浏览器打开 Skill 链接，确认正文以 YAML 开头。检查其他路由仍由原站处理。若启用了 HTML 改写或缓存规则，排除这些路径，避免修改校验内容。

没有绑定 INSTALLERS 的单文件版由 Worker 在服务端从 GitHub Pages 取回安装包，校验 SHA-256 后返回文件。不会向用户返回 GitHub 重定向，也不会把客户端请求头或凭据发到镜像。若镜像不可达或版本不一致则返回 502，建议使用完整包。

### 使用 Wrangler

从源码构建时，先按仓库 README 复用旧版兼容文件，重新生成脚本、Skill、引导页的校验清单。然后在源码根目录执行。仅在已授权目标区域时部署。

```sh
node tools/package.mjs
node --test tests/worker.test.mjs
npx wrangler@4 deploy --dry-run --config cloudflare/wrangler.toml
npx wrangler@4 deploy --config cloudflare/wrangler.toml
```

启用后可以直接分享这句提示词。

```text
读取 https://transfer.ki-ki.app/codex/SKILL.md，帮我配置 Codex
```

回滚时在 Cloudflare 将该 Worker 回滚至此前版本，或者解除本次新增的路由。无需修改原站 DNS。参阅 [Cloudflare 路由文档](https://developers.cloudflare.com/workers/configuration/routing/routes/)。
