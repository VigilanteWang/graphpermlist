# 建立 permission 目录模型

在目录里打开 `User.Read.All`，可以看到它所在的分组，以及 Application 和 Delegated 两条 definition。源文件把这两条记录放在不同的数组里。Transform 先把它们整理成一个 resource 的目录模型，等整批 resource 建模完成后，再用可选审批 CSV 补充各条 definition 的审批要求。

## 模型

同一个权限全名可以有多条 definition。以 `User.Read.All` 为例，两条 definition 各有自己的 GUID 和说明，页面需要把两条都展示出来。

- **`PermissionDefinition` 说明这条权限是什么。** Application 和 Delegated 都有 GUID、标题和说明，Delegated 还保留 consent 类型和 user consent 文案。两种 definition 都包含 [`PermissionApprovals`](../../../../common/contracts/src/catalog-model.ts#L37) 的三个字段，分别记录 Data Protection、Security 和 Service Owner 的审批要求。
- **`CatalogEntryWithRawFields` 说明这条权限放在哪里，并保留原始记录。** 用 `value`、`category` 和 `family` 定位，再用 `definition` 提供统一字段，用 `rawDefinition` 保留源字段。
- **`CatalogModel` 是绑定了源文件的单个 resource 建模结果。** `resource` 包含权限和导航，`source` 记录已校验的源 JSON 文件名和字节摘要。模型还提供浏览方式、分类信息和排除的 RSC 数量。 [目录模型](../../../../common/contracts/src/catalog-model.ts#L179)

```mermaid
flowchart TD
    Approvals["PermissionApprovals"]
    Base["PermissionDefinitionBase"]
    Approvals -->|"由基类继承"| Base
    Base -->|"扩展：permissionType"| App["ApplicationPermissionDefinition"]
    Base -->|"扩展：permissionType、consentType<br/>userConsentTitle、userConsentDescription"| Scope["DelegatedPermissionDefinition"]
    App -->|"联合"| Def["PermissionDefinition"]
    Scope -->|"联合"| Def
    Def -->|"用作：definition"| Entry["CatalogEntry"]
    Entry -->|"扩展：rawDefinition"| FullEntry["CatalogEntryWithRawFields"]
    Raw["RawAppRoleFields | RawScopeFields"] -->|"用作：rawDefinition"| FullEntry
    Category["CatalogCategoryMetadata"] -->|"用作：categories[]"| Resource["CatalogResourceModel"]
    Family["CatalogFamily"] -->|"用作：families[]"| Resource
    FullEntry -->|"用作：definitions[]"| Resource
    Resource -->|"用作：resource"| Model["CatalogModel"]
    Source["CatalogSourceFileReference"] -->|"用作：source"| Model
```

## 建模过程

先为每个 resource 选分类规则，再逐条整理 definition 和页面要用的分组。收齐整批模型后，才能用审批 CSV 判断每条记录是否有唯一匹配。

```mermaid
flowchart TD
    Input["1. 从 Extract 取出一条 CatalogResourceSource"]
    Input --> Choose["2. resolveResourceNavigation() 选择并统一分类规则"]
    Graph["Graph 内置规则"] --> Choose
    Custom["清单的 custom-categories"] --> Choose
    Default["默认 family 浏览"] --> Choose
    Choose --> Convert["3. 共用 classify(value)，逐条建模并收集 categories 和 families"]
    Convert --> Result["4. 返回带源文件引用的 CatalogModel"]
    Result -->|"收齐整批模型"| Match["5. 匹配审批并写入 definition"]
    CSV[/"可选审批 CSV 记录"/] -.-> Match
```

## 示例：一个 Graph resource，两条 `User.Read.All` definition

### 1. 从 Extract 结果中取出一个 resource

[`buildCatalogBatch()`](build-model.ts#L66) 遍历 [Extract 返回的 resource 数组](../extract/README.md)，每次把一条 [`CatalogResourceSource`](../../../../common/contracts/src/catalog-model.ts#L151) 交给 [`buildCatalogModel()`](build-model.ts#L80)。`data` 提供要整理的权限，`fileName` 和 `sha256` 来自共用的 [`CatalogSourceFileReference`](../../../../common/contracts/src/catalog-model.ts#L18)。共用的 [`CatalogModelOptions`](../../../../common/contracts/src/catalog-model.ts#L145) 提供可选的 `classification` 和 `displayName`，分别选择分类规则和覆盖 resource 显示名称。省略 `displayName` 时沿用源文件里的名称。

下面取 Microsoft Graph 中的两条 definition，GUID 分别简写为 `app-role-id` 和 `scope-id`，SHA-256 和 scope 的 consent 描述也做了简写。

```json
{
  "fileName": "graph-example.json",
  "sha256": "000000",
  "classification": { "mode": "graph" },
  "data": {
    "appId": "00000003-0000-0000-c000-000000000000",
    "displayName": "Microsoft Graph",
    "appDisplayName": "Microsoft Graph",
    "appRoles": [
      {
        "id": "app-role-id",
        "value": "User.Read.All",
        "isEnabled": true,
        "allowedMemberTypes": ["Application"],
        "origin": "Application",
        "displayName": "Read all users' full profiles",
        "description": "Allows the app to read user profiles without a signed in user."
      }
    ],
    "oauth2PermissionScopes": [
      {
        "id": "scope-id",
        "value": "User.Read.All",
        "isEnabled": true,
        "type": "Admin",
        "adminConsentDisplayName": "Read all users' full profiles",
        "adminConsentDescription": "Read all user profiles on behalf of the signed-in user.",
        "userConsentDisplayName": "Read all users' full profiles",
        "userConsentDescription": "Read all user profiles on your behalf."
      }
    ],
    "resourceSpecificApplicationPermissions": []
  }
}
```

### 2. 选择分类规则

Graph 的权限在源文件中统一放在同一个 resource 下。为了让读者更容易找到想看的权限，目录按产品和用途定义了 Exchange、Microsoft Teams 等 category，再在里面按 family 分组。比如想查邮件权限，可以进入 **Exchange → Mail**，找到 `Mail.Read`。[`resolveResourceNavigation()`](resource-classification.ts#L92) 为当前 resource 选择分类规则，权限说明和 consent 要求在下一步根据源记录整理。 [Graph 内置规则](graph-classification.ts)

- **`classification` 决定这个 resource 用哪套分组规则。** Graph 已有一套整理好的规则，清单写 `mode: "graph"` 就能使用。其他 resource 有自己的分组需求时，可以在清单里写 `custom-categories`。两种规则都用 family 列表说明常规归属（默认 family 都取权限全名按点号分开的第一段），用 `exactMatches` 单独指定个别权限的归属，并交给同一个 [`createNavigation()`](resource-classification.ts#L45)。

  ```ts
  // resolveResourceNavigation()，节选。省略配置时使用默认的 family 导航。
  if (!classification) return familyNavigation;
  // Graph 的导航已由 createNavigation(GRAPH_RULES) 建好。
  if (classification.mode === "graph") return graphNavigation;
  // 剩下的是 custom-categories，用清单里的规则建立导航。
  return createNavigation({
    browseMode: "category",
    version: classification.version,
    categories: [...classification.categories, UNCATEGORIZED],
    fallbackCategory: UNCATEGORIZED.category,
    exactMatches: classification.exactMatches,
  });
  ```

- **`browseMode` 告诉页面从哪一级开始展示。** 有 category 时，页面先列出 Exchange 这类大组，读者再进入 Mail 等 family。省略 `classification` 时，页面直接列出 family，少一层导航。这个字段由程序根据清单里的分类方式得出，清单里单独填写会被拒绝。

  ```ts
  // 读取程序为三种配置选出的浏览模式。
  resolveResourceNavigation({ mode: "graph" }).browseMode; // "category"
  // customClassification 是清单中已校验的 custom-categories 配置。
  resolveResourceNavigation(customClassification).browseMode; // "category"
  // 清单省略 classification 时，传入 undefined。
  resolveResourceNavigation(undefined).browseMode; // "family"
  ```

- **[`classify(value)`](resource-classification.ts#L69) 给单条权限确定位置。** `value` 是权限全名，例如 `User.Read.All`。程序先看这条权限有没有单独指定位置，再按首段 `User` 找整个 family 所属的 category。两者都没匹配时，Graph 和自定义分类把它放进 `uncategorized`，这样仍能在页面找到它。纯 family 浏览用内部的 `all-permissions` 存放各个 family。这两个保留标识定义在[共享契约](../../../../common/contracts/src/constants.ts)。

  ```ts
  // classify()，节选。例如 User.Read.All 的默认 family 是 User。
  const defaultFamily = value.split(".")[0];
  const exact = matchesByValue.get(value);
  return {
    // 全名特例优先，其次是 family 映射，最后是兜底 category。
    category:
      exact?.category ??
      familyCategories.get(defaultFamily) ??
      fallbackCategory,
    // 特例可以改写 family，否则沿用权限全名的首段。
    family: exact?.family ?? defaultFamily,
  };
  ```

`User.Read.All` 通过 Graph 内置规则中的 `User` family 映射归到 `entra`。两条 definition 都在这个位置。

```json
{ "category": "entra", "family": "User" }
```

### 3. 整理两种 definition，同时收集导航

页面需要用同一套字段显示两条 `User.Read.All`，也要让读者看得出各自的类型和 consent 要求。[`buildCatalogModel()`](build-model.ts#L80) 先整理 appRole，再整理每条 scope。

```ts
// build-model.ts 中的 buildCatalogModel()，节选。
for (const raw of data.appRoles) {
  if (raw.allowedMemberTypes.includes("Application"))
    addDefinition(applicationEntry(raw, classify));
}
for (const raw of data.oauth2PermissionScopes) {
  addDefinition(delegatedEntry(raw, classify));
}
```

- [`applicationEntry()`](build-model.ts#L21) 用 appRole 的名称和说明填充统一字段，目录把它标为需要 admin consent。

  ```ts
  // Application definition 的标题和说明来自 appRole。
  title: raw.displayName,
  description: raw.description,
  adminConsentRequired: true,
  ```

- [`delegatedEntry()`](build-model.ts#L42) 用 admin consent 文案填充统一的标题和说明，同时保留 user consent 文案。目录用 scope 的 `type` 判断是否需要 admin consent。

  ```ts
  // scope 提供两套文案。type 为 Admin 时，目录标记为需要 admin consent。
  title: raw.adminConsentDisplayName,
  description: raw.adminConsentDescription,
  adminConsentRequired: raw.type === "Admin",
  consentType: raw.type,
  userConsentTitle: raw.userConsentDisplayName,
  userConsentDescription: raw.userConsentDescription,
  ```

两种转换都给条目附上分类，把统一字段里的 GUID 转成小写，并通过 `rawDefinition` 保留源字段。转换时用 [`UNKNOWN_APPROVALS`](permission-approvals.ts#L10) 将三个审批字段初始化为 `null`。下面只列出两条结果中便于对照的字段。

```jsonc
[
  {
    "value": "User.Read.All",
    "category": "entra",
    "family": "User",
    "definition": {
      "id": "app-role-id",
      "isEnabled": true,
      "title": "Read all users' full profiles",
      "permissionType": "Application",
      "adminConsentRequired": true,
      "dpApprovalRequired": null,
      "securityApprovalRequired": null,
      "ownerApprovalRequired": null,
    },
    "rawDefinition": {
      "allowedMemberTypes": ["Application"],
      // 其余 appRole 字段也会保留。
    },
  },
  {
    "value": "User.Read.All",
    "category": "entra",
    "family": "User",
    "definition": {
      "id": "scope-id",
      "isEnabled": true,
      "title": "Read all users' full profiles",
      "permissionType": "Delegated",
      "adminConsentRequired": true,
      "consentType": "Admin",
      "userConsentTitle": "Read all users' full profiles",
      "dpApprovalRequired": null,
      "securityApprovalRequired": null,
      "ownerApprovalRequired": null,
    },
    "rawDefinition": {
      "type": "Admin",
      // 其余 scope 字段也会保留。
    },
  },
]
```

#### 收集 category 和 family

源文件没变，目录分类也可能变。例如把 `User.Read.All` 移到另一个 category，权限的定义还是原来的，读者却要到另一处找它。为了识别这种变化，调用方用 SHA-256 计算分类摘要 `classificationHash`。SQLite 导入会用分类摘要、模型中的源文件摘要和其他信息判断能否复用当前版本。 [SQLite 版本复用](../../../../apps/api/src/catalog/load/catalog-import.service.ts#L127)

要让摘要反映每条权限的实际归属，[`addDefinition()`](build-model.ts#L98) 会为每条 definition 收集权限全名 `value`、`category` 和 `family`。Transform 把这些结果连同规则版本和全部候选 category 的元数据一起放进 `classificationInput`，供调用方计算摘要。

同一轮遍历也会收集页面导航用的分组。本例两条 `User.Read.All` 都归到 `entra` 下的 `User`，因此摘要输入保留两条归属，页面导航只保留一组。

```json
{
  "categories": [
    {
      "category": "entra",
      "displayName": "Microsoft Entra ID",
      "description": "Directory, identity, authentication, access governance and provisioning."
    }
  ],
  "families": [{ "category": "entra", "family": "User" }]
}
```

### 4. 返回 `CatalogModel`

[`buildCatalogModel()`](build-model.ts#L80) 把一个 resource 的结果交回批次。这个阶段的审批字段仍是初始值，等第 5 步补齐。

- **`resource` 是可浏览的目录内容。** `resourceId` 来自源文件的 App ID。只输出实际用到的 category 和 family，再附上全部普通 definitions。
- **`source` 标识这份目录内容对应的源文件。** `fileName` 和 `sha256` 来自同一条 Extract 记录，摘要对应该脱敏 JSON 的文件字节。
- **其余外层字段说明浏览、统计和分类信息。** `browseMode` 决定浏览从哪一级开始。`excludedRscCount` 记录有多少条 RSC 留在普通目录之外，本例为 `0`。`classificationVersion` 和 `classificationInput` 用于记录分类版本和计算摘要。

```ts
// build-model.ts 中的 buildCatalogModel()，返回值的外层字段节选。
return {
  resource: {
    resourceId: data.appId,
    displayName,
    categories: categories
      .filter((item) => usedCategories.has(item.category))
      .map((item) => ({ ...item })),
    families: [...families.values()],
    definitions,
  },
  source: { fileName, sha256 },
  excludedRscCount: data.resourceSpecificApplicationPermissions.length,
  browseMode,
  classificationVersion: version,
  classificationInput: JSON.stringify({ version, categories, classifications }),
};
```

本例返回的 `CatalogModel` 如下。RSC 数组为空，所以 `excludedRscCount` 为 `0`。前面展示过的数组内容用注释省略。

```jsonc
{
  "resource": {
    "resourceId": "00000003-0000-0000-c000-000000000000",
    "displayName": "Microsoft Graph",
    "categories": [
      // 省略，第 3 步收集的 category 列表。
    ],
    "families": [
      // 省略，第 3 步收集的 family 列表。
    ],
    "definitions": [
      // 省略，第 3 步处理后的 definitions 数组。
    ],
  },
  "source": { "fileName": "graph-example.json", "sha256": "000000" },
  "browseMode": "category",
  "excludedRscCount": 0,
  "classificationVersion": "2026-11-13.1",
  // 实际值是序列化后的 JSON 字符串，包含 version、categories 和 classifications。
  "classificationInput": "…",
}
```

### 5. 匹配审批并写入 definition

逐步查看每次处理后变量、`Map` 和原模型里的数据，见[审批匹配的数据变化](guides/permission-approvals.md)。

[`buildCatalogBatch()`](build-model.ts#L66) 收齐 `CatalogModel[]` 后，才把整批模型和审批 CSV 记录交给 [`applyPermissionApprovals()`](permission-approvals.ts#L78)。这样可以发现同一个匹配键是否指向了不同 resource 的 definitions。匹配结果写回这个数组里的模型，SQLite 导入和 JSON 导出直接从返回的各个模型读取 `source`。

#### 整理 CSV 记录

本例的 CSV 只给 `User.Read.All` 的 Application definition 提供一条模拟审批。

```csv
permValue,permLevel,dpApproval,securityApproval,ownerApproval,deprecated
User.Read.All,Application,YES,,PRE-APPROVED,
```

[`indexRows()`](permission-approvals.ts#L26) 去掉单元格两端的空白，按 `permValue` 和 `permLevel` 分组。它也把审批值转成模型里的 `true`、`false` 或 `null`，分别表示需要审批、无需审批和信息不可用。无效匹配键的 warning 显示键值，无效审批值的 warning 显示键值及无效字段名，重复键的 warning 显示键值和记录数。

- DP、Security 的 `YES` 表示需要审批，空白表示无需审批。

- Owner 的 `YES` 表示需要审批，`PRE-APPROVED` 表示无需审批，`DEPRECATED` 只让 Owner 审批为 `null`。

- `deprecated=TRUE` 停用整行审批，三项都是 `null`。审批值无效时同样使用三个 `null`，并输出 warning。

#### 确认整批模型里只有一个匹配

模型用权限全名 `value` 和 `definition.permissionType` 组成相同的键。这样 `User.Read.All` 的 Application 和 Delegated 分别匹配。CSV 没有 resource 或 GUID 列，所以同一个键必须在整批模型中只对应一条 definition，在 CSV 中也只对应一条记录。

如果 CSV 里有重复键，或同一键指向多条 definition，匹配器会输出 warning，相关 definitions 保留三个初始的 `null`，其他键继续匹配。禁用的普通 definition 同样参与匹配，RSC 留在普通目录之外。

#### 将审批写入匹配的 definition

确认唯一匹配后，程序把三项审批写到现有条目的 `definition` 内。下面只保留两条结果中和匹配有关的字段。

```json
[
  {
    "value": "User.Read.All",
    "definition": {
      "permissionType": "Application",
      "dpApprovalRequired": true,
      "securityApprovalRequired": false,
      "ownerApprovalRequired": false
    }
  },
  {
    "value": "User.Read.All",
    "definition": {
      "permissionType": "Delegated",
      "dpApprovalRequired": null,
      "securityApprovalRequired": null,
      "ownerApprovalRequired": null
    }
  }
]
```

Delegated 缺少对应的 CSV 记录，所以保留初始值。省略整份 CSV 时，所有 definitions 都保留初始值。权限原文和启用状态仍来自源 JSON，`rawDefinition` 也继续保留源字段。批次入口把补齐审批字段的模型交回调用方。
