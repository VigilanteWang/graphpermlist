# Microsoft Graph Permissions Explorer

Microsoft Graph Permissions Explorer 是一个全球商业云只读权限目录。默认使用[三资源清单](data/commercial/catalog-resources.json)和随仓库提供的脱敏 permission 源文件，覆盖 Microsoft Graph、Power BI Service 和 SharePoint Online。目录收录 Application 和 Delegated definitions，另行统计 RSC。

独立网站使用 Vite，SharePoint 使用一套 SPFx solution、Web Part 和 `.sppkg`。两个宿主通过 `CatalogClient` 共用 Fluent UI v9 界面，可从 HTTP API 或已校验的 JSON 快照读取目录。

## 快速安装和运行

两种模式都用 **Node.js 22.16.0、npm 10.9.2**。先在仓库根目录安装依赖并编译共享包。

```sh
npm ci
npm run build:shared
```

任选一种数据来源。两种模式默认都使用网站端口 `5173`，切换前请停止当前 Vite 进程。

省略审批 CSV 时，三项审批在页面上显示为 **N/A**。可设置 `PERMISSIONS_APPROVALS_CSV`，在导入 SQLite 或导出 JSON 时补充 Data Protection、Security 和 Service Owner 审批要求，也可显式选用模拟示例。 [CSV 格式与示例](data/README.md#permission-approvals-csv)

### API 模式（默认）

网站通过 NestJS HTTP API 查询 SQLite 目录。启动 API 前，先编译代码、迁移数据库并导入数据。

```sh
npm run build:api
npm run db:migrate
npm run import:data
npm run start:api
```

保持 API 运行，在另一个终端的仓库根目录执行 `npm run dev:web`。打开[网站](http://localhost:5173)。可访问 [API 健康检查](http://localhost:3000/api/v1/health)确认后端已启动。端口、CORS、SQLite 路径和自定义数据见[目录操作手册](docs/catalog-operations.md#local-setup)。

### JSON 模式

网站直接读取静态快照。执行上面的 `npm run build:shared` 后，生成并校验 schema 6 快照，再以 `vscode-json` 模式启动 Vite。修改 ETL 或目录读取源码后，先重新执行 `npm run build:catalog-core`。

```sh
npm run export:json
npm run verify:json
VITE_CATALOG_SOURCE=json VITE_API_BASE_URL= VITE_CATALOG_MANIFEST_PATH=/current.json \
  npm run dev -w @graph/web -- --mode vscode-json
```

打开[网站](http://localhost:5173)。Vite 从 `release/permissions/catalog/` 提供 `/current.json` 和对应的快照。生产网站的静态文件路径与放置方式见[宿主配置手册](docs/catalog-hosts.md#手动构建)。

两种模式的 Home 均按 resource 展示名称、简介和计数。Microsoft Graph 先选择 category 再浏览 family，Power BI Service 和 SharePoint Online 直接按 family 浏览。进入目录可搜索、按 permission 类型筛选、显示禁用项，并打开同名 permission 的完整 definitions。JSON 模式可在 Home 使用 **Refresh snapshot** 更新数据。

## 本地验证

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

`npm run build` 生成 `apps/web/dist/` 和 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`，并检查 React 依赖和 SPFx 包边界。浏览器测试的前置条件和独立端口见[本地验证步骤](docs/catalog-operations.md#local-verification)。

## 项目文档

| 主题                               | 入口                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------ |
| 数据来源、摘要与分类配置           | [数据说明](data/README.md)                                               |
| SQLite 迁移与导入、JSON 发布与校验 | [目录操作手册](docs/catalog-operations.md)                               |
| 网站和 SharePoint 选源、部署与回退 | [宿主配置手册](docs/catalog-hosts.md)                                    |
| HTTP 查询路由与结果说明            | [API README](apps/api/README.md)                                         |
| 共享 UI 结构与交互开发             | [共享 UI README](common/ui/README.md)                                    |
| ETL 流程与产物                     | [ETL README](catalog/etl/src/README.md)                                  |
| 读取和校验 permission 源文件       | [Extract README](catalog/etl/src/extract/README.md)                      |
| 建模与分类                         | [Transform README](catalog/etl/src/transform/README.md)                  |
| 审批匹配过程与中间数据             | [审批匹配示例](catalog/etl/src/transform/guides/permission-approvals.md) |
| 读取和校验目录发布物               | [Publication Reader README](catalog/publication-reader/README.md)        |
