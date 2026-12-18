# kiki AI · Tokyo V8.2

[设计稿与模拟店铺](https://hangmine.github.io/ai-subscribe/design/) · [复制脚本或下载源码](https://hangmine.github.io/ai-subscribe/36ovai.com/)

这里提供 36ovai.com 分站使用的 Tokyo 前端装修脚本。商品数据、账号、查单和收银台由平台提供。设计稿使用虚构订单，无法发起真实交易。

- `tokyo.js` 是完整发布文件，粘贴到 Tokyo 主题的自定义脚本栏即可。修改前请备份当前配置。
- `source/` 包含生产源码、样式、图标、构建脚本和依赖锁文件。开发时修改这里的文件。演示数据和平台管理信息不属于生产源码。
- `index.html`、`page.css` 和 `page.js` 用于 GitHub Pages 的代码下载页。页面只读取并校验发布脚本。

## 复现

使用 Node.js 22 或更新版本，进入 `source` 目录后运行以下命令。

```sh
npm ci --ignore-scripts
npm run check
```

构建输出位于 `source/dist`。当前 `tokyo.js` 的 SHA-256 为 `063fc34b7e5c545a391334884f197c8e08b515248c626c7fd932da5cfcf73541`。
