<a name="local-catalog-operations"></a>

# 权限目录操作手册

本手册从资源清单开始，说明如何运行 SQLite 和 HTTP API、检查目录查询、切换 JSON 发布物。首次准备自己的数据请先按[数据准备指南](../data/README.md)读取原始响应、脱敏并设置分类。API 模式按第 1 至 4 步执行，JSON 发布从[第 5 步](#offline-json-publication)开始。命令均在仓库根目录执行，使用 `.nvmrc` 指定的 Node 版本和 npm 10.9.2。

<a name="local-setup"></a>
<a name="本地配置与-api-模式"></a>

## 1. 确认输入和本地配置

SQLite 导入和 JSON 导出共用一份资源清单。体验项目可直接用[默认清单](../data/commercial/catalog-resources.json)。使用自己的数据时，按[核对生成的资源清单](../data/README.md#4-核对生成的资源清单)确认 `PERMISSIONS_CONFIG` 指向所需文件。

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

`db:migrate` 只执行待应用的迁移，在 `migrations` 中报告本次执行的迁移。`import:data` 先校验清单中的全部输入，再在同一事务中导入。导入失败时，原活动版本继续可查。

成功时，`resources` 会列出各 resource 的 `versionId`、`definitionCount` 和 `reused`。输入与目录元数据相同的 resource 会复用活动版本及导入时间。导入单项清单时，数据库里其他 resource 的活动版本继续可查。若只想浏览清单里的 resource，使用新的 SQLite 文件。

## 3. 启动 API 和网站

在使用上一步数据库路径的环境里启动 API。

```sh
npm run start:api
```

访问 [API 健康检查](http://localhost:3000/api/v1/health)，预期返回 `{"status":"ok","stage":"catalog-api"}`。保持 API 运行，在另一个终端执行 `npm run dev:web`，打开[独立网站](http://localhost:5173)。Home 应显示已导入的 resource。

API 地址变动时，更新网站的 `VITE_API_BASE_URL`。网站 origin 变动时，更新 API 的 `CORS_ORIGINS`。静态 JSON 模式的启动命令见 [README](../README.md#json-模式)，其他宿主配置见[宿主手册](catalog-hosts.md)。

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

生成命令、`--output` 用法和输出位置见[数据准备指南的导出与校验步骤](../data/README.md#6-导出并校验-json)。要重复生成同一版本，保持输入和分类规则一致，并在导出时固定 `--generated-at` 的 UTC 生成时间。

发布命令先在暂存目录校验整个 schema 3 版本，再写入快照和默认布局的选源文件，最后替换 `current.json`。同名快照仅在字节一致时复用。快照或选源文件写入失败时，原指针继续可用。

| 校验对象              | 当前上限                                         |
| --------------------- | ------------------------------------------------ |
| `current.json` 与快照 | 版本指针 4 KiB，快照 16 MiB。                    |
| 快照条目数            | 32 个 resource，整份快照 20,000 条 definitions。 |
| 单个 resource         | 256 个 category，2,048 个 family 配对。          |
| 文本长度              | 标签 256 个 UTF-16 代码单元，官方文案 8,192 个。 |

浏览器在 HTTPS 或本机 loopback 等安全上下文中通过 Web Crypto 校验摘要。普通查询复用已校验的快照，主动刷新会重新读取发布文件，失败时继续使用最近一次通过校验的版本。

<a name="manual-switch-and-rollback-in-sharepoint"></a>
<a name="sharepoint-中切换与回退"></a>

## 6. 在 SharePoint 中切换或回退快照

在指定并已获授权的文档库操作。保留上一份校验通过的指针和快照，供版本回退。

1. 先按[数据准备指南](../data/README.md#6-导出并校验-json)生成并校验新版，再上传版本化快照，保留原快照的读取权限。
2. 用目标用户权限读回新快照。将下载的文件和候选指针（命名为 `current.json`）放入独立目录，例如 `./release/readback`。用 `npm run verify:json -- --output ./release/readback` 校验实际读回的字节。
3. 校验通过后，替换文档库里的 `current.json`。首次发布时，等指针和快照可读后再上传选源文件。在 Home 执行 **Refresh snapshot**，通过浏览器的 Network 面板核对实际请求的快照路径是否与 `current.json` 的 `snapshot` 一致。用读回的 `current.json` 和快照核对版本、生成时间与摘要，再检查页面上的资源列表或变更的 permission。
4. 回退时，校验保留的指针及对应快照，把旧指针恢复为 `current.json`，刷新并确认目标版本。

日常更新和回退使用校验通过的 schema 3 指针与快照。跨 schema 回退需要配对恢复支持目标 schema 的读取端、对应的 manifest 和版本化快照。切换前用对应版本的校验器读回确认，尽量保留独立发布路径和各自的选源配置，避免已打开的页面读取另一种 schema。协调切换并重新打开页面，再核对版本、详情与权限。[宿主配置与回退说明](catalog-hosts.md#更新与回退)

<a name="local-verification"></a>
<a name="本地验证"></a>

## 7. 运行本地回归

按 [README 的本地验证步骤](../README.md#本地验证)安装 Chromium、运行类型检查及测试。浏览器回归要在生产构建完成后执行，测试会使用编译好的 API 和生产 SPFx AMD bundle。完整构建在打包后检查 React、共享依赖与 SPFx 产物。

如果本机已有服务使用端口 3000 或 5173，给浏览器测试分别指定可用端口。

```sh
CATALOG_TEST_API_PORT=3100 CATALOG_TEST_WEB_PORT=5273 npm run test:browser
```

Playwright 会启动隔离的内存 SQLite 和 Vite。浏览器回归中的 SharePoint 宿主是本地模拟，真实页面验收单独记录。[共享 UI 验证范围](../common/ui/README.md#接入与验证)
