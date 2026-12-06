# 建立 permission 目录模型

`transform` 接收 [Extract](../extract/README.md) 校验通过的 resource 数据。每次调用 `buildCatalogModel()`，都会为一个 resource 整理 permission definitions、生成导航分组，并附上分类信息。SQLite 导入和离线 JSON 发布共用这份结果。

## 模型

下面的接口和类型定义在 [`catalog-model.ts`](../../../../common/contracts/src/catalog-model.ts)，通过 `@graph/contracts` 导出。一个 permission 的 `value` 可以对应多条 definition。例如 `User.Read.All` 同时有 Application 和 Delegated definition，每条都有自己的 GUID 和文案。

从上往下读。“扩展”表示下方接口通过 `extends` 继承上方接口，冒号后列出新增属性。“用作”表示上方类型用作下方接口中指定属性的类型，带 `[]` 时表示数组。“联合”对应 TypeScript 的 联合类型 `A | B` 。

```mermaid
flowchart TD
    Base["PermissionDefinitionBase"]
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
```

## 建模过程

```mermaid
flowchart TD
    Input["1. 取出一个已校验的 resource 及其分类配置"]
    Input --> Choose["2. resolveResourceNavigation() 选择并统一分类规则"]
    Graph["Graph 内置规则"] --> Choose
    Custom["清单的 custom-categories"] --> Choose
    Default["默认 family 浏览"] --> Choose
    Choose --> Convert["3. 共用 classify(value)，逐条建模并收集 categories 和 families"]
    Convert --> Result["4. 返回 CatalogModel"]
```

## 示例：一个 Graph resource，两条 `User.Read.All` definition

从 [Graph 源文件](../../../../data/commercial-graph-permlist.json) 中取出一条 `appRole` 和一条 scope，作为示例。每一步的结果都以这两条为准，完整源文件会按相同的规则处理其余 definition。

### 1. 从 Extract 结果中取出一个 resource

