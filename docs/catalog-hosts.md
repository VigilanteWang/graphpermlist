# 网站与 SharePoint 的目录配置

两个宿主使用同一个 ExplorerShell。发布网站时通过 Vite 变量选源，SharePoint 页面编辑者通过每个 Web Part 的属性选择配置文件。浏览者使用同一套 Home、resource、family、筛选和详情界面。

导航页脚读取仓库根目录 `.env` 中的 `PERMISSIONS_OUTPUT_NAME`，启动命令继承的同名环境变量优先。例如设置 `PERMISSIONS_OUTPUT_NAME=21v` 后，页脚显示 `Standalone website · 21v · Read-only` 或 `SharePoint Web Part · 21v · Read-only`。值为空时省略这一段。该值是构建标签，切换实际来源或由 `prepare:data` 生成带 `-2` 后缀的目录后仍使用原值。修改标签后重启 Vite 开发服务器，或重新构建网站及 SPFx 包。

## 独立网站

### VS Code 本地运行和调试

在 VS Code 打开仓库根目录，按 `.nvmrc` 使用 Node 并执行一次 `npm ci`。从命令面板选择 **Tasks: Run Task**，再选择 **Rebuild Catalog**。任务执行完后自动退出，终端保留输出。两个 Web 配置从 **运行和调试** 按 **F5** 启动，在 Vite 就绪后打开 Chrome 调试会话。

| 配置 | 执行顺序与预期结果 |
| --- | --- |
| **Rebuild Catalog** | 运行 `export:json` 编译目录代码并发布已校验的快照，再编译 API、执行 `db:migrate` 和 `import:data`。预期得到 `var/vscode-catalog.sqlite` 和 `release/permissions/catalog/current.json` 指向的快照。已有调试数据库会应用待执行的 migration。结构变动时先编写并注册对应的 migration。 |
| **Web Dev - API** | 编译共享包、API 和 API 模式的网站，启动 NestJS，待 API 开始监听后启动 Vite。预期在 `http://127.0.0.1:5173/` 浏览目录，Network 面板显示对 `http://127.0.0.1:3000/api/v1/resources` 的请求。 |
| **Web Dev - JSON** | 编译共享包和 JSON 模式的网站，然后启动 Vite。预期在 `http://127.0.0.1:5173/` 浏览目录，Network 面板显示同源 `/current.json` 和版本化快照请求。两个文件都由 Vite 从 `release/permissions/catalog/` 提供，此模式只启动 Vite 和 Chrome。 |

首次启动 Web 或更新数据模型、输入数据后，先运行 **Rebuild Catalog**。SQLite 导入和 JSON 导出都读取根目录 `.env` 中的 `PERMISSIONS_CONFIG`，默认清单为 `data/commercial/catalog-resources.json`。VS Code 继承的同名环境变量优先。运行 `npm run prepare:data` 生成自定义清单后，任务会读取更新后的本地配置。

两种 Web Dev 模式共用端口 `5173`。切换模式前，先停止当前调试会话。

### 手动构建

