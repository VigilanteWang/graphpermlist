<a name="read-only-api-v1-contract"></a>

# 只读目录 HTTP API

API 为网站和 SharePoint 的 API 模式提供权限目录。NestJS 使用 TypeORM 从 SQLite 读取已导入的目录。同一请求中，每个 resource 使用固定的活动版本，让查询结果和来源信息一致。 [HTTP 入口](src/catalog/catalog.controller.ts) · [SQLite 读取](src/catalog/read/typeorm-catalog-reader.ts)

## 1. 启动并检查 API

先按[目录操作手册](../../docs/catalog-operations.md#local-setup)完成构建、迁移和导入，再启动 API。默认基址为 `http://localhost:3000/api/v1`。`GET /api/v1/health` 用来确认服务已启动。跨源配置和 HTTPS 用法见[宿主手册](../../docs/catalog-hosts.md)。

<a name="routes"></a>

## 2. 选择查询路由

以下路由均使用 `GET`，路径以 `/api/v1` 为前缀。`resourceId` 是资源清单中的公开 `appId`。

| 路径                                                    | 用途                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------- |
| `/resources`                                            | 列出已导入的 resource、浏览方式、数量和来源。               |
| `/resources/{resourceId}/categories`                    | 查看当前筛选条件下各 category 的计数。                      |
| `/resources/{resourceId}/families`                      | 获取 family 导航元数据，只接受可选的 `category`。           |
| `/resources/{resourceId}/permissions`                   | 搜索和筛选 permission。                                     |
| `/resources/{resourceId}/permissions/{permissionValue}` | 按区分大小写的 permission value（如 `Mail.Read`）获取详情。 |

<a name="query-parameters"></a>

category 列表、permission 列表和详情可用 `q` 搜索，按 `category`、`family`、`permissionType` 和 `adminConsentRequired` 筛选。默认隐藏禁用项，传 `showDisabled=true` 可将它们纳入结果。[可直接运行的请求示例](../../docs/catalog-operations.md#read-only-api-examples)

<a name="fields-and-counts"></a>

## 3. 理解查询结果

- **先筛选，再合并。** 每条 definition 独立满足筛选条件。同一 resource 下同名 permission 合并成一行，便于一起浏览 Application 和 Delegated。详情里的 `item` 对应当前筛选结果，`allDefinitions` 保留同名条目的全部 definitions，可查看各自的 GUID、官方文案和启用状态。
- **区分两种计数。** `permissionCount` 统计合并后的行，`definitionCount` 统计命中的 definitions。来源信息记录数据文件、导入时间、分类版本和排除的 RSC 数量。
- **读取 family 元数据。** `families` 返回已登记的 category 和 family 配对，包含只由禁用 definitions 引用的配对。共享界面根据当前查询返回的 permission 行分组。
- **查看 admin consent。** `adminConsentRequired` 表示是否需要 admin consent。Application 固定为 `true`，Delegated 根据源 scope 的 `type` 判断，`Admin` 为 `true`、`User` 为 `false`。
- **查看审批要求。** 列表和详情中的每条 definition 都包含 `dpApprovalRequired`、`securityApprovalRequired` 和 `ownerApprovalRequired`。每个字段的 `true` 表示需要审批，`false` 表示无需审批，`null` 表示信息不可用。迁移后的旧记录三项均为 `null`，重新导入可用所选 CSV 更新审批结果。[审批输入格式](../../data/README.md#permission-approvals-csv)

<a name="errors"></a>

## 4. 判断状态

- `not-imported` 表示数据库已迁移，尚未导入目录。`ready` 表示读到了活动版本，列表可以因筛选条件而为空。
- HTTP 400 表示 App ID 格式或查询参数无效。HTTP 404 表示指定的 resource 或 permission 在当前查询范围内不可用。

[完整 HTTP 响应类型](../../common/contracts/src/catalog-api-model.ts)
