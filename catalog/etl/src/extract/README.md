# 读取和校验 permission 源文件

`extract` 模块先读 resource manifest，再读其中登记的 permission 源文件。配置了审批 CSV 时，调用方还会单独读取这份文件。两种加载结果分别交给后续建模。

- **resource manifest** 是一张清单，登记 resource、源文件名、用于核对文件字节的 SHA-256，以及可选的显示名称和分类配置。
- **permission 源文件** 保存该 resource 的全部 permission 定义。以 Microsoft Graph 为例，先从 Graph 的 ServicePrincipal API 导出，再整理并脱敏，得到这份文件。

- **审批 CSV** 是可选的补充材料。每条记录用权限全名和权限类型标识一项审批信息。Extract 检查文件结构并取出六个规定字段。

## 处理过程

```mermaid
%% 涉及文件：extract-tools.cjs、load-sources.cjs、approval-csv.cjs
flowchart TD
    A["loadPermissionsSources() 接收 resource manifest 路径"] --> B["loadResourceConfig() 校验 manifest 和分类配置，补上源文件路径"]
    B --> C["loadFile() 逐个处理 manifest 条目"]
    C --> D["readJsonInput() 读取文件字节，loadFile() 核对 SHA-256"]
    D --> E["parse() 得到源对象，assertPermissionsSource() 校验内容"]
    E --> F["countPermissions() 返回统计，loadFile() 返回单个 resource 的输入"]
    F --> G["loadPermissionsSources() 附上 manifest 配置，返回数组"]
    H[/"可选审批 CSV"/] --> I["loadApprovalCsv() 读取并解析 CSV"]
    I --> J["CSV parser 检查记录列数是否与表头一致"]
    J --> K["getColumnIndexes() 按给定字段顺序确定列索引"]
    K --> L["按列索引从每行取值，返回审批记录数组"]
```

## 示例：一个 Graph resource，两条 `Mail.Read` definition

这里的 resource 指一组 permission 所属的 API，本例是 Microsoft Graph。假设 `/example/catalog/` 下有以下文件。

- `catalog-resources.json`
- `exchange-example.json`
- `permission-approvals.csv`（可选，第 6 步使用）

### 1. 两份输入 JSON

`sha256` 和 definition 的 `id` 都用 `000000` 简写。

<!-- prettier-ignore -->
```jsonc
// catalog-resources.json（resource manifest）
{
  // 每一项登记一个 resource。本例只读取 Microsoft Graph。
  "resources": [
    {
      // 预期的 Resource App ID，之后和源文件里的 appId 对照。
      "appId": "00000003-0000-0000-c000-000000000000",
      // 源文件名，文件和 resource manifest 放在同一个目录。
      "fileName": "exchange-example.json",
      // 源文件的预期 SHA-256，此处简写。
      "sha256": "000000",
      // 可选配置，extract 校验后将它随这个 resource 返回。
      "classification": {
        "mode": "graph"
      }
    }
  ]
}
```

<!-- prettier-ignore -->
```jsonc
// exchange-example.json（permission 源文件）
{
  "appId": "00000003-0000-0000-c000-000000000000",
  "appDisplayName": "Microsoft Graph",
  "displayName": "Microsoft Graph",
  // Application definition。
  "appRoles": [
    {
      "allowedMemberTypes": ["Application"],
      "description": "Allows the app to read mail in all mailboxes without a signed-in user.",
      "displayName": "Read mail in all mailboxes",
      "id": "000000",
      "isEnabled": true,
      "origin": "Application",
      "value": "Mail.Read"
    }
  ],
  // Delegated definition。它和上面的 appRole 都叫 Mail.Read，各有自己的 id。
  "oauth2PermissionScopes": [
    {
      "adminConsentDescription": "Allows the app to read the signed-in user's mailbox.",
      "adminConsentDisplayName": "Read user mail ",
      "id": "000000",
      "isEnabled": true,
      "type": "User",
      "userConsentDescription": "Allows the app to read email in your mailbox.",
      "userConsentDisplayName": "Read your mail ",
      "value": "Mail.Read"
    }
  ],
  // 本例没有 RSC definition，仍明确提供空数组。
  "resourceSpecificApplicationPermissions": []
}
```

