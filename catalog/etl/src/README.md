# 从 permission 源文件生成目录

```mermaid
flowchart TD
    subgraph Tasks["执行入口"]
        SQLite(["import:data · SQLite 导入"])
        JSON(["export:json · JSON 导出"])
    end

    subgraph Inputs["输入材料"]
        Sources[/"resource 清单与 permission JSON"/]
        CSV[/"可选审批 CSV"/]
    end

    SQLite --> Extract
    JSON --> Extract
    Sources -.-> Extract
    CSV -.-> Extract
    Extract["1. Extract · 读取并校验输入"]
    Extract -->|"CatalogResourceSource[]"| Model["2. Transform · 建立各 resource 的目录模型"]
    Extract -. "审批 CSV" .-> Approvals
    Model -->|"带源文件引用的 CatalogModel[]"| Approvals["3. Transform · 匹配 CSV 审批并写入 definition"]
    Approvals -->|"原批模型及写回的审批结果"| Database["4a. Load · 写入 SQLite 版本"]
    Approvals -->|"原批模型及写回的审批结果"| Snapshot["4b. Load · 生成并发布 JSON 快照"]
```

两个任务各自从源文件建立目录，共用 Extract 和 Transform，再把模型写到各自的输出。图中实线表示执行顺序，虚线表示输入材料及其流向。

## 1. 读取并校验输入

1. **读取 permission JSON。** [`loadPermissionsSources()`](extract/load-sources.cjs#L183) 按 resource 清单读取脱敏源文件。

2. **校验 permission JSON。** 加载时核对数据结构和 SHA-256。校验后的数据、文件名、摘要和可选建模配置构成 [`CatalogResourceSource`](../../../common/contracts/src/catalog-model.ts#L151)，由 [Extract](extract/README.md) 交给 Transform。

3. **读取可选审批 CSV。** [`loadApprovalCsv()`](extract/approval-csv.cjs#L123) 从配置的 CSV 读取审批记录。匹配时用 `permValue` 和 `permLevel` 标识记录。

4. **校验审批 CSV。** 加载时根据实际表头和可选映射定位六个必需字段，校验每行列数，再按规定顺序交给 Transform。

## 2. 建立各 resource 的目录模型

1. **逐个 resource 建模。** [`buildCatalogBatch()`](transform/build-model.ts#L66) 按清单顺序把每条 `CatalogResourceSource` 交给 [`buildCatalogModel()`](transform/build-model.ts#L80)。[Transform 文档](transform/README.md) 展示了一条记录的建模过程。

2. **转换普通 definition。** 将适用于 Application 的 appRole 和 Delegated scope 转成目录统一使用的 definition，保留源记录的启用状态。

3. **初始化审批字段。** 每条 definition 的三个审批字段先设为 `null`，表示信息不可用。

4. **收集目录导航。** 按 definition 的归属收集 category 和 family，供页面分组浏览。

5. **统计排除的 RSC。** 记录 RSC 的数量。普通目录只包含前面转换的 definitions。

6. **绑定源文件引用。** 把同一条 Extract 记录的 `fileName` 和 `sha256` 放进 `CatalogModel.source`。`sha256` 对应该脱敏 JSON 的文件字节。

## 3. 匹配 CSV 审批并写入 definition

1. **确定匹配键。** [`applyPermissionApprovals()`](transform/permission-approvals.ts#L78) 用 CSV 的 `permValue`、`permLevel` 对应模型里的权限全名 `value`、`definition.permissionType`。同名的 Application 和 Delegated 因此可以分别匹配。

2. **确认匹配唯一。** 在整批模型中确认同一键只对应一条 definition，同时确认 CSV 里只有一行使用该键。CSV 缺少 resource 或 GUID 列，所以要等全部 resource 建模完成，才能识别同一个键是否指向同一或不同 resource 的多条 definitions。

3. **转换审批值。** 三个字段用 `true` 表示需要审批、`false` 表示无需审批、`null` 表示信息不可用。DP 和 Security 的 `YES` 转为 `true`，空白转为 `false`。Owner 的 `YES`、`PRE-APPROVED`、`DEPRECATED` 分别转为 `true`、`false`、`null`。整行停用（`deprecated=TRUE`）或审批值无效时，三项均为 `null`。

4. **写入 definition。** 假设 `User.Read.All` 的 Application 记录填了 DP `YES`、Security 空白、Owner `PRE-APPROVED`，唯一匹配后会在该条 definition 上写入以下字段。

   ```json
   {
     "dpApprovalRequired": true,
     "securityApprovalRequired": false,
     "ownerApprovalRequired": false
   }
   ```

   省略 CSV、缺少对应记录或匹配有歧义时，三项沿用初始值 `null`。目录中的条目和启用状态沿用源 JSON。

[`prepare:data`](../../../scripts/prepare-data.mjs#L145) 在切换选源前会重新读取暂存清单并执行这套建模和审批预检，随后丢弃返回的批次模型。

## 4a. 写入 SQLite 版本

1. **开启批次事务。** [`importSnapshot()`](../../../apps/api/src/catalog/load/catalog-import.service.ts#L51) 等整批建模和匹配完成后开启事务。批次写入失败时可整体回滚。

2. **判断能否复用当前版本。** [`writeVersion()`](../../../apps/api/src/catalog/load/catalog-import.service.ts#L81) 从各模型的 `source` 读取文件名和摘要。两项都参与复用判定，有效审批结果变化也能触发新版本。

3. **写入新版本。** 需要新版本时，导入记录保存模型的源文件引用，各条 definition 的三项审批写入 SQLite 可空列。

4. **切换活动版本。** 完整写入新版本后，再把它设为活动版本。

## 4b. 生成并发布 JSON 快照

1. **生成快照。** [`generate()`](export/publish-catalog.mjs#L175) 将整批 resource 序列化成 schema 6 快照。每个 `resources[].source` 使用对应模型的文件名和摘要，三项审批随各条 definition 写入。

2. **校验发布文件。** [`publish()`](export/publish-catalog.mjs#L100) 通过 [Publication Reader](../../publication-reader/README.md) 校验暂存的快照及指针文件，浏览器读取时也执行同一套校验。

3. **发布版本快照。** 将校验通过的版本快照放进发布目录。

4. **写入 SharePoint 选源文件。** 使用默认发布目录时，在上一级写入 `source.json`，供 SharePoint 实例定位 `catalog/current.json`。

5. **更新当前指针。** 最后替换 `current.json`，确保读取方拿到新指针时，已能读取对应快照。

> 附注：文中的 `import:data` 和 `export:json` 是仓库根目录定义的 npm task。
