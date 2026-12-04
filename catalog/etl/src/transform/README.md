# 建立 permission 目录模型

`transform` 接收 [Extract](../extract/README.md) 校验通过的 resource 数据。每次调用 `buildCatalogModel()`，都会为一个 resource 整理 permission definitions、生成导航分组，并附上分类信息。SQLite 导入和离线 JSON 发布共用这份结果。

## 模型

下面的接口和类型定义在 [`catalog-model.ts`](../../../../common/contracts/src/catalog-model.ts)，通过 `@graph/contracts` 导出。一个 permission 的 `value` 可以对应多条 definition。例如 `User.Read.All` 同时有 Application 和 Delegated definition，每条都有自己的 GUID 和文案。

### 模型关系图

从上往下读。“扩展”表示下方接口通过 `extends` 继承上方接口，冒号后列出新增属性。“用作”表示上方类型用作下方接口中指定属性的类型，带 `[]` 时表示数组元素的类型。“联合”对应 TypeScript 的 `A | B`。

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
    Input --> Choose["2. 选择浏览方式、候选 category 和 classify 函数"]
    Choose --> Graph["graph-classification.ts<br/>使用 Graph 内置规则"]
    Choose --> Config["resource-classification.ts<br/>使用清单配置或默认 family 规则"]
    Graph --> Convert["3. 逐条分类并转换为 definitions"]
    Config --> Convert
    Convert --> Nav["4. 汇总实际引用的 categories 和 families"]
    Nav --> Result["5. 返回 CatalogModel"]
```

## 示例：一个 Graph resource，两条 `User.Read.All` definition

从 [Graph 源文件](../../../../data/commercial-graph-permlist.json) 中取出一条 `appRole` 和一条 scope，组成一个精简输入。每一步的结果都以这两条为准，完整源文件会按相同的规则处理其余 definition。

### 1. 从 Extract 结果中取出一个 resource

`loadPermissionsSources()` 返回数组。以其中一个元素为例，调用方从 `data` 取源对象，再把 manifest 的可选配置传给 Transform。这里 manifest 指定 `mode: "graph"`，显示名称沿用 `data.displayName`。 [SQLite 调用位置](../../../../apps/api/src/catalog/load/catalog-import.service.ts) · [JSON 发布调用位置](../export/publish-catalog.mjs)

```ts
// catalog-import.service.ts 和 publish-catalog.mjs 中共用的调用方式。
buildCatalogModel(data, { classification, displayName });
```

传入的 `classification` 是 `{ "mode": "graph" }`，`data` 如下。

```json
{
  "appId": "00000003-0000-0000-c000-000000000000",
  "displayName": "Microsoft Graph",
  "appDisplayName": "Microsoft Graph",
  "appRoles": [
    {
      "id": "df021288-bdef-4463-88db-98f22de89214",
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
      "id": "a154be20-db9c-4678-8ab7-66f6cc099a59",
      "value": "User.Read.All",
      "isEnabled": true,
      "type": "Admin",
      "adminConsentDisplayName": "Read all users' full profiles",
      "adminConsentDescription": "Allows the app to read the full set of profile properties, reports, and managers of other users in your organization, on behalf of the signed-in user.",
      "userConsentDisplayName": "Read all users' full profiles",
      "userConsentDescription": "Allows the app to read the full set of profile properties, reports, and managers of other users in your organization, on your behalf."
    }
  ],
  "resourceSpecificApplicationPermissions": []
}
```

### 2. 选择分类规则

[`build-model.ts`](build-model.ts) 根据 manifest 的模式选出一个导航规则。这个规则提供候选 `categories`、分类版本和 `classify(value)`。本例使用 Graph 内置规则，`browseMode` 是 `"category"`，分类版本是 `"2026-11-13.1"`。

```ts
// build-model.ts 中的 buildCatalogModel()，节选。
const { browseMode, categories, version, classify } =
  classification?.mode === "graph"
    ? {
        browseMode: "category" as const,
        categories: CATEGORIES,
        version: CLASSIFICATION_VERSION,
        classify: classifyPermission,
      }
    : configuredNavigation(classification);
```

[`graph-classification.ts`](graph-classification.ts) 把 `FAMILY_GROUPS` 转成可按 family 查找的 `FAMILY_CATEGORIES`。分类时先处理 OpenID，再按完整 `value` 查特例，随后按 family 查表，最后回退到 `uncategorized`。

```ts
// graph-classification.ts 中的 classifyPermission()，节选。
if (OPENID_VALUES.has(value))
  return { category: "openid", family: "OpenID permissions" };
