# 从 permission 源文件生成目录

```mermaid
flowchart TD
    subgraph SQLite["SQLite 导入"]
        S1["1. npm run import:data<br/>catalog-cli 调用 CatalogImportService.importFile()"]
        S1 --> S2["2. importSnapshot() 调用 loadPermissionsSources()"]
        S2 --> S3["3. 对每个 resource 调用 buildCatalogModel()"]
        S3 --> S4["4. 在同一个事务里调用 writeVersion()"]
    end
    subgraph JSON["JSON 导出"]
        J1["1. npm run export:json<br/>run-publication 调用 generate()"]
        J1 --> J2["2. generate() 通过 loadSource() 调用 loadPermissionsSources()"]
        J2 --> J3["3. 对每个 resource 调用 buildCatalogModel()，组装快照"]
        J3 --> J4["4. publish() 暂存并校验，先放好快照再更新 current.json"]
    end
```

两条流程各自读取同一套输入。`PERMISSIONS_CONFIG` 可以指定 resource manifest，默认使用 `data/commercial/catalog-resources.json`。Extract 根据清单读取已整理和脱敏的 permission 源文件，Transform 把每个 resource 整理成 `CatalogModel`，供各自的写入流程使用。 [默认清单](../../../data/commercial/catalog-resources.json) · [Extract](extract/README.md) · [Transform](transform/README.md)

## SQLite 导入

1. **启动导入。** `npm run import:data` 执行编译后的 `catalog-cli`。它从 Nest 取得 `CatalogImportService`，调用 `importFile()`，完成后打印导入结果。首次使用数据库时，先运行 `npm run db:migrate` 建好表。 [命令入口](../../../apps/api/src/catalog-cli.ts#L10)
2. **读取源文件。** `importFile()` 排队执行 `importSnapshot()`。后者调用 `loadPermissionsSources()`，核对清单、源文件的 SHA-256 和内容，得到各 resource 的数据和配置。 [导入服务](../../../apps/api/src/catalog/load/catalog-import.service.ts#L43)
3. **建立目录模型。** `importSnapshot()` 对每个 resource 调用 `buildCatalogModel()`，整理 category、family 和 permission definitions。全部 resource 完成建模后才开启写入事务。 [建模和事务](../../../apps/api/src/catalog/load/catalog-import.service.ts#L51)
4. **写入 SQLite。** `writeVersion()` 逐个处理 resource。符合复用条件时沿用活动版本，否则写完整个新版本后再将其设为活动版本，供 API 查询。批次中任何一次写入失败，整个事务回滚。 [版本写入](../../../apps/api/src/catalog/load/catalog-import.service.ts#L86)

## JSON 导出

1. **启动导出。** `npm run export:json` 编译目录代码、检查 React 和共享依赖，然后运行 `run-publication.mjs`。默认写入 `release/permissions/catalog/`，并在上一级生成 SharePoint 的选源文件 `source.json`。可通过 `-- --output <directory>` 直接指定快照和指针目录，也可指定 `--generated-at`。脚本调用 `publish-catalog.mjs` 的 `generate()`，发布完成后打印结果。 [命令入口](export/run-publication.mjs#L19)
2. **读取源文件。** `generate()` 通过 `loadSource()` 调用同一个 `loadPermissionsSources()`，直接读取并校验清单和源文件，因此可以独立于 SQLite 导入运行。 [加载入口](export/publish-catalog.mjs#L129)
3. **建立模型并组装快照。** `generate()` 调用 `buildCatalogModel()` 整理每个 resource，把全部结果和生成时间组装成一个 JSON 快照。它根据内容生成版本文件名 `catalog-<version>.json`，把文件名和快照摘要写入待发布的 `current.json`。 [快照生成](export/publish-catalog.mjs#L148)
4. **发布到本地目录。** `generate()` 调用 `publish()`，先在暂存目录写入并校验快照和指针，再放好版本快照并更新 `current.json`。默认导出随后发布 `source.json`，从该文件所在目录指向 `catalog/current.json`。 [发布顺序](export/publish-catalog.mjs#L94)

已有发布文件可以用 `npm run verify:json -- --output <directory>` 单独检查。命令入口直接调用 `verify()`，读取 `current.json` 及其指向的快照，检查摘要和内容结构。 [校验入口](export/publish-catalog.mjs#L78)
