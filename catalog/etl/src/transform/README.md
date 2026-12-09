# 建立 permission 目录模型

在目录里打开 `User.Read.All`，可以看到它所在的分组，以及 Application 和 Delegated 两条 definition。源文件把这两条记录放在不同的数组里。Transform 负责把它们整理成同一个目录模型，让 SQLite 导入和离线 JSON 发布用同一套分类和字段。 [Extract](../extract/README.md) · [建模入口](build-model.ts)

## 模型

同一个权限全名可以有多条 definition。以 `User.Read.All` 为例，两条 definition 各有自己的 GUID 和说明，页面需要把两条都展示出来。

- **`PermissionDefinition` 说明这条权限是什么。** Application 和 Delegated 都有 GUID、标题和说明，Delegated 还保留 consent 类型和 user consent 文案。
- **`CatalogEntryWithRawFields` 说明这条权限放在哪里，并保留原始记录。** 用 `value`、`category` 和 `family` 定位，再用 `definition` 提供统一字段，用 `rawDefinition` 保留源字段。
- **`CatalogModel` 把一个 resource 的结果交给调用方。** 它把权限和导航放进 `resource`，另外提供浏览方式、分类信息和排除的 RSC 数量。 [目录模型](../../../../common/contracts/src/catalog-model.ts)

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

先取一个 resource，再选它的分类规则。之后逐条整理 definition，同时收集页面要用的分组。最后把这些结果交给导入或发布流程。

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

### 1. 从 Extract 结果中取出一个 resource

Transform 每次从 [Extract 的结果](../extract/README.md)中取一个 resource。`data` 提供这次要整理的权限，`classification` 说明用哪套规则来分组。清单还可以提供 `displayName`，省略时沿用源文件里的显示名称。 [建模入口](build-model.ts#L66)

下面取 Microsoft Graph 中 两条 definition，GUID 分别简写为 `app-role-id` 和 `scope-id`，scope 的 consent 描述也做了简写。

```json
{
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

Graph 的权限在源文件中统一放在同一个 resource 下。为了让读者更容易找到想看的权限，目录按产品和用途定义了 Exchange、Microsoft Teams 等 category，再在里面按 family 分组。比如想查邮件权限，可以进入 **Exchange → Mail**，找到 `Mail.Read`。分类决定浏览位置，权限说明和 consent 要求在下一步根据源记录整理。 [Graph 内置规则](graph-classification.ts)

- **`classification` 决定这个 resource 用哪套分组规则。** Graph 已有一套整理好的规则，清单写 `mode: "graph"` 就能使用。其他 resource 有自己的分组需求时，可以在清单里写 `custom-categories`。两种规则都用 family 列表说明常规归属（默认 family 都取权限全名按点号分开的第一段），用 `exactMatches` 单独指定个别权限的归属，并交给同一个 `createNavigation()`。 [自定义清单示例](../../../../data/README.md#登记已审查的新-resource) · [规则入口](resource-classification.ts#L90)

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

- **`browseMode` 告诉页面从哪一级开始展示。** 有 category 时，页面先列出 Exchange 这类大组，读者再进入 Mail 等 family。省略 `classification` 时，页面直接列出 family，少一层导航。这个字段由程序根据清单里的分类方式得出，清单里单独填写会被拒绝。 [清单校验](../extract/extract-tools.cjs#L67) · [分类入口](resource-classification.ts#L81)

  ```ts
  // 读取程序为三种配置选出的浏览模式。
  resolveResourceNavigation({ mode: "graph" }).browseMode; // "category"
  // customClassification 是清单中已校验的 custom-categories 配置。
  resolveResourceNavigation(customClassification).browseMode; // "category"
  // 清单省略 classification 时，传入 undefined。
  resolveResourceNavigation(undefined).browseMode; // "family"
  ```

- **`classify(value)` 给单条权限确定位置。** `value` 是权限全名，例如 `User.Read.All`。程序先看这条权限有没有单独指定位置，再按首段 `User` 找整个 family 所属的 category。两者都没匹配时，Graph 和自定义分类把它放进 `uncategorized`，这样仍能在页面找到它。纯 family 浏览用内部的 `all-permissions` 存放各个 family。 [统一分类函数](resource-classification.ts#L43)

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

`User.Read.All` 走 `User` 的 family 映射，两条 definition 都得到同一个分类， 这是程序预设的 graph rules映射的。

```json
{ "category": "entra", "family": "User" }
```

### 3. 整理两种 definition，同时收集导航

页面需要用同一套字段显示两条 `User.Read.All`，也要让读者看得出各自的类型和 consent 要求。Transform 因此先整理appRole，再整理每条 scope。 [转换顺序](build-model.ts#L89)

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

- `applicationEntry()` 用 appRole 的名称和说明填充统一字段，目录把它标为需要 admin consent。 [Application 转换](build-model.ts#L16)

  ```ts
  // Application definition 的标题和说明来自 appRole。
  title: raw.displayName,
  description: raw.description,
  adminConsentRequired: true,
  ```

- delegatedEntry()` 用 admin consent 文案填充统一的标题和说明，同时保留 user consent 文案。目录用 scope 的 `type` 判断是否需要 admin consent。 [Delegated 转换](build-model.ts#L36)

  ```ts
  // scope 提供两套文案。type 为 Admin 时，目录标记为需要 admin consent。
  title: raw.adminConsentDisplayName,
  description: raw.adminConsentDescription,
  adminConsentRequired: raw.type === "Admin",
  consentType: raw.type,
  userConsentTitle: raw.userConsentDisplayName,
  userConsentDescription: raw.userConsentDescription,
  ```

两种转换都给条目附上分类，把统一字段里的 GUID 转成小写，并通过 `rawDefinition` 保留源字段。下面只列出两条结果中便于对照的字段。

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
    },
    "rawDefinition": {
      "type": "Admin",
      // 其余 scope 字段也会保留。
    },
  },
]
```

#### 收集 category 和 family

源文件没变，目录分类也可能变。例如把 `User.Read.All` 移到另一个 category，权限的定义还是原来的，读者却要到另一处找它。为了识别这种变化，调用方用 SHA-256 计算分类摘要 `classificationHash`。SQLite 导入会用分类摘要、源文件摘要和其他信息判断能否复用当前版本。 [SQLite 版本复用](../../../../apps/api/src/catalog/load/catalog-import.service.ts#L101)

要让摘要反映每条权限的实际归属，`addDefinition()` 会为每条 definition 收集权限全名 `value`、`category` 和 `family`。Transform 把这些结果连同规则版本和全部候选 category 的元数据一起放进 `classificationInput`，供调用方计算摘要。 [收集归属](build-model.ts#L80) · [摘要输入](build-model.ts#L112)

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

调用方拿到 `CatalogModel` 后，就能按同一套结果导入 SQLite 或生成 JSON。模型分两部分。

- **`resource` 是可浏览的目录内容。** `resourceId` 来自源文件的 App ID。只输出实际用到的 category 和 family，再附上全部普通 definitions。
- **外层字段告诉调用方怎样使用这份内容。** `browseMode` 决定浏览从哪一级开始。`excludedRscCount` 记录有多少条 RSC 留在普通目录之外。本例没有 RSC，所以为 `0`。`classificationVersion` 和 `classificationInput` 用于记录分类版本和计算摘要。 [建模返回值](build-model.ts#L98)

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