const family = value.split(".")[0] ?? value;
return {
  category:
    EXACT_CATEGORIES.get(value) ??
    FAMILY_CATEGORIES.get(family) ??
    "uncategorized",
  family,
};
```

`User.Read.All` 取第一个点号前的 `User`，再从 family 表找到 `entra`。两条源 definition 的 `value` 一样，所以 `classify()` 对它们返回同样的结果。

```json
{ "category": "entra", "family": "User" }
```

走 `configuredNavigation()` 时，[`resource-classification.ts`](resource-classification.ts) 同样取第一个点号前的 family。`mode: "custom-categories"` 会把清单中的 category → families 列表整理成 family → category 的 `Map`，未映射的 family 归入 `uncategorized`。省略配置时用内部 category `all-permissions`，浏览方式为 `"family"`。三种规则都返回相同结构的 `{ category, family }`。

```ts
// resource-classification.ts 中 configuredNavigation() 返回的分类方法。
classify(value) {
  const family = value.split(".")[0];
  const category = classification
    ? (familyCategories.get(family) ?? UNCATEGORIZED.category)
    : ALL_PERMISSIONS.category;
  return { category, family };
}
```

### 3. 整理两种 definition

建模先从 `appRoles` 中选出允许 `"Application"` 的项，再逐条转换 `oauth2PermissionScopes`。两组结果按 Application 在前、Delegated 在后的顺序拼接，各自保留源顺序。禁用项继续保留原有的 `isEnabled`。

```ts
// build-model.ts 中的 buildCatalogModel()，节选。
const definitions = [
  ...data.appRoles
    .filter((raw) => raw.allowedMemberTypes.includes("Application"))
    .map((raw) => applicationEntry(raw, classify)),
  ...data.oauth2PermissionScopes.map((raw) => delegatedEntry(raw, classify)),
];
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

两种函数都给外层条目加上 `value` 和分类位置，把标准 definition 的 `id` 转成小写，并把源字段复制到 `rawDefinition`。下面是产生的 `definitions`，只展示需要对照的字段。

```jsonc
[
  {
    "value": "User.Read.All",
    "category": "entra",
    "family": "User",
    "definition": {
      "id": "df021288-bdef-4463-88db-98f22de89214",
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
      "id": "a154be20-db9c-4678-8ab7-66f6cc099a59",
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

把 [Extract README 的两条 `Mail.Read`](../extract/README.md) 代入这一步，两条都归到 `exchange` / `Mail`。Application 的 `adminConsentRequired` 仍是 `true`，Delegated 则因为源 scope 的 `type` 是 `"User"` 得到 `false`。

### 4. 从 definitions 汇总导航

先从每条 definition 提取 `{ value, category, family }` 得到 `classifications`。在本例中这个数组有两项，内容相同。随后用 `Set` 收集被用到的 category，用 `Map` 按 `[category, family]` 去重。同名 family 可以分别出现在不同 category 下。

```ts
// build-model.ts 中的 buildCatalogModel()，节选。
const usedCategories = new Set(classifications.map((row) => row.category));
const families = new Map(
  classifications.map(({ category, family }) => [
    JSON.stringify([category, family]),
    { category, family },
  ]),
);
```

本例有两条 definition，共用一个 category 和一个 family。以下是 `resource` 中生成的两个导航数组。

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

### 5. 返回 `CatalogModel`

把整理好的导航和 definition 放进 `resource`，用 `data.appId` 作 `resourceId`。外层附上浏览方式、RSC 数量、分类版本和序列化后的分类输入。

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

本例的 `resourceId` 是 `00000003-0000-0000-c000-000000000000`，显示名称为 `Microsoft Graph`。它包含第 3 步的两条 definition 和第 4 步的两个导航数组。外层字段如下。

| 字段                    | 示例结果                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `browseMode`            | `"category"`                                                                                                                                      |
| `excludedRscCount`      | `0`，因为精简输入中的 RSC 数组为空。                                                                                                              |
| `classificationVersion` | `"2026-11-13.1"`                                                                                                                                  |
| `classificationInput`   | 一个 JSON 字符串，包含分类版本、完整的 Graph 候选 category 列表，以及两项 `{ "value": "User.Read.All", "category": "entra", "family": "User" }`。 |

`resource.categories` 因本例的引用情况只剩 `entra`，`classificationInput` 则保留整套候选 category。SQLite 导入和 JSON 发布在收到模型后，分别对该字符串计算分类摘要。
