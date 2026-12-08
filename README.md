# Microsoft Graph Permissions Explorer

Microsoft Graph Permissions Explorer 是一个全球云只读权限目录。默认使用[三资源清单](data/commercial/catalog-resources.json)和随仓库提供的脱敏快照，覆盖 Microsoft Graph、Power BI Service 和 SharePoint Online。浏览器可通过 HTTP API 或已校验的 JSON 快照查询同一目录。

独立网站使用 Vite，SharePoint 使用一套 SPFx solution、Web Part 和 `.sppkg`。两个宿主通过 `CatalogClient` 共用 Fluent UI v9 界面。API 使用 NestJS、TypeORM 和本地 SQLite。

## 快速安装和运行

使用 **Node.js 22.16.0、npm 10.9.2**，从仓库根目录执行：

```sh
npm ci
npm run build:shared
npm run build:api
npm run db:migrate
npm run import:data
```

在两个终端分别执行 `npm run start:api` 和 `npm run dev:web`。打开 [网站](http://localhost:5173) 或 [API 健康检查](http://localhost:3000/api/v1/health)。默认使用 API 模式。Home 按 resource 列出来源及计数，Microsoft Graph 经 category 浏览 family，Power BI 和 SharePoint 直接浏览 family。

需调整端口、CORS、SQLite 路径或 API 地址时，参见[目录操作](docs/catalog-operations.md)和[宿主配置](docs/catalog-hosts.md)。

## 离线生成 JSON 目录

```sh
npm run export:json
npm run verify:json -- --output ./release/permissions/catalog
```

默认生成 schema 3 的快照和 `current.json`，并在上一级生成 SharePoint 选源文件 `source.json`。自定义资源、显式输出目录、发布和回退见[数据准备](data/README.md)与[离线发布](docs/catalog-operations.md#offline-json-publication)。

## 本地验证与交付状态

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

`build` 生成 `apps/web/dist/` 和 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`，包含 SPFx 的 React 与包边界检查。不同端口、VS Code、生产网站选源及 SPFx 升级见[宿主手册](docs/catalog-hosts.md)。验证范围和真实 SharePoint 待验项见[当前验收清单](docs/verification/spfx-json-4-human-review.md)。

## 项目文档

| 主题 | 入口 |
| --- | --- |
| 输入来源、摘要和自定义 resource | [数据说明](data/README.md) |
| HTTP 路由和字段 | [API 契约](docs/api-contract.md) |
| 分类优先级与边界 | [分类依据](docs/classification.md) |
| 共享 UI 结构与交互验收 | [UI 开发](docs/ui-development.md) |
| V1 验收历史和阶段交接 | [实施计划](docs/implementation-plan.md) |
| SharePoint JSON 增量 | [当前阶段、验证和交接](docs/sharepoint-json-plan.md) |
