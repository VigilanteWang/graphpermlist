<a name="local-catalog-operations"></a>

# 权限目录操作手册

本手册从资源清单开始，说明如何运行 SQLite 和 HTTP API、检查目录查询、切换 JSON 发布物。首次准备自己的数据请先按[数据准备指南](../data/README.md)读取原始响应、脱敏并设置分类。API 模式按第 1 至 4 步执行，JSON 发布从[第 5 步](#offline-json-publication)开始。命令均在仓库根目录执行，使用 `.nvmrc` 指定的 Node 版本和 npm 10.9.2。

<a name="local-setup"></a>
<a name="本地配置与-api-模式"></a>

## 1. 确认输入和本地配置

SQLite 导入和 JSON 导出共用一份资源清单。体验项目可直接用[默认清单](../data/commercial/catalog-resources.json)。使用自己的数据时，按[核对生成的资源清单](../data/README.md#4-核对生成的资源清单)确认 `PERMISSIONS_CONFIG` 指向所需文件。

可选的 `PERMISSIONS_APPROVALS_CSV` 指向 UTF-8 审批文件，支持绝对路径或仓库根目录相对路径。实际表头与规定列名不同时，用可选的 `PERMISSIONS_APPROVALS_COLUMN_MAP` 指定对应关系。准备数据、导入和导出时使用相同的路径与映射。省略 CSV 路径时，三项审批值均为 `null`。[输入规则和模拟示例](../data/README.md#permission-approvals-csv)

运行 API 时可参照根目录的 [`.env.example`](../.env.example)设置以下环境变量。使用默认值即可开始。

| 设置           | 默认值                  | 用途                                                                           |
| -------------- | ----------------------- | ------------------------------------------------------------------------------ |
| `HOST`、`PORT` | `127.0.0.1`、`3000`     | API 监听地址和端口。                                                           |
| `CORS_ORIGINS` | `http://localhost:5173` | 允许访问 API 的网站 origin。填写协议、主机和端口，省略路径。多个值以逗号分隔。 |
| `SQLITE_PATH`  | `./var/catalog.sqlite`  | 目录数据库文件。迁移、导入和 API 启动使用同一路径。验证时可指定单独的文件。    |

<a name="migration-and-import"></a>
<a name="sqlite-迁移与导入"></a>

## 2. 迁移 SQLite 并导入目录

首次使用先执行 `npm ci`。迁移、导入和启动都使用编译后的 API，因此先编译共享包和 API，再准备 SQLite。

```sh
npm run build:shared
npm run build:api
npm run db:migrate
npm run import:data
```

`db:migrate` 只执行待应用的迁移，在 `migrations` 中报告本次执行的迁移。升级 SQLite 数据库时，先迁移再运行新版 API。迁移新增三项可空审批列，原有 definitions 和活动版本继续可查，旧记录的审批列初始值为 SQL `NULL`。`import:data` 先校验清单引用的源和配置的审批 CSV，再在同一事务中导入。导入失败时，原活动版本继续可查。

成功时，`resources` 会列出各 resource 的 `versionId`、`definitionCount` 和 `reused`。输入、目录元数据和有效审批结果均相同的 resource 会复用活动版本及导入时间。审批 CSV 改变某个 resource 的有效审批结果后，重新导入为该 resource 启用新版本。导入单项清单时，数据库里其他 resource 的活动版本继续可查。若只想浏览清单里的 resource，使用新的 SQLite 文件。

## 3. 启动 API 和网站

在使用上一步数据库路径的环境里启动 API。

```sh
npm run start:api
```

访问 [API 健康检查](http://localhost:3000/api/v1/health)，预期返回 `{"status":"ok","stage":"catalog-api"}`。保持 API 运行，在另一个终端执行 `npm run dev:web`，打开[独立网站](http://localhost:5173)。Home 应显示已导入的 resource。

API 地址变动时，更新网站的 `VITE_API_BASE_URL`。网站 origin 变动时，更新 API 的 `CORS_ORIGINS`。静态 JSON 模式的启动命令见 [README](../README.md#json-模式)，其他宿主配置见[宿主手册](catalog-hosts.md)。

### API 与反向代理的安全职责

- **文件权限**。只有 `db:migrate` 创建目录和数据库并注册迁移。`import:data` 需要已有库和写权限，按事务发布。HTTP 进程只打开已有文件，缺库时启动失败。给服务账号只读文件系统权限，另给离线任务所需的数据库和目录写权限。勿把数据库放在网站静态目录。已存在的空文件不代表已迁移，健康检查只证明服务响应。
- **应用**。默认监听 `127.0.0.1:3000`。Nest Express 保留 DTO 白名单、GET CORS 和现有错误结构。关闭 X-Powered-By，响应包含 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY` 和 `Referrer-Policy: no-referrer`。API 仅用查询参数，保留 Express JSON 和表单解析器默认 100 KiB 限制。它不覆盖其他媒体类型、请求头或 URL。
- **超时与限流**。本地 Node 22.16.0 实测接收请求 300 秒、请求头 60 秒、保持连接 5 秒，套接字空闲超时为 0。没有应用级查询截止时间或请求频率限制。代理应按部署环境限制 URL、请求头、所有请求体、连接并发和速率，设置读写及上游超时。按实际容量验收，含超限、慢连接和并发查询。
- **授权与日志**。CORS 只限制浏览器读取。应用无登录，任何能直连的客户端均可查询审批数据。代理负责 TLS、HSTS、身份与访问授权，网络层限制绕过代理的直连。应用禁用 Nest 默认异常日志，启动失败仅给固定提示，成功输出监听地址。代理与采集端只记录必要的路由模板、状态码、耗时和关联 ID，排除查询值、凭据、正文和数据库路径。离线 CLI 的审批诊断可能含业务键，应限制日志访问。
- **上线前待验**。逐项确认代理限制、授权拒绝、日志脱敏、错误头、服务账号权限和迁移回退。平台和生产阈值未指定。本地验证不覆盖这些部署项。

<a name="read-only-api-examples"></a>
<a name="只读-api-示例"></a>

## 4. 检查五个目录查询

以下命令用默认清单导入的 Microsoft Graph 验证资源列表、分类、family、筛选和详情。

```sh
api_url=http://localhost:3000/api/v1
graph_url="$api_url/resources/00000003-0000-0000-c000-000000000000"

curl -fsS "$api_url/resources"
curl -fsS "$graph_url/categories"
curl -fsS "$graph_url/families?category=exchange"
curl -fsS "$graph_url/permissions?q=Mail.Read&showDisabled=false"
curl -fsS "$graph_url/permissions/Mail.Read"
```

已导入的目录应返回 `ready`。若仅迁移了数据库，资源列表返回 `not-imported`，按 resource 查询的路由返回 404。已导入的 resource 查无匹配时，列表返回 `ready` 和零计数。配置网站和 Web Part 后，用相同目录验证页面上的列表和详情。[API README](../apps/api/README.md) · [宿主配置](catalog-hosts.md)

<a name="offline-json-publication"></a>
<a name="离线生成和校验-json"></a>

## 5. 确认 JSON 发布物

生成命令、`--output` 用法和输出位置见[数据准备指南的导出与校验步骤](../data/README.md#6-导出并校验-json)。要重复生成同一版本，保持源数据、分类规则和有效审批结果一致，并在导出时固定 `--generated-at` 的 UTC 生成时间。

发布命令先在暂存目录校验整个 schema 6 版本，再写入快照和默认布局的选源文件，最后替换 `current.json`。schema 6 的指针和快照必须配对，每条 definition 必须包含三项类型为 `boolean | null` 的审批字段。同名快照仅在字节一致时复用。快照或选源文件写入失败时，原指针继续可用。

| 校验对象              | 当前上限                                         |
| --------------------- | ------------------------------------------------ |
| `current.json` 与快照 | 版本指针 4 KiB，快照 16 MiB。                    |
| 快照条目数            | 32 个 resource，整份快照 20,000 条 definitions。 |
| 单个 resource         | 256 个 category，2,048 个 family 配对。          |
| 文本长度              | 标签 256 个 UTF-16 代码单元，官方文案 8,192 个。 |

浏览器在 HTTPS 或本机 loopback 等安全上下文中通过 Web Crypto 校验摘要。普通查询复用已校验的快照，主动刷新会重新读取发布文件，失败时继续使用最近一次通过校验的版本。 [发布物读取和校验](../catalog/publication-reader/README.md)

<a name="manual-switch-and-rollback-in-sharepoint"></a>
<a name="sharepoint-中切换与回退"></a>

## 6. 在 SharePoint 中切换或回退快照

在指定并已获授权的文档库操作。保留上一份校验通过的指针和快照，供版本回退。

1. 先按[数据准备指南](../data/README.md#6-导出并校验-json)生成并校验新版，再上传版本化快照，保留原快照的读取权限。
2. 用目标用户权限读回新快照。将下载的文件和候选指针（命名为 `current.json`）放入独立目录，例如 `./release/readback`。用 `npm run verify:json -- --output ./release/readback` 校验实际读回的字节。
3. 校验通过后，替换文档库里的 `current.json`。首次发布时，等指针和快照可读后再上传选源文件。在 Home 执行 **Refresh snapshot**，通过浏览器的 Network 面板核对实际请求的快照路径是否与 `current.json` 的 `snapshot` 一致。用读回的 `current.json` 和快照核对版本、生成时间与摘要，再检查页面上的资源列表或变更的 permission。
4. 回退时，校验保留的指针及对应快照，把旧指针恢复为 `current.json`，刷新并确认目标版本。

以上步骤适用于 schema 6 内的更新和回退。当前 JSON 读取端只接受 schema 6。由 schema 3 升级时，把 schema 6 的指针、快照和选源文件发布到独立路径，用新版校验器读回后，同步启用新版网站或 SPFx 读取端及其 schema 6 选源配置。保留 schema 3 读取端构建、选源配置、指针和快照，供配对回退。回退时用上一版校验器核对旧发布物，同时恢复对应的读取端和选源。切换完成后重新打开页面，核对版本、permission 详情与文件读取权限。[宿主配置与回退说明](catalog-hosts.md#更新与回退)

<a name="local-verification"></a>
<a name="本地验证"></a>

## 7. 运行本地回归

按 [README 的本地验证步骤](../README.md#本地验证)安装 Chromium、运行类型检查及测试。浏览器回归要在生产构建完成后执行，测试会使用编译好的 API 和生产 SPFx AMD bundle。完整构建在打包后检查 React、共享依赖与 SPFx 产物。

如果本机已有服务使用端口 3000 或 5173，给浏览器测试分别指定可用端口。

```sh
CATALOG_TEST_API_PORT=3100 CATALOG_TEST_WEB_PORT=5273 npm run test:browser
```

Playwright 会启动隔离的内存 SQLite 和 Vite。浏览器回归中的 SharePoint 宿主是本地模拟，真实页面验收单独记录。[共享 UI 验证范围](../common/ui/README.md#接入与验证)
