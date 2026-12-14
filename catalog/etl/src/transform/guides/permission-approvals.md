# 审批匹配的数据变化

[`permission-approvals.ts`](../permission-approvals.ts) 把审批 CSV 的三项审批值写入已经建好的 definition。同一个组合键在 CSV 和整批目录中各有一条记录时，才会写入。组合键由 permission 名称和类型组成，所以同名的 Application 和 Delegated 分开匹配。

```mermaid
flowchart TD
    CSV[/"Extract 交来的审批 CSV 记录"/] -.-> Index["indexRows() 生成 rows"]
    Models[/"整批 resource 模型"/] -.-> Catalog["applyPermissionApprovals() 生成 updatedDefinitions"]
    Index --> Lookup["按同一个键查两边的记录"]
    Catalog --> Lookup
    Lookup --> Write["两边各一条时写回原 definition"]
```

## 输入

用一条 `Example.Read / Application` 贯穿全文。CSV 由 [`loadApprovalCsv()`](../../extract/approval-csv.cjs#L123) 读入，六列已经按标准表头排好。这里特意在名称和 `YES` 两边留空格，方便观察清理前后的区别。

```ts
//          permValue         permLevel       dpApproval  securityApproval  ownerApproval   deprecated
const csvRows = [
  {
    fields: [" Example.Read ", "Application", " YES ", "", "PRE-APPROVED", ""],
  },
];
```

[`buildCatalogBatch()`](../build-model.ts#L66) 先建好 `CatalogModel[]`，再把模型数组、`csvRows` 和输出 warning 的函数 `warn` 交给 [`applyPermissionApprovals()`](../permission-approvals.ts#L78)。每个模型带有自己的 `source`，下例只列出审批匹配使用的字段。

```ts
const models = [
  {
    resource: {
      resourceId: "resource-A",
      definitions: [
        {
          value: "Example.Read",
          definition: {
            permissionType: "Application",
            dpApprovalRequired: null,
            securityApprovalRequired: null,
            ownerApprovalRequired: null,
          },
        },
      ],
    },
  },
];
```

## indexRows() 整理 CSV

[`indexRows()`](../permission-approvals.ts#L26) 从空的 `rows` Map 开始，处理 `csvRows` 中的每一条记录。

### 1. 取出当前记录的 fields

```ts
fields = [" Example.Read ", "Application", " YES ", "", "PRE-APPROVED", ""];
```

### 2. 去掉首尾空白并按列解构

`fields.map(field => field.trim())` 生成一个新数组，解构按位置取出六个值。

```text
["Example.Read", "Application", "YES", "", "PRE-APPROVED", ""]

permValue  = "Example.Read"
permLevel  = "Application"
dp         = "YES"
security   = ""
owner      = "PRE-APPROVED"
deprecated = ""
```

### 3. 生成组合键

`JSON.stringify([permValue, permLevel])` 得到一个字符串。名称有内容，类型是允许的 `Application`，所以这条记录通过键校验。

```ts
key = '["Example.Read","Application"]';
```

### 4. 检查各列的审批值

`approvals` 先指向 [`UNKNOWN_APPROVALS`](../permission-approvals.ts#L10)，三项都是 `null`。当前的 `YES`、空白和 `PRE-APPROVED` 都有效，所以 `invalidFields` 保持为空。

```ts
approvals = {
  dpApprovalRequired: null,
  securityApprovalRequired: null,
  ownerApprovalRequired: null,
};
invalidFields = [];
```

### 5. 生成这一行的审批对象

`deprecated` 是空白，可以转换审批值。DP 的 `YES` 得到 `true`，Security 的空白和 Owner 的 `PRE-APPROVED` 都得到 `false`。

```ts
approvals = {
  dpApprovalRequired: true,
  securityApprovalRequired: false,
  ownerApprovalRequired: false,
};
```

### 6. 把审批对象放进 rows

第一次遇到这个键，`rows.get(key)` 得到 `undefined`，于是用 `rows.set(key, [approvals])` 建立一个数组。以后遇到同键记录时，`group.push(approvals)` 会直接修改 Map 里已有的数组。保留每条记录，后续才能用数组长度识别重复。

```text
rows
  '["Example.Read","Application"]' →
    [{ dpApprovalRequired: true, securityApprovalRequired: false, ownerApprovalRequired: false }]
```

## applyPermissionApprovals() 更新模型

[`applyPermissionApprovals()`](../permission-approvals.ts#L78) 用上一步返回的 `rows` 在整批模型中匹配审批。

### 1. 检查 CSV 是否重复

`for (const [key, csvApprovals] of rows)` 逐个读取 Map 的键和审批数组。这个键的数组长度是 `1`，所以 `rows` 保持原样，也没有重复 warning。

```ts
key = '["Example.Read","Application"]';
csvApprovals.length; // 1
```

### 2. 从模型取出当前 definition

`resource: { resourceId, definitions }` 是嵌套解构。先进入 `model.resource`，再取出它的 `resourceId` 和 `definitions`。内层循环从 `definitions` 的第一条记录里取出 `value` 和 `definition`。

```text
resourceId = "resource-A"
value      = "Example.Read"
definition → models[0].resource.definitions[0].definition
             { permissionType: "Application", dpApprovalRequired: null,
               securityApprovalRequired: null, ownerApprovalRequired: null }
```

### 3. 把目录记录存进 updatedDefinitions

目录用 `JSON.stringify([value, definition.permissionType])` 得到同样的键，再把 `resourceId` 和原 `definition` 引用装进 `newMatchEntry`。保留 ID 可以在出现歧义时指出来源，保留引用可以写回审批。这个键第一次出现，`existingEntries` 是 `undefined`，所以建立 `[newMatchEntry]`。

```text
updatedDefinitions
  '["Example.Read","Application"]' →
    [{ resourceId: "resource-A",
       definition: { permissionType: "Application", dpApprovalRequired: null,
                     securityApprovalRequired: null, ownerApprovalRequired: null } }]
```

若再遇到这个键，`existingEntries.push(newMatchEntry)` 就会把第二条记录追加进同一个数组。建索引时，原 model 中的审批字段仍是 `null`。

### 4. 检查目录侧是否唯一

`newMatchEntries` 是从 `updatedDefinitions` 取出来的整个数组。这里数组只有一条记录，可以接着查 CSV。

```ts
newMatchEntries.length; // 1
newMatchEntries[0].resourceId; // "resource-A"
```

### 5. 用同一个键查找审批

`const candidates = rows.get(key)` 取得这个键对应的 CSV 审批数组。它也只有一条。

```ts
candidates = [
  {
    dpApprovalRequired: true,
    securityApprovalRequired: false,
    ownerApprovalRequired: false,
  },
];
```

### 6. 把审批值写回原 definition

`Object.assign(newMatchEntries[0].definition, candidates[0])` 把来源对象的三个同名字段写到目标对象。目标指向原模型里的 definition，于是通过 `models[0].resource.definitions[0].definition` 读取时，得到更新后的值。

```ts
{
  permissionType: "Application",
  dpApprovalRequired: true,
  securityApprovalRequired: false,
  ownerApprovalRequired: false,
}
```

`updatedDefinitions` 里的 `definition` 也指向这个对象，因此从索引里读到的值同样更新。函数返回 `void`，调用者继续使用原来的 `models`。

## 换一个输入值会怎样

以下各行分别从同一份初始数据开始，只改变列出的条件。

| 改动                                             | 数据怎样变化                                                                                                                                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSV 把类型写成小写 `application`                 | `trim()` 后仍是小写，键校验发出 warning 并跳过这行。`rows.get(key)` 对于原来的 Application 键得到 `undefined`。                                                                           |
| CSV 把 DP 写成 `NO`                              | `invalidFields` 变成 `["dpApproval"]`，输出 warning。有效键下仍存入一条审批结果，三项都是 `null`。                                                                                        |
| CSV 把 Owner 改成 `DEPRECATED`                   | 审批对象变成 DP `true`、Security `false`、Owner `null`。                                                                                                                                  |
| CSV 把最后一列 `deprecated` 改成 `TRUE`          | 这一行仍进入 `rows`，审批对象的三项都是 `null`。                                                                                                                                          |
| CSV 再加一条同键记录                             | 这个键下的审批数组长度变成 `2`，即使第二条的审批值无效也计数。函数输出重复 warning，原 definition 保留初始审批值。                                                                        |
| 目录同一个键有三条 definitions，分别来自 A、A、B | `newMatchEntries.length` 为 `3`。`map()` 得到 `["A", "A", "B"]`，`Set` 去重后展开成 `["A", "B"]`。warning 仍报告三条 definitions，并各列出一次 A 和 B。三条 definition 都保留初始审批值。 |
