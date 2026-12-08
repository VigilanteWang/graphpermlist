# 全球商业云 permission 输入数据

默认[资源清单](commercial/catalog-resources.json)记录三份脱敏导出文件的 SHA-256，用于锁定文件的原始字节。Resource App ID 用于标识公开 API。源文件保留官方 permission 名称和定义，包括已禁用的条目。

| resource          | Application | Delegated | 已禁用的普通定义 | 目录排除的 RSC |
| ----------------- | ----------: | --------: | ---------------: | -------------: |
| Microsoft Graph   |         788 |       876 |                4 |             60 |
| Power BI Service  |           2 |       202 |                0 |              0 |
| SharePoint Online |          20 |        29 |                0 |              0 |

SharePoint 源文件中的公开显示名称为 `Office 365 SharePoint Online`。清单将目录显示名称设为 `SharePoint Online`。Graph 文件的 SHA-256 和字节内容与此前的单 resource 快照相同。

## 准备并审查源文件

在仓库根目录准备本地 `.env`。如果文件还不存在，从 `.env.example` 复制一份。将本次的原始 JSON 放在 Git 忽略的 `temp/`，每份文件对应一个 resource。输入目录只扫描顶层，使用导出中的 `appId` 识别 resource。使用其他目录时，设置 `PERMISSIONS_RAW_DIR`，可以填写绝对路径或相对于仓库根目录的路径。

```dotenv
PERMISSIONS_RAW_DIR=./temp
PERMISSIONS_OUTPUT_NAME=21v
```

`PERMISSIONS_OUTPUT_NAME` 必填，可使用英文字母、数字、连字符和下划线。在仓库根目录执行 `npm run prepare:data`。命令清洗并校验全部输入，在 `data/21v/` 生成 `catalog-resources.json` 和 `permissions-<appId>.json`。目录已存在时依次使用 `data/21v-2/`、`data/21v-3/`。生成成功后，命令将 `.env` 中的 `PERMISSIONS_CONFIG` 更新为实际的清单路径。若当前 shell 已导出同名变量，导入和导出仍优先使用 shell 中的值。

生成清单时，命令按公开 Resource App ID 复用 Commercial 清单中的分类和显示名称。Microsoft Graph 写入 `"classification": { "mode": "graph" }`，启用 Graph category 浏览。SharePoint 写入 `"displayName": "SharePoint Online"`。没有分类规则的 resource 默认按 family 浏览。提交或发布前，请确认每份导出的来源和公开 Resource App ID，并检查保留的字段文本。审查通过后可执行 SQLite 导入或 JSON 导出。使用独立 SQLite 数据库可以分别查询商业云和新数据，配置方法见[目录操作说明](../docs/catalog-operations.md)。

允许列表包含顶层的 `appId`、`appDisplayName`、`displayName`，以及三个 permission 集合中的以下字段。

- `appRoles` 保留 `id`、`value`、`isEnabled`、`allowedMemberTypes`、`origin`、`displayName` 和 `description`。
- `oauth2PermissionScopes` 保留 `id`、`value`、`isEnabled`、`type`，以及 `adminConsent` 和 `userConsent` 各自的显示名称和描述字段。
- `resourceSpecificApplicationPermissions` 保留 `id`、`value`、`isEnabled`、`displayName` 和 `description`。

发布导出文件前，确认数据来源。移除无关的 Service Principal 属性，包括实例 ID、组织 ID、凭据字段和服务配置。还应检查保留的字段中是否含有租户自行编写的 permission 名称或文本。

仓库最早纳入版本管理的 Power BI 和 SharePoint 源文件带有 Service Principal 外层字段。当前源文件按允许列表保留字段。较早的 Git 提交仍保留各自的原始内容。

## 登记已审查的新 resource

1. 将脱敏文件放在清单所在目录。在清单中登记该 resource 的公开 App ID、JSON 文件名和 SHA-256。使用 `shasum -a 256 <file>` 计算摘要。目录默认使用导出文件的 `displayName`，也可以在清单中指定显示名称。
2. 省略 `classification` 时，目录按 permission value 的首段直接浏览 family。要自定义 category 视图，请在 resource 条目下填写 `classification`。规则先精确匹配完整 value，再查 family，最后归到 **Uncategorized**。匹配区分大小写。

   ```json
   {
     "mode": "custom-categories",
     "version": "v1",
     "categories": [
       {
         "category": "reports",
         "displayName": "Reports",
         "description": "Reporting permissions",
         "families": ["Report"]
       },
       {
         "category": "administration",
         "displayName": "Administration",
         "description": "Administrative permissions"
       }
     ],
     "exactMatches": [
       {
         "value": "Report.Admin",
         "category": "administration",
         "family": "Report Administration"
       }
     ]
   }
   ```

   例如，`Report.Read.All` 按 family 映射归到 `reports`，`Report.Admin` 按完整 value 特例归到 `administration`。特例可省略 `family`，此时沿用默认的 `Report`。`exactMatches` 整体可省略。只用于特例的 category 可省略 `families` 或写空数组，但必须有特例指向它。同一 family 和同一完整 value 在各自的规则表里只能登记一次。特例的 `category` 必须是本 resource 已声明的 category 或 `uncategorized`。旧清单中的 `"mode": "categories"` 会按 `custom-categories` 读取，可以继续用于导入和导出。

3. 对 SQLite 执行迁移和导入，或导出并校验一份 JSON 发布文件。导入和导出都会校验源文件。自定义清单用 `PERMISSIONS_CONFIG` 指定，可以填写相对于命令工作目录的路径，也可以填写绝对路径。清单中登记的源文件名相对于清单自身所在的目录解析。

必须提供全部三个 permission 数组。Application 和 Delegated 可以各自为空，但合计至少要有一条普通定义。RSC 数组可以为空。导入和导出都会拒绝额外字段、格式无效的记录、App ID 或摘要不匹配，以及同一集合内重复的 ID。不同 GUID 可以使用同一个 value，目录会把它们保留为独立定义，并在界面上合并到同一行。离线发布还会应用浏览器使用的序列化文件大小和集合条数限制。使用 `npm run verify:json -- --output <directory>` 检查发布目录。参见[发布限制](../docs/catalog-operations.md#offline-json-publication)。

如果只导入或发布 Graph，请从[默认清单](commercial/catalog-resources.json)复制 Graph 条目，在源文件旁创建一份单项清单，然后用 `PERMISSIONS_CONFIG` 指向它。更换已审查的源文件时，更新条目中的 SHA-256。参见[目录操作说明](../docs/catalog-operations.md#offline-json-publication)。
