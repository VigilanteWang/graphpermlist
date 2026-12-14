# #15 阶段 5 本地验收

[PR #21](https://github.com/VigilanteWang/graphpermlist/pull/21) 已合入，远端和本地 `main` 均为 [`fa28e28`](https://github.com/VigilanteWang/graphpermlist/commit/fa28e28cc50ba702c19cc2638f1e74cf5f6adaae)。在无 `.env` 和现有产物的隔离源码副本验证。环境为 macOS arm64、Node 22.16.0、npm 10.9.2，浏览器为 Playwright 1.56.1 的 Chromium。真实 SharePoint 待按[人工验收清单](spfx-json-5-human-review.md)验证。

## 命令与观察结果

| 验收范围            | 命令、代码或证据                                                                                                                                                                                                          | 观察结果                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 干净环境            | `npm ci`、`npm run build:shared`、`npm run build:api`、`npm run typecheck`、`npm test`、`npm run build`                                                                                                                   | 安装 1,430 个包，类型检查及完整生产构建通过。main 113 项 Node 通过，发布回归加入后共 114 项。构建检查 React、共享依赖与 SPFx 产物。                                                                                                                                                        |
| 默认 SQLite         | 隔离检出内的默认 SQLite 路径，执行 `npm run db:migrate`、两次 `npm run import:data`，再以 `SQLITE_PATH` 指向实测数据库并在独立端口使用生产 API 入口启动 Nest                                                              | 两项迁移，Graph / Power BI / SharePoint 分别 1,664 / 204 / 49 项，第二次三个版本全部复用。默认输入均通过清单固定 SHA-256。文件数据库的实际 HTTP 请求通过。                                                                                                                                 |
| 离线发布            | `npm run export:json` 后执行 `npm run verify:json -- --output ./release/permissions/catalog`。修复后重复默认布局，以 19 日时间生成，并用 `--output ./release/20` 生成及校验 20 日版本                                     | 默认布局含选源、指针和快照。两份固定时间产物各 2,003,358 字节，1,917 条普通 definitions，其中禁用 4 条，排除 60 条 RSC。见下表。                                                                                                                                                           |
| 发布失败            | [发布实现](../../catalog/etl/src/export/publish-catalog.mjs) · [失败及重试回归](../../tests/json-parity.test.mjs)                                                                                                         | 选源写入目标是目录时，main 抛错但推进指针。修复后旧指针逐字节保持、旧快照通过校验，恢复路径后重试可发布新版本。中文模块与函数注释、提交顺序说明和领域术语已核对。                                                                                                                          |
| 多资源及数据保真    | [三资源和第四资源](../../tests/multi-resource.test.mjs) · [HTTP 与 JSON](../../tests/json-parity.test.mjs) · [SQLite 查询](../../tests/catalog.test.mjs)                                                                  | 同名跨 resource、同类型同名不同 GUID、GUID 查询、官方字段、禁用、RSC、同 definition 的 consent 联合筛选、family 配对及空 scope 均在测试中覆盖。单条清单实跑导入返回含一项的 `resources`。SQLite/JSON 的 `custom-categories` 精确 value 规则在测试中通过，未知模式的 CLI 导入和导出退出 1。 |
| 公开入口与架构      | [依赖检查](../../scripts/check-boundaries.mjs) · [CatalogReader](../../apps/api/src/catalog/read/catalog-reader.ts) · [HTTP client](../../catalog/api-client/src/index.ts) · [中立 UI 入口](../../common/ui/src/index.ts) | 独立审查核对迁移后的 workspace、CommonJS SQLite API、ESM 发布和浏览器入口。查询核心与 ETL 分离，SQLite 读取经 DI，浏览器产物边界及共享 UI 的中立注入通过检查。                                                                                                                             |
| 响应和版本          | [五路由响应校验](../../tests/client.test.mjs) · [活动版本并发切换](../../tests/catalog.test.mjs)                                                                                                                          | 五路由的损坏成功响应均被拒绝。SQLite 损坏定义拒绝返回正常数据。两个 SQLite 连接并发发布时，已固定版本的五个路由返回原版正文和来源，后续请求读取新版本。                                                                                                                                    |
| schema 及精简字段   | [JSON client schema 校验](../../tests/json-client.test.mjs)                                                                                                                                                               | 对 schema 1/2 各修改 manifest 和快照，快照场景重新计算 artifact SHA-256。四种组合离线校验均为 `unsupported-schema`，CLI 退出 1，JSON client 单测同样拒绝。完整默认快照 1,917 条 definition 均以 `adminConsentRequired` 记录按类型和 consent 得出的判定。                                   |
| 两宿主两模式        | `CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341 npm run test:browser` · [网站构建对照](../../tests/browser/website-config.spec.ts) · [SPFx 包本地模拟](../../tests/browser/spfx-config.spec.ts)                    | 完整重跑 43 项通过，单条与四资源两项按各自清单补跑通过。比较真实 Nest 与静态快照的筛选、计数和详情，覆盖页面错误、键盘、窄栏、减少动画、实例隔离、配置重载、取消及回退。进入 resource 时仅请求一次 family、切换 category 或筛选不重取。JSON 普通查询复用指针和快照。                       |
| 停止 Nest 后的 JSON | 停止独立 Nest，确认健康端口不可连接。使用 `VITE_CATALOG_SOURCE=json` 和 `VITE_CATALOG_MANIFEST_PATH=/catalog/current.json` 构建网站，将指针与快照放在静态生产目录。                                                       | Chromium 从 Home 进入 Exchange，选 Mail，搜索并打开 `Mail.Read`，确认 GUID。Network 仅有静态站 origin，目录仅两次请求。SPFx 模拟宿主另覆盖 JSON 不连接 API。                                                                                                                               |
| 实际环境            | [人工验收清单](spfx-json-5-human-review.md)                                                                                                                                                                               | 测试租户、实际 ACL、升级、回退和目标负载待验。                                                                                                                                                                                                                                             |

首次完整 Chromium 运行有一项在清除搜索后停在 Home，结果为 42 通过、2 条件跳过、1 失败。失败用例隔离连跑 8 次通过，完整套件再跑通过。本轮未定位该次偶发导航的原因。

| 生成时间 UTC             | schema | Artifact version                                                   | 快照 SHA-256                                                       |
| ------------------------ | ------ | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| 2026-11-19T00:00:00.000Z | 3      | `651f90f6805919abb80ac620a5b9ceabd53e1f31c44ebae19601723b91467083` | `738e32aaf5aedbc9e709c1a91584ab717bcd4e3b13648873faeefc7734829f1c` |
| 2026-11-20T00:00:00.000Z | 3      | `e4235a34a362abdbf9200ac4be7be7886cba34bf1ac3124a55d72bd6908df61f` | `1e8e00c6b0ba7c741a00745b7e72803bdf92c232b6ce9090b82a9bebf11d9ae4` |

模拟 SharePoint 刷新时，旧 schema 2 指针触发可见错误，保留 20 日版本。换回 19 日已校验指针后，来源时间更新，展开状态及刷新焦点保留。实际文档库上传和 ACL 待验。

## SPFx 生产包

`apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg` 是唯一包，131,619 字节。本次构建的 ZIP SHA-256 为 `db29354198d308e762259f7fb0329e21945870e50f2548faa02f890d242218ec`，`unzip -t` 通过。

- AppManifest solution `6b548792-d67e-40d6-8bea-9050d4a80656`，版本 `1.3.0.0`。
- 唯一 WebPart XML 与构建 manifest 的组件 ID 为 `125b85bf-862e-4c47-b499-c56fc875169c`，版本 `0.2.0`。支持 `SharePointWebPart` 和 `SharePointFullPage`。React / ReactDOM 由宿主提供，版本均为 `18.3.1`。
- 包中的唯一 JS 与 Chromium 模拟宿主使用的生产 AMD bundle 摘要相同，为 `5c1c528751cb88f75031097808ba9564859d56793e57d3a3df9f9df8ff2c828f`。

## 读取性能

[复验与增长样本](spfx-json-5/read-benchmark.md)包含同库对照 PR #19 `29f9b5a` 与 main 的 9 路径、四种独立增长样本、并发 1/8/32、试验索引、真实 CLI 导入和离线 gzip。默认同库的 SQL 次数和驱动返回行一致。目标部署预算未知，索引和快照分片决策保留到实际负载验收。