Transform 一次建立一个 resource 的模型，所以调用方先从 Extract 的结果中取出要处理的 resource。Extract 按 manifest 逐个读取并校验源文件。[`loadPermissionsSources()`](../extract/load-sources.cjs#L213) 返回的数组中，每个元素对应一个 resource。`data` 保存源文件中的权限数据，`classification` 则随这一项带上 manifest 中的分类配置。SQLite 导入和 JSON 发布逐项把这两部分交给 `buildCatalogModel()`。manifest 还可以指定显示名称，本例沿用源数据里的 `data.displayName`。 [SQLite 调用位置](../../../../apps/api/src/catalog/load/catalog-import.service.ts) · [JSON 发布调用位置](../export/publish-catalog.mjs)

下面以 Extract 返回的 Graph 条目为例。两条 definition 各有不同的 GUID，文档统一简写为 `000000`，并缩短了 scope 的 consent 描述。`mode: "graph"` 告诉 Transform 使用项目内置的 Microsoft Graph 分类规则，为两条 `User.Read.All` definition 确定它们在目录中的位置。

```json
{
  "classification": { "mode": "graph" },
  "data": {
    "appId": "00000003-0000-0000-c000-000000000000",
    "displayName": "Microsoft Graph",
    "appDisplayName": "Microsoft Graph",
    "appRoles": [
      {
        "id": "000000",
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
        "id": "000000",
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

源数据只提供 permission 的名称。[`buildCatalogModel()`](build-model.ts) 把 manifest 的 `classification` 交给 [`resolveResourceNavigation()`](resource-classification.ts)，拿到浏览方式、规则版本、category 元数据和共用的 `classify(value)`。

| manifest 配置 | 规则来源 | `browseMode` | 兜底 category |
| --- | --- | --- | --- |
| `mode: "graph"` | [Graph 内置规则](graph-classification.ts) | `category` | `uncategorized` |
| `mode: "custom-categories"` | [清单中的 family 映射和完整 value 特例](../../../../data/README.md#登记已审查的新-resource) | `category` | `uncategorized` |
| 省略 `classification` | 空的匹配表 | `family` | `all-permissions` |

`classification.mode` 决定规则来源。`browseMode` 决定界面先选 category 还是直接浏览 family。本例的浏览路径是 `Microsoft Entra ID` → `User` → `User.Read.All`。

三种规则都用 permission value 的首段作为默认 family，按完整 value 特例、family 映射、兜底 category 的顺序查找。完整 value 特例可以指定另一个 family。例如 Graph 的 `openid` 使用 `OpenID permissions`。纯 family 浏览的两张表为空，所有 permission 都归到内部的 `all-permissions`，各自保留 family。

[`graph-classification.ts`](graph-classification.ts) 定义 Graph 的 category 元数据、`familiesByCategory` 和完整 value 特例。`familiesByCategory` 在声明时直接建立 `category → families` 的 `Map`，用于将 family 列表附到有固定顺序的 category 元数据上。随后 [`createNavigation()`](resource-classification.ts#L43) 为三种规则统一建立两张供 `classify()` 使用的表。

| 查找表 | 键 | 结果 |
| --- | --- | --- |
| `matchesByValue` | 完整 permission value | 目标 category 和可选的输出 family |
| `familyCategories` | 默认 family | 目标 category |

两张表都区分大小写。比如 `RoleManagement.Read.Exchange` 命中特例，归到 `exchange`，仍用 `RoleManagement` 作为 family。`RoleManagement.Read.Directory` 走 family 映射，归到 `entra`。因此同一个 family 可以出现在不同 category 下。清单自定义的 `exactMatches` 使用同样的查找顺序。

`User.Read.All` 没有完整 value 特例，所以取首段 `User`，由 Graph 的 family 映射找到 `entra`。两条源 definition 的 value 相同，`classify()` 对它们返回同样的结果。

```json
{ "category": "entra", "family": "User" }
```

### 3. 整理两种 definition，同时收集导航

源文件把两种 permission 分开保存，字段也不同。建模把它们整理成同一种目录条目，并在每条 definition 确定归属时，顺手收集它用到的 category 和 family。

在本例中，可以先把 `appRoles` 理解为 Application permission 的来源，把 `oauth2PermissionScopes` 理解为 Delegated permission 的来源。建模先遍历 `appRoles`，只转换 `allowedMemberTypes` 包含 `"Application"` 的项，再遍历 `oauth2PermissionScopes`，逐条转换 scope。两组各保留源顺序和 `isEnabled`，每建好一条 definition 就交给 `addDefinition()`。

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

`applicationEntry()` 把 `displayName`、`description` 放到标准 definition，固定设置 `adminConsentRequired: true`。`delegatedEntry()` 把 admin consent 文案放到标准标题和描述，另存 user consent 文案，用下面的条件计算 admin consent 结果。

```ts
// build-model.ts 中 applicationEntry() 的 definition 字段节选。
title: raw.displayName,
description: raw.description,
adminConsentRequired: true,
```

```ts
// build-model.ts 中 delegatedEntry() 的 definition 字段节选。
title: raw.adminConsentDisplayName,
description: raw.adminConsentDescription,
adminConsentRequired: raw.type === "Admin",
consentType: raw.type,
userConsentTitle: raw.userConsentDisplayName,
userConsentDescription: raw.userConsentDescription,
```

两种函数都把权限名称（本例是 `User.Read.All`）放进外层条目的 `value` 字段，并记录所属的 category 和 family。它们还把标准 definition 的 `id` 转成小写，并把源字段复制到 `rawDefinition`。下面是处理后的 `definitions` 数组，只展示需要对照的字段。

```jsonc
[
  {
    "value": "User.Read.All",
    "category": "entra",
    "family": "User",
    "definition": {
      "id": "000000",
      "isEnabled": true,
      "title": "Read all users' full profiles",
      "permissionType": "Application",
      "adminConsentRequired": true,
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
      "id": "000000",
      "isEnabled": true,
      "title": "Read all users' full profiles",
      "permissionType": "Delegated",
      "adminConsentRequired": true,
      "consentType": "Admin",
      "userConsentTitle": "Read all users' full profiles",
    },
    "rawDefinition": {
      "type": "Admin",
      // 其余 scope 字段也会保留。
    },
  },
]
```

#### 同一轮遍历中收集的导航

`addDefinition()` 收到一条建好的 definition，就保存它，并用同一条记录收集导航。`usedCategories` 用 `Set` 记录用到的 category。`families` 用 `Map` 按 `[category, family]` 去重，所以同名 family 可以分别出现在不同 category 下。`classifications` 为每条 definition 保留一项 `{ value, category, family }`，稍后用来计算分类摘要。 [目录模型](../../../../common/contracts/src/catalog-model.ts#L86)

本例的两条 `User.Read.All` 都指向 `entra` 下的 `User`，所以两条 definition 共用一条 category 记录和一条 family 记录。SQLite 先写入分组记录，再写入通过外键引用它们的 definitions。JSON 快照也保存这三份数据，校验时检查每条 definition 引用的 `[category, family]` 是否存在。 [SQLite 写入顺序](../../../../apps/api/src/catalog/load/catalog-import.service.ts#L140) · [JSON 引用校验](../../../json-format/src/validation.ts#L230)

```ts
// build-model.ts 中的 addDefinition()。
function addDefinition(entry: CatalogEntryWithRawFields): void {
  const { value, category, family } = entry;
  definitions.push(entry);
  classifications.push({ value, category, family });
  usedCategories.add(category);
  // 同名 family 可以位于不同 category，因此用两者组合去重。
  families.set(JSON.stringify([category, family]), { category, family });
}
```

`addDefinition()` 在本例中调用两次。两个数组 `definitions` 和 `classifications` 都各有两项，导航只保留一个 category 和一个 family。汇总后按候选 category 的顺序取出对应的名称和描述，family 则按首次出现的顺序输出。下面是本例的两个导航数组。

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

SQLite 导入和 JSON 发布都需要拿到一个完整的建模结果，因此用 `CatalogModel` 把前几步的数据合在一起。将导航和 definitions 放进 `resource`，用 `data.appId` 作 `resourceId`。外层附上浏览方式、RSC 排除数量，以及供调用方识别分类版本和计算摘要的信息。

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
  "browseMode": "category",
  "excludedRscCount": 0,
  "classificationVersion": "2026-11-13.1",
  // 实际值是序列化后的 JSON 字符串，包含 version、categories 和 classifications。
  "classificationInput": "…",
}
```

#### 为什么还需要 `classificationInput`

`classificationInput` 是计算分类摘要的输入。假设权限源文件没变，但把 `User.Read.All` 改归到另一个 category，源文件的摘要仍然相同，分类摘要却会改变。SQLite 导入用两个摘要和其他元数据判断能否复用当前版本，JSON 发布则把同样的分类摘要写入快照的 `classificationHash`。 [SQLite 版本复用](../../../../apps/api/src/catalog/load/catalog-import.service.ts#L101) · [JSON 快照生成](../export/publish-catalog.mjs#L155)

这个字符串由 `JSON.stringify({ version, categories, classifications })` 生成，三个字段各有一个用途。

- `version` 把规则版本计入摘要。即使这次每条权限的归属相同，规则版本号变了，摘要也会变。外层的 `classificationVersion` 则作为来源信息单独保存，方便直接查看版本。
- `categories` 把整套候选 category 的标识、名称和描述计入摘要。本例的 `resource.categories` 只保留导航用到的 `entra`。摘要输入仍包含完整候选列表，沿用原有 SQLite 导入的摘要算法。
- `classifications` 把每条 definition 的 `{ value, category, family }` 计入摘要，记录每条权限的实际归属。本例的两条 `User.Read.All` 各有一项。

SQLite 和 JSON 快照保存的是算出的 `classificationHash`，另在来源信息中保存 `classificationVersion`。`classificationInput` 在计算摘要时使用。 [建模返回值](build-model.ts#L111)

### JSON 发布如何使用模型

[`generate()`](../export/publish-catalog.mjs#L148) 对每个已校验的 resource 调用 `buildCatalogModel()`。它把 `resource` 和 `browseMode` 写入 schema 3 快照，附上由 `classificationInput` 算出的 `classificationHash`，并在 `source` 保存源文件名、源文件 SHA-256、分类版本和排除的 RSC 数量。快照的 `generatedAt` 记录本次生成时间。

[`publish()`](../export/publish-catalog.mjs#L95) 先在暂存目录校验 `current.json` 和 `catalog-<version>.json`，再放好版本快照，最后替换 `current.json`。使用 `npm run verify:json -- --output <directory>` 可重新核对当前指针、快照字节摘要和数据结构。
