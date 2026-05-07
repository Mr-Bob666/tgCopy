# 头哥copy

头哥copy 是适配头歌/educoder 官网和校园内网的浏览器插件，用来解除代码编辑器里的复制、粘贴、右键和文本选择限制。

## 功能

- 在校园内网页面自动把 `data.educoder.net` / `www.educoder.net` 的接口请求改到当前内网域名。
- 在官网 `https://www.educoder.net/` 保留官方接口，不做内网重定向。
- 解除常见的复制、粘贴、右键、文本选择限制。
- 适配 Monaco 编辑器粘贴，尽量绕过页面对 `Ctrl+V` 和 `paste` 的拦截。

## 安装

1. 打开 Chrome 或 Edge 的扩展管理页。
   - Chrome: `chrome://extensions/`
   - Edge: `edge://extensions/`
2. 打开“开发者模式”。
3. 选择“加载已解压的扩展程序”。
4. 选择本仓库的 `extension` 目录。
5. 刷新头歌/educoder 页面。

## 适配范围

插件会在这些页面注入：

- `http://*/tasks/*`
- `https://*/tasks/*`
- `http://*/classrooms/*`
- `https://*/classrooms/*`
- `https://www.educoder.net/*`

如果学校内网不是 `/tasks/*` 或 `/classrooms/*` 路径，需要在 `extension/manifest.json` 的 `content_scripts.matches` 中补上对应路径。

## 说明

本仓库只包含浏览器插件源码，不包含导出的内网页面 HTML、第三方油猴脚本和打包产物。
