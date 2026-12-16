# 全球商业云 permission 输入数据

从 Microsoft Graph 读取资源的 Service Principal，保存原始 JSON，再用本仓库的命令生成脱敏源、设置分类和导出目录。以下示例只处理 Microsoft Graph，也可以按相同流程准备多个 resource。

## 1. 通过 Microsoft Graph 读取 Service Principal

打开 [Graph Explorer](https://developer.microsoft.com/en-us/graph/graph-explorer)，登录获准读取数据的工作或学校账户。选择 `GET` 和 `v1.0`，在地址栏填入以下 URL，点击 **Run query**。此接口列出的最低 Delegated permission 为 `Application.Read.All`，按所在租户的授权流程使用。[Graph Explorer 操作说明](https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-overview) · [Get servicePrincipal](https://learn.microsoft.com/en-us/graph/api/serviceprincipal-get?view=graph-rest-1.0)

```text
https://graph.microsoft.com/v1.0/servicePrincipals(appId='00000003-0000-0000-c000-000000000000')?$select=appId,appDisplayName,displayName,appRoles,oauth2PermissionScopes,resourceSpecificApplicationPermissions
```

这里用 resource 的公开 `appId` 找到对应的 Service Principal。Service Principal 的 `id` 是租户中的对象 ID。返回的 `appRoles`、`oauth2PermissionScopes` 和 `resourceSpecificApplicationPermissions` 是应用公开的定义，可分别提供 Application、Delegated 和 RSC 条目。普通目录从 `appRoles` 收录 `allowedMemberTypes` 含 `Application` 的条目，从 `oauth2PermissionScopes` 收录 Delegated 定义。RSC 单独统计。[Microsoft Graph permission 定义的读取方式](https://learn.microsoft.com/en-us/graph/permissions-overview#retrieve-permission-ids-through-microsoft-graph)

要读取 Power BI 或 SharePoint，将 URL 中的 `appId` 换成相应的值，分别发出请求。下表计数来自[默认清单](commercial/catalog-resources.json)选中的三份快照，新读取的定义数量可能随官方数据更新。

| resource          | 公开 App ID                            | Application | Delegated | 已禁用的普通定义 | 目录排除的 RSC |
| ----------------- | -------------------------------------- | ----------: | --------: | ---------------: | -------------: |
| Microsoft Graph   | `00000003-0000-0000-c000-000000000000` |         788 |       876 |                4 |             60 |
| Power BI Service  | `00000009-0000-0000-c000-000000000000` |           2 |       202 |                0 |              0 |
| SharePoint Online | `00000003-0000-0ff1-ce00-000000000000` |          20 |        29 |                0 |              0 |

<a name="准备并审查源文件"></a>

## 2. 保存原始 JSON 并填写 `.env`

从仓库根目录创建专用输入目录。已有 `.env` 时直接编辑它。

```sh
mkdir -p temp/permission-source
[ -f .env ] || cp .env.example .env
```

收到 `200 OK` 后，将 **Response preview** 里的 JSON 对象保存为 `temp/permission-source/microsoft-graph.json`。每个 resource 保存一份 UTF-8 JSON 文件，文件根节点就是包含 `appId` 的 Service Principal 对象。请检查三个 permission 数组及两个显示名称均已返回。每个数组可以为空，普通目录仍须至少有一条可收录的 Application 或 Delegated 定义。若缺少数组，请检查请求及返回结果。原始响应留在 Git 忽略的 `temp/`，避免将原始租户数据、令牌或凭据提交到仓库。

在根目录 `.env` 中设置下面两项。输入目录只扫描顶层普通 JSON 文件，可放 1 到 32 份。每个 `appId` 只能提供一份文件。

```dotenv
PERMISSIONS_RAW_DIR=./temp/permission-source
PERMISSIONS_OUTPUT_NAME=commercial-local
```

`PERMISSIONS_RAW_DIR` 可填写绝对路径或相对于仓库根目录的路径。`PERMISSIONS_OUTPUT_NAME` 必填，允许英文字母、数字、连字符和下划线，用于命名准备好的数据目录。

如需补充审批信息，准备、导入及导出时使用相同的 `PERMISSIONS_APPROVALS_CSV` 和可选的 `PERMISSIONS_APPROVALS_COLUMN_MAP`。[审批 CSV 格式](#permission-approvals-csv)

## 3. 运行 `prepare:data`

使用 `.nvmrc` 指定的 Node 版本及 npm 10.9.2。首次安装后即可从仓库根目录执行准备命令。

```sh
npm ci
npm run prepare:data
```

命令按允许字段清洗并校验所有输入，在 `data/commercial-local/` 生成 `catalog-resources.json` 和每个 resource 对应的 `permissions-<appId>.json`。已有同名目录时，使用 `commercial-local-2` 等可用名称。成功后，命令把 `.env` 中的 `PERMISSIONS_CONFIG` 更新为实际生成的清单路径，可从终端输出确认。shell 已设置同名环境变量时，该变量优先于 `.env`。

保留的数据包括公开 App ID、显示名称，以及三个集合中的 definition 字段、启用状态和官方文案。实例 ID、组织 ID、凭据等外层字段不会进入清单所引用的源文件。字段允许列表也会保留匹配字段里的原文，公开前请人工核对来源、App ID、permission 名称和文案。

## 4. 核对生成的资源清单

打开 `PERMISSIONS_CONFIG` 指向的 `catalog-resources.json`。清单的 `resources` 数组决定导出哪些 resource，一项即可生成单 resource 目录。

| 字段             | 核对内容                                               |
| ---------------- | ------------------------------------------------------ |
| `appId`          | 公开 Resource App ID，与脱敏 JSON 内一致。             |
| `fileName`       | 脱敏 JSON 的文件名，文件应与清单位于同一目录。         |
| `sha256`         | 脱敏 JSON 原始字节的摘要，用于发现文件改动。           |
| `displayName`    | 可选的目录显示名称，省略时使用源文件的 `displayName`。 |
| `classification` | 可选的分类规则，决定目录的浏览方式。                   |

`prepare:data` 根据公开 App ID 复用默认清单中的分类和显示名称。例如，Microsoft Graph 默认得到 `"classification": { "mode": "graph" }`，SharePoint 的目录显示名称为 `SharePoint Online`，其源文件的名称可以是 `Office 365 SharePoint Online`。导出时会重新检查源文件结构和摘要。若经审查更换了脱敏源文件，用 `shasum -a 256 <文件>` 计算新摘要，再更新对应的 `sha256`。只修改清单内的分类或显示名称时，源文件字节不变，原摘要继续有效。

<a name="登记已审查的新-resource"></a>

## 5. 按需修改 `classification`

编辑生成清单中的 `resources[]` 条目。选择需要的浏览方式。

| 写法                                    | 目录行为                                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `"classification": { "mode": "graph" }` | 仅适用于 Microsoft Graph App ID，使用仓库内置的 category 和 family 规则。                                            |
| 省略整个 `classification`               | 直接按 family 浏览。默认 family 是 permission value 在第一个点之前的完整首段，例如 `Mail.Read` 的 family 为 `Mail`。 |
| `"mode": "custom-categories"`           | 在 `classification` 内填写 `version` 和 `categories`，按自定义 category 和 family 浏览。                             |

例如，要为 Graph 单独划分发送邮件的 permission，可将该 resource 原有的 `classification` 整段替换为以下对象。把对象作为该字段的值即可。

```json
{
  "mode": "custom-categories",
  "version": "commercial-local-v1",
  "categories": [
    {
      "category": "mail",
      "displayName": "Mail",
      "description": "Mail permissions",
      "families": ["Mail"]
    },
    {
      "category": "mail-sending",
      "displayName": "Mail sending",
      "description": "Mail sending permissions"
    }
  ],
  "exactMatches": [
    {
      "value": "Mail.Send",
      "category": "mail-sending",
      "family": "Mail sending"
    }
  ]
}
```

分类时，先按区分大小写的完整 value 查 `exactMatches`，再查 family 映射，最后放入 **Uncategorized**。上例把 `Mail.Send` 归到 `mail-sending` 并改用 `Mail sending` family，`Mail.Read` 仍按 `Mail` family 归到 `mail`。每个 family、每个完整 value 在各自规则表中只能登记一次。`all-permissions` 和 `uncategorized` 是保留的 category 标识。特例的 category 必须已声明或为 `uncategorized`。特例省略 `family` 时使用默认 family，只有特例使用的 category 可省略 `families`。没有特例时可省略 `exactMatches`。修改规则后可更新 `version` 以便追溯，并重新导入 SQLite 或重新导出 JSON。 [Graph 内置分类规则](../catalog/etl/src/transform/graph-classification.ts)

## 6. 导出并校验 JSON

确认 `.env` 的 `PERMISSIONS_CONFIG` 指向刚核对的清单，并检查可选的审批 CSV 路径及列名映射。若 shell 仍设置旧值，可取消相应变量，让命令使用 `.env`。首次运行或修改目录源码后，先在仓库根目录执行 `npm run build:catalog-core`，再离线生成并校验发布物。

```sh
npm run export:json
npm run verify:json
```

默认发布目录 `release/permissions/catalog/` 中有 schema 6 的 `current.json` 和 `catalog-<version>.json`。前者记录快照文件名及文件字节摘要，后者存放已分类的目录数据和每条 definition 的三项审批值。上一级的 `release/permissions/source.json` 可作为 SharePoint 的选源配置。校验通过时，命令会输出文件名、大小、SHA-256 和定义数量。

要生成独立的发布目录，给导出和校验传入同一个 `--output`。显式输出目录只生成指针和快照。

```sh
npm run export:json -- --output ./release/commercial-local
npm run verify:json -- --output ./release/commercial-local
```

[JSON 发布规则与限制](../docs/catalog-operations.md#offline-json-publication)

<a name="permission-approvals-csv"></a>

## 审批 CSV

在仓库根目录的 `.env` 或 shell 设置 `PERMISSIONS_APPROVALS_CSV`，支持绝对路径及相对于仓库根目录的路径。省略路径时，所有 definitions 的三项审批值均为 `null`。JSON 源决定目录的定义、原文和启用状态，CSV 只补充审批字段。

UTF-8 CSV 必须提供以下六个字段。列可以重排，也可以附加其他列。每条数据行的列数必须与完整表头一致，只有这六个字段进入审批建模。

```csv
permValue,permLevel,dpApproval,securityApproval,ownerApproval,deprecated
```

当实际表头与规定列名不同时，用可选的 `PERMISSIONS_APPROVALS_COLUMN_MAP` 指定 JSON 对象。键为规定列名，值为实际表头。以下 `.env` 示例同时处理两个别名及旧表头 `depreciated`。

```dotenv
PERMISSIONS_APPROVALS_CSV=./temp/permission-approvals.csv
PERMISSIONS_APPROVALS_COLUMN_MAP='{"deprecated":"depreciated","dpApproval":"DP Approval","permLevel":"Permission Type"}'
```

也可在 shell 中设置相同的值。shell 对两个变量均优先于 `.env`。

```sh
export PERMISSIONS_APPROVALS_CSV=./temp/permission-approvals.csv
export PERMISSIONS_APPROVALS_COLUMN_MAP='{"deprecated":"depreciated","dpApproval":"DP Approval","permLevel":"Permission Type"}'
```

未配置的字段按规定列名查找。即使 CSV 同时存在 `dpApproval` 和 `DP Approval`，上例也只读取 `DP Approval`。若该列缺失，命令会报错。表头匹配区分大小写，CSV parser 会去掉未加引号字段两端的空白，并保留引号内的空白。

`prepare:data`、`import:data` 和 `export:json` 使用同一套校验。文件为空、缺必需列、所选表头重复、数据行列数不符或映射无效时，命令失败。映射值必须是非空白字符串，每个规定字段须使用不同的源列。省略映射或使用 `{}` 时，六列均按规定列名查找。

| 列                               | 匹配与取值                                                                                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `permValue`、`permLevel`         | 按区分大小写的组合键精确匹配。Application 对应目录收录的 `appRoles`，Delegated 对应 `oauth2PermissionScopes`。在所选清单的全部 resource 间匹配，含已禁用的普通 definitions。 |
| `dpApproval`、`securityApproval` | `YES` 映射为 `true`，空白映射为 `false`。                                                                                                                                    |
| `ownerApproval`                  | `YES` 映射为 `true`，`PRE-APPROVED` 映射为 `false`，`DEPRECATED` 仅将 Owner 审批设为 `null`。                                                                                |
| `deprecated`                     | 仅 `TRUE` 停用该行审批，三项均为 `null`。definition 的启用状态仍以源 JSON 为准。                                                                                             |

匹配键和审批值两端的空白字符会被移除，大小写保留。CSV 缺行时，三项审批值均为 `null`。CSV 组合键重复、同一组合键命中多条源 definition 或审批取值未定义时，受影响 definitions 的三项均为 `null`，命令输出英文 warning 并继续处理其他 definitions。

warning 中的组合键依次显示 `permValue` 和 `permLevel`。在 Excel 中搜索 `permValue`，再按 `permLevel` 筛选。重复键的 warning 显示记录数，无效审批值的 warning 显示需检查的字段名。匹配键中的 `""` 对应空值，可在相应列筛选空白单元格。使用列名映射时，请在 Excel 中查看对应的实际表头。

CSV 格式错误会终止命令。列数错误提示检查数据记录与完整表头的字段数，引号或分隔符损坏时提示检查 CSV 导出格式，编码错误时提示使用 UTF-8。这些诊断会说明错误类别，省略源行号、原始记录和本地路径。

用以下配置配合默认商业云清单，可测试基于官方标题、描述和访问范围产生的[模拟审批示例](commercial/permission-approvals.example.csv)。样例使用规定列名。

```dotenv
PERMISSIONS_APPROVALS_CSV=./data/commercial/permission-approvals.example.csv
PERMISSIONS_APPROVALS_COLUMN_MAP='{}'
```

默认三份源数据更新后，可用下列命令重新生成示例。生成器按固定种子抽取少量唯一匹配的定义，把 Owner 审批标为 `DEPRECATED`，另选一条保留有效 Owner 审批值并设置 `deprecated=TRUE`，用于验证两种标记的作用范围。

```sh
npm run build:catalog-core
node scripts/generate-permission-approvals-example.mjs
```
