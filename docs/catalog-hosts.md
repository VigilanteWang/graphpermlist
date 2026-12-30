# 网站与 SharePoint 的目录配置

独立网站和 SharePoint Web Part 共用 `ExplorerShell`。网站通过 Vite 环境变量选源，SharePoint 按 Web Part 实例选源。API 模式读取 NestJS 提供的目录，JSON 模式读取已校验的 schema 6 发布物。

两个宿主在展开的桌面导航栏底部显示 **Updated**，按浏览器本地时区格式化。JSON 模式显示当前快照的生成时间，API 模式显示 SQLite 各 resource 的活动版本中最晚的导入时间。JSON 首页在时间上方提供 **Refresh snapshot**。

在仓库根目录的 `.env` 或进程环境设置 `PERMISSIONS_OUTPUT_NAME`，可在时间下方显示云标签，例如 `Current cloud: 21v`。空值时隐藏。修改后须重启 Vite 开发服务器或重新构建对应宿主。

## API 查询缓存

网站与 Web Part 各自的 API client 在内存中保留最近使用的 32 项查询。完整地址和筛选相同的查询可以复用已校验的成功结果，包括零匹配。有效期从成功起算 5 分钟，命中不续期。错误、取消、尚未导入的响应不缓存。

导入新版后，已打开页面的旧结果可能与新查询来自不同版本，**Updated** 也可能仍显示此前的导入时间。需要立即核对新版时请重新加载页面，确认时间和目标 permission。更换 API 地址创建新的 client。JSON 模式仍复用整份快照，通过 **Refresh snapshot** 读取和校验新版，失败时保留上一版。

## 独立网站

<a name="vs-code-本地运行和调试"></a>

### 1. 在本机运行

