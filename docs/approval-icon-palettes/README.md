# 审批图标配色

用浏览器打开本地的 [index.html](index.html)，即可离线比较 10 组、100 套审批图标配色。无需安装依赖或启动服务。单独分享时请复制整个目录。GitHub 文件页面只展示源码。

## 挑选方案

1. 点击顶部风格，或用「查看全部」浏览 100 套方案。可筛选 23 套纯色或 77 套双色。
2. 点击一行，在底部查看 24px 的三项全 Yes 和分别只有一项 Yes 的效果。No 始终使用 Regular 原色。
3. 点击 ☆ 收藏候选，再点「收藏」跨组比较。收藏保存在当前浏览器，移动文件或切换浏览器后可能无法沿用。浏览器禁止本地存储时，收藏仅在当前页面有效。
4. 点击「复制 HEX」取得固定编号及配色。若浏览器拒绝复制，可手动复制选中的文本。

每项上方是填充色，下方是轮廓色。双色将 Regular 叠在 Filled 上，纯色仅绘制 Filled。产品当前使用 H05「蓝调时刻」。应用配色时请更新[产品审批配置](../../common/ui/src/permissions/PermissionGrid/approvals.ts)并重新构建宿主。

## 维护

- [palettes.js](palettes.js) 保存固定编号、名称和六个 HEX 值，按 DP、Security、Owner 的顺序各放一对填充色和轮廓色。请保留已有编号，收藏按编号关联。设计师和工作室仅为配色灵感来源。
- [icons.js](icons.js) 保存 [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) 的 DocumentLock、Shield 和 PeopleCommunity 的 Filled / Regular 路径，取自 `@fluentui/react-icons` 2.0.345，使用 [MIT 许可](Fluent-Icons-LICENSE)。
- [app.js](app.js) 处理图标叠加、过滤、收藏和复制。[styles.css](styles.css) 控制大图、实际尺寸和窄屏布局。页面使用普通脚本，可从本地文件直接加载。
