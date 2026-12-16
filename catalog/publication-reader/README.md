# 读取和校验目录发布物

`@graph/catalog-publication-reader` 接收已发布 JSON 文件的字节，返回校验通过的清单和目录快照。浏览器的 JSON client 和离线发布工具共用这套规则。这样，离线校验通过的文件在浏览器里也按同一份契约读取。

- **`current.json` 是发布清单。** 它登记当前快照的版本、文件名和 SHA-256。调用方先读它，才能找到对应的 `catalog-<version>.json`。
- **`catalog-<version>.json` 是已经建模的目录快照。** 它包含一个或多个 resource，以及各自的 category、family 和普通 permission definitions。每条条目同时保留统一字段 `definition` 和源字段 `rawDefinition`。

[公开入口](src/index.ts)提供 `readJsonManifest()`、`readJsonSnapshot()` 和读取错误类型。`JSON_MANIFEST_FILE` 的默认值 `current.json` 定义在[共享契约](../../common/contracts/src/constants.ts)，读取包也导出这个常量。[JSON client](../json-client/src/publication-loader.ts#L204) 负责获取文件、保存快照和刷新。[离线发布工具](../etl/src/export/publish-catalog.mjs#L84) 从目录读取文件，再交给相同的校验函数。快照字段的由来见 [ETL 流程](../etl/src/README.md)。

## 处理过程

```mermaid
flowchart TD
    A["JSON client 或离线校验工具"] --> B["1. readJsonManifest() 校验发布清单"]
    M[/"current.json 的字节"/] --> B
    B --> C["调用方按 manifest.snapshot 取得快照字节"]
    S[/"版本化快照的字节"/] --> D
    C --> D["2. readJsonSnapshot() 核对快照 SHA-256"]
    D --> E["3. parseDocument() 解析 JSON 并检查顶层结构"]
    E --> F["4. validateResource() 检查 resource、来源和导航"]
    F --> G["5. validateDefinition() 逐条检查 definition"]
    G --> H["6. 扣减额度，继续检查下一项"]
    H -->|还有 resource| F
    H -->|全部通过| I["返回 CatalogJsonSnapshot"]
```

## 示例：读取三资源快照中的两条 `User.Read.All`

以下步骤使用默认商业云数据导出的 schema 6 快照。它包含 Microsoft Graph、Power BI Service 和 SharePoint Online。重点看 Microsoft Graph 的两条 `User.Read.All`，一条是 Application，另一条是 Delegated。

### 1. 读出清单指定的文件名

调用方把 `current.json` 的原始字节交给 [`readJsonManifest()`](src/manifest.ts#L17)。函数检查清单的四个字段，再确认 `snapshot` 恰好是用 `version` 拼出的 `catalog-<version>.json`，且 `artifactSha256` 符合 SHA-256 的格式。

`manifest` 是校验后的清单对象。调用方用 `manifest.snapshot` 找到文件，并把清单和快照字节一起传给下一步。

### 2. 用原始字节核对 SHA-256

[`readJsonSnapshot()`](src/snapshot.ts#L133) 先调用 [`decode()`](src/validation-common.ts#L40)。`bytes` 保留文件原始字节，`text` 是解出的 UTF-8 文本。快照最多 16 MiB，无效 UTF-8 或被当作 JSON 返回的 HTML 会报错。

函数再用 `bytes` 计算 SHA-256，与 `manifest.artifactSha256` 比较。改动空格或换行也会改变待计算的字节。摘要对不上时，流程在解析 JSON 之前就停下。

### 3. 检查快照顶层结构

[`parseDocument()`](src/validation-common.ts#L61) 把 `text` 解析成 `unknown`，再读取 `schemaVersion`。如果读到另一个整数版本，就报告 `unsupported-schema`。例如，这个读取器遇到 schema 5 会在这里停止。

[`record()`](src/validation-common.ts#L90) 检查解析结果是否为 JSON 对象，且字段与快照契约完全一致。快照顶层字段为 `schemaVersion`、`version`、`generatedAt` 和 `resources`。随后，`parseDocument()` 确认 `schemaVersion` 是数字 `6`。例如，字段值为字符串 `"6"` 会报 `invalid-snapshot`。

`readJsonSnapshot()` 接着把 schema 版本和发布版本与清单核对，并用 [`isIsoUtcTimestamp()`](src/snapshot.ts#L33) 校验 `generatedAt`。

这里的 [`expect()`](src/validation-common.ts#L32) 会在条件不成立时抛错。它的 `asserts condition` 也让 TypeScript 知道，执行到下一行时可以根据该条件收窄类型。例如，校验后 `schema` 的类型就是 `6`。

### 4. 建立单个 resource 的导航索引

[`validateResource()`](src/snapshot.ts#L67) 每次接收一个 resource。它用跨 resource 共用的 `resourceIds` 检查 App ID 是否重复。然后检查 `displayName`、`browseMode` 和 `classificationHash`。

它调用 [`validateSource()`](src/snapshot.ts#L48) 检查 resource 内嵌的 `source`。本例 Graph 的 `source.fileName` 是 `commercial-graph-permlist.json`。这里检查来源文件名、源摘要与分类版本的格式，以及 `excludedRscCount` 是否为非负安全整数，用来保证来源记录可以使用。第 2 步核对的是整个发布快照的摘要。这里的 `source.sha256` 记录的是当初建模所用源文件的摘要。

接着，函数把 category 及其 family 放进 `families`。这个 `Map` 用 category 标识做键，用 `Set` 登记该 category 下的 family 名称。这样既能发现重复项，也能在第 5 步检查每条 permission 的导航位置。本例会登记 `entra → User`。

`browseMode` 还约束 category 的取值。`"family"` 模式要求唯一的内部 category `all-permissions`。`"category"` 模式使用各自登记的分类，`all-permissions` 是 family 模式专用的保留标识。

### 5. 逐条检查普通 permission definition

[`validateDefinition()`](src/permission-definition.ts#L30) 先查 `families`，确认条目指向已登记的 category 和 family。它再用下面两个集合检查同一个 resource 内的记录关系。

| 变量         | 记录的内容                                        | 本例怎样用                                                                |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------- |
| `identities` | 已出现的 `permissionType/id`                      | 两条 `User.Read.All` 的类型和 GUID 各自形成一项。同一个键出现两次会报错。 |
| `locations`  | 每个 permission `value` 对应的 category 和 family | 第一条登记 `User.Read.All → entra / User`。第二条必须指向同一位置。       |

接着按 Application 或 Delegated 检查 `definition` 和 `rawDefinition`。例如，Application 的标题和说明来自 appRole，Delegated 的 consent 要求和文案来自 scope。GUID、启用状态等对应字段要一致。统一 definition 中的三项审批值各自必须为 `boolean` 或 `null`。

### 6. 扣减整份快照的剩余额度

调用方把整份快照的 definition 上限设为 20,000，并把当前余额 `remaining` 作为 `remainingDefinitions` 传入 [`validateResource()`](src/snapshot.ts#L67)。[`array()`](src/validation-common.ts#L109) 在逐条校验前就检查当前数组的长度是否超出余额。每个 resource 还必须至少有一条普通 definition。

| 已校验的 resource | 本次条数 | `remaining` |
| ----------------- | -------: | ----------: |
| Microsoft Graph   |    1,664 |      18,336 |
| Power BI Service  |      204 |      18,132 |
| SharePoint Online |       49 |      18,083 |

这个余额让数量上限和结构检查沿同一轮 resource 遍历完成。每个 resource 校验成功后扣减额度，下一个 resource 使用更新后的余额。

全部通过后，`readJsonSnapshot()` 返回 [`CatalogJsonSnapshot`](../../common/contracts/src/catalog-json-model.ts#L16)，保留 resource 和 definition 的原有顺序。只要有一步抛出 [`JsonCatalogError`](src/validation-common.ts#L20)，调用方就收不到部分校验的结果。

## 浏览器什么时候会重复校验

JSON client 在首次查询时加载快照。成功后，[加载器](../json-client/src/publication-loader.ts#L196)把校验好的快照留在当前客户端的内存里，搜索、筛选和查看详情都复用这份数据。重载页面会创建新客户端，主动刷新快照也会重新加载和校验。Web 使用 HTTP API 时，目录查询走 [API client](../../apps/web/src/catalog-client.ts#L46)。