命令行用法见 README 的 [API 模式](../README.md#api-模式默认)和 [JSON 模式](../README.md#json-模式)。在 VS Code 中，先在仓库根目录安装依赖，再用 **Tasks: Run Task** 运行 **Rebuild Catalog**。该任务生成 JSON 发布物，并迁移、导入 `var/vscode-catalog.sqlite`，执行完毕后退出。更新清单或输入文件后，再运行一次该任务。

任务完成后，在 **运行和调试** 里选择一种模式并按 **F5**。两种模式均使用 `http://127.0.0.1:5173/`，切换前先结束当前调试会话。

| 调试配置           | 在浏览器 Network 中核对                                                        |
| ------------------ | ------------------------------------------------------------------------------ |
| **Web Dev - API**  | 网站从 `http://127.0.0.1:3000/api/v1/resources` 读取目录。                     |
| **Web Dev - JSON** | Vite 从 `release/permissions/catalog/` 提供同源 `/current.json` 及版本化快照。 |

<a name="手动构建"></a>

### 2. 构建生产网站

安装依赖并执行 `npm run build:shared`。再选一种来源构建网站，两个命令的输出目录都是 `apps/web/dist/`。

**API 模式。** 先按[目录操作手册](catalog-operations.md#local-setup)准备接口。跨源部署须在 API 的 `CORS_ORIGINS` 中允许网站的准确 origin。若由同源反向代理提供 API，可将 `VITE_API_BASE_URL` 设为 `/api/v1`。

```sh
VITE_CATALOG_SOURCE=api VITE_CATALOG_MANIFEST_PATH= \
  VITE_API_BASE_URL=https://api.example.com/api/v1 npm run build:web
```

**JSON 模式。** 先按[数据准备指南](../data/README.md#6-导出并校验-json)生成并校验默认发布物。把指针和它引用的快照放在构建产物的 `catalog/` 下，也可以由静态服务器在同一路径挂载这两个文件。

```sh
VITE_CATALOG_SOURCE=json VITE_API_BASE_URL= \
  VITE_CATALOG_MANIFEST_PATH=/catalog/current.json npm run build:web
mkdir -p apps/web/dist/catalog
snapshot_name=$(node -p 'require("./release/permissions/catalog/current.json").snapshot')
cp ./release/permissions/catalog/current.json "./release/permissions/catalog/$snapshot_name" apps/web/dist/catalog/
```

将 `apps/web/dist/` 交给静态服务器。JSON 文件与页面使用同一个 HTTPS origin，本机可用 HTTP loopback。以 `/` 开头的 `VITE_CATALOG_MANIFEST_PATH` 从网站根路径解析，其余路径从页面所在目录解析。填写以 `.json` 结尾的路径，省略 URL 编码、查询参数和 fragment。构建变量随 JS 发出，修改变量后需重新构建。 [网站选源实现](../apps/web/src/catalog-client.ts)

### 3. 检查网站选源

打开 Home，确认能看到 resource 并打开 permission 详情。在 Network 中，API 模式应请求配置的 API，JSON 模式应读取同源的指针和快照。若 JSON 发布路径保持不变，更新发布物后可用 **Refresh snapshot** 加载新版本。

<a name="sharepoint-的安装与升级"></a>

## SharePoint

桌面导航偏好保存在当前浏览器的同源 localStorage 中。Web Part 使用实例 ID 和登录名计算作用于该实例的用户摘要。摘要用于减少明文暴露，同源脚本仍能读取存储，不能用于鉴权。登录名或实例变化、清理站点数据都可能使偏好重置。无法识别用户或无法使用摘要、存储时，仍可在当前页面收放。

在真实页面上，用同一账号将两个实例分别设为收起和展开，重载后核对实例 ID 和各自状态。再用另一账号打开同一实例，核对默认状态和切回原账号后的恢复结果。窄列只显示顶部图标，需将实例放宽并展开导航才能手动刷新 JSON 快照。

### 1. 生成并安装 SPFx 包

从仓库根目录执行 `npm run build`，取出 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`。当前 [solution](../apps/spfx/config/package-solution.json) 为 `1.3.0.0`，[Web Part](../apps/spfx/package.json) 为 `0.2.0`。可把包作为 ZIP 检查 `AppManifest.xml` 和唯一的 `WebPart_*.xml`，核对 solution 与组件的版本和 ID。

在指定且已获授权的 SharePoint 环境中，把包添加到 App Catalog 并启用。按应用的生效范围确认目标站点可以添加 **Graph Permissions Explorer**。采用按站点安装的方式时，先在目标站点安装应用。[Microsoft Learn 的 App Catalog 操作](https://learn.microsoft.com/en-us/sharepoint/dev/spfx/web-parts/get-started/serve-your-web-part-in-a-sharepoint-page#deploy-the-helloworld-package-to-app-catalog)

### 2. 配置这个 Web Part 实例的数据来源

编辑普通现代页面，添加 **Graph Permissions Explorer**。选择一种方式设置属性。

| 方式                     | 属性设置                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------- |
| 直接连接 API             | 将 `catalogConfigPath` 留空，在 `apiBaseUrl` 填写含 `/api/v1` 的完整 API 基址。    |
| 通过文件选择 API 或 JSON | 在 **Catalog configuration path** 填入选源文件路径。由文件中的 `source` 决定模式。 |

API 请求省略浏览器凭据。API 部署使用浏览器信任的 HTTPS，并通过 `CORS_ORIGINS` 允许 SharePoint 页面的准确 origin。直接设置 API 属性时，本机调试也可使用 HTTP loopback。托管页面中的 HTTPS 调试见[本地 HTTPS API 操作](#本地-https-调试)。

**通过文件连接 API。** 在文档库保存 UTF-8 配置文件。

```json
{ "source": "api", "apiBaseUrl": "https://api.example.com/api/v1" }
```

**通过文件读取 JSON。** 用[数据准备指南](../data/README.md#6-导出并校验-json)生成 `release/permissions/`，保留 `source.json` 与 `catalog/` 的相对位置，按[上传和读回校验步骤](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)发布。生成的 `source.json` 内容如下。

```json
{ "source": "json", "manifestPath": "catalog/current.json" }
```

选源文件最多 64 KiB，每种模式填写示例中的两个字段。填写路径时使用文件名和原始空格，例如 `Shared Documents/permissions/source.json`。相对路径以当前 SharePoint web 为起点，同源的服务器相对路径也可用，例如 `/sites/reference/Shared Documents/permissions/source.json`。在 JSON 模式下，manifest 从选源文件所在目录解析，快照从 manifest 所在目录读取。读者须有权读取所用文件，SharePoint 请求使用当前用户的会话。

### 本地 HTTPS 调试

先按[目录操作手册](catalog-operations.md#local-setup)迁移并导入 SQLite。在 API 终端启动 Nest，把示例替换为测试页面的准确 origin。

```sh
CORS_ORIGINS=https://example.sharepoint.com npm run start:api
```

在另一个终端，用浏览器已信任的开发证书启动代理。`TLS_KEY` 和 `TLS_CERT` 分别填写本机私钥与证书的文件路径。

```sh
LOCAL_HTTPS_KEY="$TLS_KEY" LOCAL_HTTPS_CERT="$TLS_CERT" npm run dev:api:https
```

在 Web Part 属性或选源文件中填写 `https://localhost:3443/api/v1`。证书的 SAN 应包含 `localhost`。代理默认转发给 `http://127.0.0.1:3000`，可通过 `LOCAL_HTTPS_PORT` 和 `LOCAL_API_ORIGIN` 调整。用浏览器的 Network 面板检查 TLS、HTTP 响应和 CORS。

<a name="单部件应用页"></a>

### 3. 选择页面形式

同一份 SPFx 包支持两种页面形式。

- **普通 Web Part（SharePointWebPart）**。在普通现代页面中添加 **Graph Permissions Explorer**，可与其他部件同页使用，也可逐个编辑目录实例的属性。
- **单部件应用页（SharePointFullPage）**。在现代站点通过 **New** → **Page** 选择 **Graph Permissions Explorer** 作为应用页。页面只容纳这一个 Web Part，布局和属性在浏览器中锁定。直接创建时使用 manifest 的默认属性，当前默认来源为本机 API。

如果单部件应用页需要自定义来源，可以先在普通页面配置好实例，再按官方说明转换布局。[Microsoft Learn 的单部件应用页说明](https://learn.microsoft.com/en-us/sharepoint/dev/spfx/web-parts/single-part-app-pages?tabs=pnpposh)

<a name="更新与回退"></a>

### 4. 检查、切换或回退数据来源

保存并重新打开页面，检查每个实例的 Home 和详情。API 模式请求配置的 API，JSON 模式从文档库读取指针和快照。同一页面上的实例各自使用自己的配置。

从 schema 3 升级或回退时，网站构建或 SPFx 包须与所读取的指针和快照使用同一 schema。为新版快照使用独立发布路径，在同一次发布中启用相应读取端和选源配置。跨 schema 回退时一并恢复旧版读取端、选源设置和目录发布物，再重新打开页面验证。[跨 schema 切换步骤](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)

| 操作             | 步骤                                                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 更新或恢复选源   | 保存要使用的配置文件或实例属性，再重载页面。                                                                                                                                                  |
| 配置文件读取失败 | 检查路径、格式和当前用户的文件权限，修正后点 **Retry configuration**。                                                                                                                        |
| 初次快照读取失败 | 修正发布文件或读取权限，点 **Retry**。                                                                                                                                                        |
| 切换或回退快照   | 使用对应的已校验指针和快照，按[发布与回退步骤](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)更新指针，再点 **Refresh snapshot**。刷新失败时，页面保留最近一次已验证的目录。 |

<a name="sharepoint-runtime-checks"></a>

### 5. 在实际页面核对

1. **核对原有 API 实例。** 在目标站点重新打开已配置 `apiBaseUrl`、未设置选源文件的实例。从 Network 检查实际请求的地址，打开一条 permission 的详情。
2. **核对同页实例和页面形式。** 普通页面同时放置 API 与 JSON 实例，逐个验证 Home、筛选和详情。检查站点主题、窄列及键盘操作，包括关闭详情后焦点返回。使用单部件应用页时，重新打开页面核对实际来源。
3. **核对文档库权限和重试。** 用实际读者账号检查选源文件、指针和快照的读取权限。遇到配置文件错误时修正路径或权限，再点 **Retry configuration**。修复初次快照错误后点 **Retry**。用有权限和无权限的账号分别核对。
4. **核对更新与回退。** 更新选源配置后重载页面。更新指针后点 **Refresh snapshot**，核对实际请求的版本和详情。再按发布步骤回退，确认旧版本可用。JSON 搜索和筛选复用已加载快照，刷新失败时仍可浏览当前有效版本。 [发布与回退步骤](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)
