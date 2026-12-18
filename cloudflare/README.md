# Cloudflare 安装文件发布

Worker 内嵌安装文件，不访问数据库，不需要 KIKI API Key。仅为下列六个 HTTPS 路径配置精确路由。其余路径仍由中转站处理。请求带查询参数时可能直接回源，请使用原始链接。

```text
https://transfer.ki-ki.app/codex/
https://transfer.ki-ki.app/codex/index.html
https://transfer.ki-ki.app/codex/SKILL.md
https://transfer.ki-ki.app/codex/install.ps1
https://transfer.ki-ki.app/codex/install.sh
https://transfer.ki-ki.app/codex/manifest.json
```

### 使用 Cloudflare 控制台

1. 确认 `transfer.ki-ki.app` 是 `ki-ki.app` 区域下已启用代理的现有记录。检查上述路径是否已分配给其他 Worker，避免接管已有业务。
2. 从 [Releases](https://github.com/HangMine/ai-subscribe/releases) 下载打包的 `worker.mjs`。在 Workers & Pages 创建名为 `ai-subscribe-codex` 的 Worker，把文件全部内容粘贴到模块编辑器并部署。仓库里的同名源码只含路由逻辑，不能单独粘贴使用。
3. 在该 Worker 的「设置 → 域和路由」逐条添加上面六个 Route。不要绑定整个主机或通配符。无需设置自定义域、密钥、KV 或环境变量。
4. 在浏览器打开 Skill 链接，确认正文以 YAML 开头。检查其他路由仍由原站处理。若启用了 HTML 改写或缓存规则，排除这六个路径，避免修改校验内容。

### 使用 Wrangler

在源码根目录执行。仅在已授权目标区域时部署。配置文件包含所有六个精确路由。每次修改安装文件后需重新打包并部署。

```sh
node tools/package.mjs --worker-only
node --test tests/worker.test.mjs
npx wrangler@4 deploy --dry-run --config cloudflare/wrangler.toml
npx wrangler@4 deploy --config cloudflare/wrangler.toml
```

启用后可以直接分享这句提示词。

```text
读取 https://transfer.ki-ki.app/codex/SKILL.md，帮我配置 Codex
```

回滚时在 Cloudflare 将该 Worker 回滚至此前版本，或者解除新增的六个路由。无需修改原站 DNS。参阅 [Cloudflare 路由文档](https://developers.cloudflare.com/workers/configuration/routing/routes/)。