后面用 `sourceData` 指代第二份 JSON 解析后的整个对象。

### 2. `loadResourceConfig()` 给 manifest 条目补上文件路径

permission JSON 的加载从 [`loadPermissionsSources()`](load-sources.cjs#L214) 开始。本例通过 `configPath` 传入 `/example/catalog/catalog-resources.json`。也可以用 `PERMISSIONS_CONFIG` 指定路径，未指定时使用[默认 manifest](../../../../data/commercial/catalog-resources.json)。

[`loadPermissionsSources()`](load-sources.cjs#L214) 先调用 [`loadResourceConfig()`](extract-tools.cjs#L193) 读取 manifest。源文件在第 3 步才打开。代码中的 [`requireCondition()`](extract-tools.cjs#L20) 会在规则验证失败时抛出错误。

```js
// extract-tools.cjs 中的 loadResourceConfig()，节选。
// 把传入的路径统一为绝对路径。本例传入的已经是绝对路径。
const configPath = resolve(path);
// await 等待读完 manifest，再从返回值中取出 parse 函数。
const { parse } = await readJsonInput(configPath, "resource configuration");
// 解析后的 config 就是第 1 步中包含 resources 的对象。
const config = parse();
// 顶层只允许 resources 这个字段，随后再确认它是一个有 1–32 项的数组。
allowedFields(config, ["resources"], "Invalid resource configuration.");
const { resources } = config;
requireCondition(
  Array.isArray(resources) && resources.length > 0 && resources.length <= 32,
  "Resource configuration requires 1-32 resources.",
);

const resourceEntries = resources;
// map 对每条登记记录执行一次，生成一个新数组。
return resourceEntries.map((entry) => {
  // 从当前条目取出需要的字段，例如 fileName 就是 exchange-example.json。
  const { appId, fileName, sha256, displayName, classification } = entry;
  // 省略字段格式、重复条目和分类配置的检查。
  const id = appId.toLowerCase();
  return {
    appId: id,
    fileName,
    sha256,
    // 可选字段只有配置了才放入条目。本例只有 classification。
    ...(displayName === undefined ? {} : { displayName }),
    ...(classification === undefined ? {} : { classification }),
    // 用 manifest 所在目录加文件名，算出源文件的绝对路径。
    sourcePath: resolve(dirname(configPath), fileName),
  };
});
```

`loadResourceConfig()` 返回的是一个数组。对比第 1 步的 manifest，原先的 `resources` 外层已经取掉，每个条目多了一个 `sourcePath`。本例只有一项。

<!-- prettier-ignore -->
```jsonc
// extract-tools.cjs 中 loadResourceConfig() 的返回值
[
  {
    "appId": "00000003-0000-0000-c000-000000000000",
    "fileName": "exchange-example.json",
    "sha256": "000000",
    "classification": { "mode": "graph" },
    "sourcePath": "/example/catalog/exchange-example.json"
  }
]
```

#### 分类配置如何校验

[`validateClassification()`](extract-tools.cjs#L67) 在读取 permission 源文件之前校验规则。省略 `classification` 表示使用默认 family 浏览。`{ "mode": "graph" }` 只适用于 Microsoft Graph 的公开 Resource App ID，并且这个对象只能有 `mode` 字段。

`custom-categories` 用 `categories[].families` 指定每个 category 包含哪些 family。要为某条 permission 手动指定 family，就用 `exactMatches` 按全名匹配。例如，`value` 填 `Mail.Send`，`family` 填 `Mail sending`。省略 `family` 时，本例仍用默认的 `Mail`。[清单填写示例](../../../../data/README.md#登记已审查的新-resource)

`custom-categories` 的校验规则包括：

- 必须有 `version` 和至少一个 category。
- 同一个 family 只能列在一个 category 的 `families` 里，且不能重复。同一个 permission 全名在 `exactMatches` 中也只能出现一次。
- 每条 `exactMatches` 规则都要指定目标 `category`。它必须是该 resource 已声明的 category 或 `uncategorized`。
- category 的 `families` 为空或省略时，至少要有一条 `exactMatches` 规则指向它。

### 3. `readJsonInput()` 读字节，`loadFile()` 核对摘要后解析

[`loadPermissionsSources()`](load-sources.cjs#L214) 遍历上一步的数组，把路径、App ID、摘要和文件名传给 [`loadFile()`](load-sources.cjs#L191)。其中 `sourcePath` 就是刚算出来的 `/example/catalog/exchange-example.json`。

```js
// load-sources.cjs 中的 loadFile()，节选。
// 得到文件的原始字节 bytes 和稍后可以调用的 parse 函数。
const { bytes, parse } = await readJsonInput(sourcePath, "permissions input");
// 对原始字节做 SHA-256 计算，把结果转成十六进制字符串。
const sha256 = createHash("sha256").update(bytes).digest("hex");
// expectedHash 是 manifest 登记的摘要。比较前统一用小写，不一致就抛错。
requireCondition(
  sha256 === expectedHash.toLowerCase(),
  "Permissions input SHA256 mismatch; check the approved source digest.",
);
// 摘要一致才会执行到这里，data 得到第 1 步的 sourceData。
const data = parse();
```

这次 [`readJsonInput()`](extract-tools.cjs#L163) 读的是 `exchange-example.json`。它先读取字节，再把 [`parse()`](extract-tools.cjs#L178) 和字节一起交回调用方。

```js
// extract-tools.cjs 中的 readJsonInput()，节选，省略异常处理。
let bytes;
// readFile 只读一次文件。bytes 是保存原始字节的一段内存（Buffer）。
bytes = await readFile(file);
function parse() {
  // 调用 parse() 时，才把 UTF-8 字节转成文本，再解析成对象。
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes),
  );
}
// 这里交回的是函数 parse，调用方写 parse() 时才开始解析。
return { bytes, parse };
```

```text
// extract-tools.cjs 中 readJsonInput() 的返回值
bytes: <Buffer 7b 0a 20 20 22 61 70 70 49 64 ...>
parse: [Function: parse]
```

字节示例只列出文件开头。`7b` 对应文本里的 `{`，`0a` 对应换行。在实际调用 [`parse()`](extract-tools.cjs#L178) 前，调用方手里已有文件内容的字节，可以直接拿它算摘要。

如果文件只改了空格或换行，字节也会改变，原来登记的摘要就可能对不上。

### 4. `assertPermissionsSource()` 检查对象，`countPermissions()` 统计条数

到这里，`data` 已经是从 JSON 解析出的对象。加载器还要检查它是否属于预期的 resource，以及里面的 permission 字段能否使用。

```js
// load-sources.cjs 中 loadFile() 对已解析对象的检查。
assertPermissionsSource(data, appId);
```

```js
// load-sources.cjs 中的 assertPermissionsSource()，节选。
// 先确认 data 是一个对象，后面才读取它的 appId。
requireCondition(isRecord(data), "Permissions input must be a JSON object.");

// && 表示下面的检查全部要通过。有一项失败就会抛出这条错误。
requireCondition(
  // 第一步检查 manifest 登记的 App ID 是字符串，并符合 UUID 格式。
  typeof appId === "string" &&
    UUID.test(appId) &&
    // 第二步对源文件里的 data.appId 做同样的检查。
    typeof data.appId === "string" &&
    UUID.test(data.appId) &&
    // 两边都转成小写再比较，字母的大小写差异不影响结果。
    data.appId.toLowerCase() === appId.toLowerCase(),
  "Permissions input does not match the expected Resource App ID.",
);
// 省略顶层允许字段和显示名称的检查。
// COLLECTIONS 是三个 permission 字段名，循环每次检查其中一个。
for (const collection of COLLECTIONS) {
  // 比如 collection 是 appRoles 时，items 就是 data.appRoles。
  const items = data[collection];
  // [] 是数组，可以通过。缺少字段时 items 是 undefined，会抛错。
  requireCondition(
    Array.isArray(items),
    `Missing permission collection: ${collection}; refusing a partial import.`,
  );
  // 省略逐条检查。比如 isEnabled 必须是 true 或 false，同一集合的 ID 不能重复。
}
```

本例两个 App ID 一致，三个数组也都存在。[`assertPermissionsSource()`](load-sources.cjs#L54) 校验通过后，调用方继续使用原来的 `data`。接下来用 [`countPermissions(data)`](load-sources.cjs#L160) 统计条数。

```js
// load-sources.cjs 中的 countPermissions()，节选。
function count(items) {
  return {
    // 数组长度就是该集合的条数。
    total: items.length,
    // filter 只留下 isEnabled 为 false 的条目，再读取筛选后的长度。
    disabled: items.filter((item) => !item.isEnabled).length,
  };
}
return {
  // 三个集合分别统计。本例的 RSC 数组为空，两项统计值都是 0。
  appRoles: count(data.appRoles),
  oauth2PermissionScopes: count(data.oauth2PermissionScopes),
  resourceSpecificApplicationPermissions: count(
    data.resourceSpecificApplicationPermissions,
  ),
  // appRoles 可以包含只允许 User 的项。这里仅统计允许 Application 的项。
  applicationPermissions: data.appRoles.filter((item) =>
    item.allowedMemberTypes.includes("Application"),
  ).length,
};
```

`appRoles.total` 统计源文件里的全部 appRole。`applicationPermissions` 只统计 `allowedMemberTypes` 含有 `Application` 的 appRole。比如一个文件有两条 appRole，一条允许 `Application`，另一条只允许 `User`，两个计数就分别是 2 和 1。本例只有一条允许 `Application` 的 appRole，所以两个计数都是 1。

<!-- prettier-ignore -->
```jsonc
// load-sources.cjs 中 countPermissions() 的返回值
{
  "appRoles": { "total": 1, "disabled": 0 },
  "oauth2PermissionScopes": { "total": 1, "disabled": 0 },
  "resourceSpecificApplicationPermissions": { "total": 0, "disabled": 0 },
  "applicationPermissions": 1
}
```

### 5. `loadFile()` 返回单份结果，`loadPermissionsSources()` 返回数组

[`loadFile()`](load-sources.cjs#L191) 把源对象、文件信息和统计组装成一个对象。外层用变量 `input` 接住这个对象。

```js
// load-sources.cjs 中的 loadFile()，节选。
return {
  // ...data 复制源对象的字段，后面写出的 appId 覆盖原值，统一为小写。
  data: { ...data, appId: data.appId.toLowerCase() },
  sourcePath,
  fileName,
  // 返回的是从文件字节算出的摘要，之前已经和 manifest 核对过。
  sha256,
  counts: countPermissions(data),
};
```

`<sourceData>` 代表第 1 步中解析并校验过的完整源对象，包括三个 permission 数组。实际返回值的 `data` 是这个对象。

<!-- prettier-ignore -->
```jsonc
// load-sources.cjs 中 loadFile() 的返回值（节选）
{
  "data": "<sourceData>",
  "sourcePath": "/example/catalog/exchange-example.json",
  "fileName": "exchange-example.json",
  "sha256": "000000",
  "counts": {
    "appRoles": { "total": 1, "disabled": 0 },
    "oauth2PermissionScopes": { "total": 1, "disabled": 0 },
    "resourceSpecificApplicationPermissions": { "total": 0, "disabled": 0 },
    "applicationPermissions": 1
  }
}
```

外层的 [`loadPermissionsSources()`](load-sources.cjs#L214) 每读取一个文件，就向 `inputs` 加入一项。

```js
// load-sources.cjs 中的 loadPermissionsSources()，节选。
// entries 是第 2 步得到的 manifest 条目数组。
const entries = await loadResourceConfig(configPath || undefined);
const inputs = [];
for (const {
  appId,
  sourcePath,
  fileName,
  sha256,
  displayName,
  classification,
} of entries) {
  // 等当前源文件读完并通过校验，才会继续处理下一项。
  const input = await loadFile(sourcePath, appId, sha256, fileName);
  // ...input 复制这一次读到的结果，再附上这项 manifest 配置。
  inputs.push({ ...input, displayName, classification });
}
// 所有文件都读完后，才把整个数组交给调用方。
return inputs;
```

本例的 manifest 只有一项，因此返回的数组也只有一项。`displayName` 和 `classification` 都是 manifest 中的可选字段，本例只提供了 `classification`。

<!-- prettier-ignore -->
```jsonc
// load-sources.cjs 中 loadPermissionsSources() 的返回值（JSON 节选）
[
  {
    "data": "<sourceData>",
    "sourcePath": "/example/catalog/exchange-example.json",
    "fileName": "exchange-example.json",
    "sha256": "000000",
    "counts": {
      "appRoles": { "total": 1, "disabled": 0 },
      "oauth2PermissionScopes": { "total": 1, "disabled": 0 },
      "resourceSpecificApplicationPermissions": { "total": 0, "disabled": 0 },
      "applicationPermissions": 1
    },
    "classification": { "mode": "graph" }
  }
]
```

如果 manifest 有多项，外层会按登记顺序逐个加入结果。任何一项校验失败，调用方都会收到错误。

### 6. 读取可选审批 CSV

[`loadApprovalCsv()`](approval-csv.cjs#L123) 从审批 CSV 的每一行取出六个字段，并按项目规定的顺序交给调用方。下面用 Application 版 `Mail.Read` 演示。第一张表按 CSV 文件里的顺序展示，列索引从 `0` 开始。

| CSV 列索引 | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CSV 表头 | ownerApproval | permValue | Notes | permLevel | securityApproval | deprecated | DP Approval |
| 数据行 | PRE-APPROVED | Mail.Read | example, ignored | Application | 空字符串 | 空字符串 | YES |

**1. 设置列名映射。** 当 CSV 表头和给定字段的名称不同时，用环境变量 `PERMISSIONS_APPROVALS_COLUMN_MAP` 指定映射。变量的值是一个 JSON 对象，键是给定字段的名称，值是 CSV 里的实际表头。本例把 `dpApproval` 映射到 `DP Approval`。

```bash
export PERMISSIONS_APPROVALS_COLUMN_MAP='{"dpApproval":"DP Approval"}'
```

**2. 确定要找的表头。** `readColumnNames()` 应用映射，其余字段用原名查找。映射全部应用后，每个给定字段都必须指向不同的表头。[列名映射代码](approval-csv.cjs#L41)

**3. 把表头名换成列索引。** [`getColumnIndexes()`](approval-csv.cjs#L99) 按给定字段顺序，在 CSV 表头里查找每个名称的位置。每个要找的表头都必须恰好出现一次。索引的**值**是该列在 CSV 里的位置，索引在结果中的**排列顺序**由给定字段决定。

| 给定字段（按输出顺序） | 要找的 CSV 表头 | CSV 列索引 | 该行取出的值 |
| --- | --- | --- | --- |
| permValue | permValue | 1 | Mail.Read |
| permLevel | permLevel | 3 | Application |
| dpApproval | DP Approval | 6 | YES |
| securityApproval | securityApproval | 4 | 空字符串 |
| ownerApproval | ownerApproval | 0 | PRE-APPROVED |
| deprecated | deprecated | 5 | 空字符串 |

**4. 按列索引从每行取值。** CSV 解析后，每行都是一个数组，可以用列索引取值。索引列表决定取哪六列，以及取值的顺序。

本例按 `[1, 3, 6, 4, 0, 5]` 取值，前两项是 `Mail.Read` 和 `Application`。索引 `2` 对应的 `Notes` 会被跳过。第二张表的最后一列就是输出的 `fields`，空单元格保留为空字符串。[取值代码](approval-csv.cjs#L169)

审批记录数组与第 5 步的 resource 数组在 [Transform 的批次建模](../transform/README.md#5-匹配审批并写入-definition)中汇合。