安装依赖并从仓库根目录执行 `npm run build:shared`。默认 API 模式沿用 `VITE_API_BASE_URL`，缺省连接 `http://localhost:3000/api/v1`。同源反向代理可以设置 `VITE_API_BASE_URL=/api/v1`。跨源生产 API 使用浏览器信任的 HTTPS 地址，API 的 `CORS_ORIGINS` 允许网站的准确 origin。运行 API 的步骤见[目录操作手册](catalog-operations.md#local-setup)。

```sh
VITE_CATALOG_SOURCE=api VITE_CATALOG_MANIFEST_PATH= VITE_API_BASE_URL=https://api.example.com/api/v1 npm run build:web
```

JSON 网站由静态服务器直接提供 HTML、JS 与发布文件。先[生成并校验默认发布目录](catalog-operations.md#offline-json-publication)，再构建网站。示例将 `VITE_API_BASE_URL` 置空以覆盖本地环境文件中的 API 地址。将验证过的指针及其引用的快照复制到构建后的输出目录，或由静态服务器单独挂载。

```sh
VITE_CATALOG_SOURCE=json VITE_API_BASE_URL= VITE_CATALOG_MANIFEST_PATH=/catalog/current.json npm run build:web
mkdir -p apps/web/dist/catalog
snapshot_name=$(node -p 'require("./release/permissions/catalog/current.json").snapshot')
cp ./release/permissions/catalog/current.json "./release/permissions/catalog/$snapshot_name" apps/web/dist/catalog/
```

从同一 HTTPS origin 提供 `apps/web/dist/`。本机验收也可使用 HTTP loopback。以实际页面 URL 所在目录解析相对 manifest 路径，以网站根目录解析以单个 `/` 开头的路径。支持普通空格和 Unicode，直接填写文件名。未知模式、混用地址、JSON 模式缺少 manifest 等错误会显示在页面。变量随构建写入 JS，变更后重新构建并发布网站。仅更新同一路径的 JSON 发布物时可直接刷新快照。

## SharePoint 的安装与升级

`npm run build` 生成一份 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`。当前 [solution 配置](../apps/spfx/config/package-solution.json)为 `1.3.0.0`，[Web Part 包配置](../apps/spfx/package.json)为 `0.2.0`。升级前从待安装包内的 `AppManifest.xml` 核对 solution ID 和版本，从包内的 `WebPart_*.xml` 核对组件 ID 和版本，并与租户已装 solution 版本对照。

在获授权的环境中，管理员在已有 App Catalog 更新同名 solution，按站点安装方式完成应用更新。现有页面保留 Web Part 和已保存的 `apiBaseUrl`，API 响应兼容性见[升级和回退顺序](#api-客户端与服务端的升级和回退)。新建或编辑页面时，添加 **Graph Permissions Explorer**，可按实例填写不同属性。

| 属性 | 用法 |
| --- | --- |
| `catalogConfigPath` | 留空时使用已有的 `apiBaseUrl`。填写时由外置 JSON 文件决定来源。读取或校验失败时显示错误，可用 **Retry configuration** 重读。 |
| `apiBaseUrl` | 旧实例保存的完整 API 基址，含 `/api/v1`。部署使用 HTTPS。旧的本机开发配置支持 HTTP loopback。 |

例如在当前 web 的文档库保存 `Shared Documents/permissions/source.json`，将该路径填入 **Catalog configuration path**。解析起点是当前 web 的 `pageContext.web.absoluteUrl`，页面位于 SitePages 或子文件夹均可。也可显式填写同源 server-relative 路径，如 `/sites/reference/Shared Documents/permissions/source.json`，读者需要目标库的读取权限。请使用文件路径和原始空格。分享链接、绝对 URL、双斜线、反斜线、预编码字符、查询、fragment 和 dot segment 会被拒绝。

配置文件为 UTF-8 JSON 对象，最多 64 KiB。每个模式只接受示例中的两个字段。API 配置示例：

```json
{ "source": "api", "apiBaseUrl": "https://api.example.com/api/v1" }
```

API 分支使用现有 HTTP client，省略凭据。API 须可从读者浏览器访问，TLS 证书受信任，并允许 SharePoint 页面准确的 origin。详见[本地 HTTPS API 操作](ui-development.md#spfx-configuration-and-local-https-api)。

默认[离线发布](catalog-operations.md#offline-json-publication)生成 `release/permissions/source.json`，内容如下。文件也可命名为 `catalog-config.json` 等，请在 Web Part 属性中填写实际路径。首次发布时，在文档库保留配置与快照的相对目录结构，按[发布和读回校验步骤](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)上传。

```json
{ "source": "json", "manifestPath": "catalog/current.json" }
```

此例先在配置所在目录下读取 `catalog/current.json`，再在同一 `catalog/` 目录读取 manifest 指定的版本化快照。两个文件须满足 [schema 3 发布契约](catalog-operations.md#offline-json-publication)。JSON 分支只访问 SharePoint 文件，NestJS 和 SQLite 可以停止。文件读取使用 SPHttpClient 和当前用户的 SharePoint 会话，拒绝重定向。配置文件的读取者还需能读取相应的 manifest 和快照。限制配置文件写入权限，配置的发布者可以改变所有引用该文件的实例。

### 单部件应用页

包安装到站点后，可以在现代页面中通过 **New** → **Page** 的应用选项选择 **Graph Permissions Explorer**。应用页只托管一个 Web Part，布局和 Web Part 属性在浏览器中锁定。直接创建时会使用 manifest 的默认属性，其中 `apiBaseUrl` 指向本机开发地址。[Microsoft Learn](https://learn.microsoft.com/en-us/sharepoint/dev/spfx/web-parts/single-part-app-pages?tabs=pnpposh)

要使用站点的 API 或 JSON 源，先创建普通现代页面，只添加一个 **Graph Permissions Explorer**。在属性面板设置 `catalogConfigPath` 或 `apiBaseUrl`，保存并确认目录可用。然后用有页面编辑和发布权限的账号及获授权的 Entra 应用连接站点，通过 PnP PowerShell 转换并发布页面。

```powershell
Connect-PnPOnline -Url "https://contoso.sharepoint.com/sites/reference" -Interactive -ClientId "<client-id>"
Set-PnPPage -Identity "PermissionsExplorer.aspx" -LayoutType SingleWebPartAppPage -Publish
```

将示例中的站点 URL、应用 ID 和页面文件名替换为实际值。重新打开页面，确认目录仍从已配置的源加载，并能搜索和打开详情。若要编辑 Web Part 属性，可用 `Set-PnPPage` 将布局改回 `Article` 后再在浏览器中编辑。[PnP PowerShell 页面命令](https://pnp.github.io/powershell/cmdlets/Set-PnPPage.html)

## 更新与回退

| 操作 | 生效时机与验证 |
| --- | --- |
| 更换来源或 API 地址 | 保存并保留原配置文件副本，写入已校验的新配置，再重载页面。配置重试按钮 **Retry configuration** 会重读配置。配置错误、权限拒绝、文件缺失或登录页会显示错误。 |
| 回退配置 | 将原配置内容恢复到同一路径，或把单个实例的属性改回原配置路径，然后重载。要恢复旧实例的 API 设置，清空该实例的 `catalogConfigPath`。 |
| 发布或回退快照 | 按[发布和读回校验步骤](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)更新指针。已打开的页面继续查询本次会话已校验的快照，直到成功刷新。跨 schema 版本回退时，配对恢复原 reader、manifest 和对应的版本化快照。 |
| 刷新快照 | JSON 首页的 **Refresh snapshot** 重读 manifest 和快照，失败时显示错误并保留上次验证成功的目录。首次加载失败时用 **Retry**。在来源详情核对生成时间和输入文件摘要，在 `current.json` 核对快照摘要。 |

配置、manifest 和快照都使用 `no-store` 读取。普通查询和 family 浏览复用当前快照。不同实例各自持有 client、React root 和请求状态。solution 更新应用于使用该包的实例。配置和版本指针分别影响引用它们的实例。参见[阶段验收清单](verification/spfx-json-4-human-review.md)。

### API 客户端与服务端的升级和回退

旧 HTTP client 可能因新版 definition 省去 `adminConsentRule` 而拒绝详情。隔离环境已复现 `Mail.Read` 的这一拒绝及反方向通过。混合版本的五个目录路由、部署网站和真实 SharePoint 页面仍需核对。[抽查实测](sharepoint-json-plan.md#api-and-client-compatibility)

1. 升级前，在隔离环境使用相同输入，分别让待发布网站和待安装 Web Part 的新 HTTP client 连接旧、新 API。检查[五个目录路由](catalog-operations.md#read-only-api-examples)的浏览和搜索行为，尤其是筛选后的 definitions、完整详情、GUID 与 consent。保留原网站构建、原 API、配置、SQLite 备份及经租户确认可用的 SPFx 回退包。
2. 两种宿主均验证新 client 可连接旧 API 后，先更新网站和 Web Part，确认现有实例的选源和属性正常，并让打开的旧页面重新加载。确认新 API 只接收已升级的 client 后，再切换 API 并重复检查。若无法完成混合版本验证或控制仍在使用的旧 client，请在同一切换窗口更新配对版本，或使用独立旧 API 地址承接旧 client。
3. 回退时，先确认新 client 对回退 API 的五个路由仍通过。先恢复旧 API 和它可用的 SQLite，再恢复旧网站和 Web Part。恢复后的旧 client 必须使用旧 API。无法确认混合版本兼容时，按配对版本恢复两个宿主和服务端。
