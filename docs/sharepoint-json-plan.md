# SharePoint JSON increment

[父需求 #11](https://github.com/VigilanteWang/graphpermlist/issues/11)保留网站和 API，并给网站与 SharePoint 增加静态 JSON 目录。V1 的交付与历史验收见[实施计划](implementation-plan.md)。

## Sequential stages

| 阶段                                                            | 交付                                                                                                                                             | 验收入口                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| [#12](https://github.com/VigilanteWang/graphpermlist/issues/12) | 中立契约、纯查询与两个 HTTP 宿主的回归，已由 [PR #16](https://github.com/VigilanteWang/graphpermlist/pull/16) 合入                               | [阶段 1 证据](#stage-1-baseline-and-verification--2026-11-17) |
| [#13](https://github.com/VigilanteWang/graphpermlist/issues/13) | 离线发布与 JSON client，已由 [PR #17](https://github.com/VigilanteWang/graphpermlist/pull/17) 合入                                               | [阶段 2 证据](#stage-2-delivery-and-verification)             |
| [#18](https://github.com/VigilanteWang/graphpermlist/issues/18) | 模块边界、按需读库、三资源及 schema 2 历史交付，[PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19) 已合入，默认输入已在阶段 5 复验 | [阶段 3 证据](#stage-3-delivery-and-verification--18)         |
| [#14](https://github.com/VigilanteWang/graphpermlist/issues/14) | 网站和 SPFx 按配置选源、SharePoint 文件读取、该阶段使用 schema 3，[PR #21](https://github.com/VigilanteWang/graphpermlist/pull/21) 已合入        | [当前包及本地证据](#stage-4-host-configuration--14)           |
| [#15](https://github.com/VigilanteWang/graphpermlist/issues/15) | 最终回归和真实 SharePoint 验收                                                                                                                   | [阶段 5 证据](#stage-5-final-acceptance--15)                  |

## Main baseline and stage gates

PR #21 合入前，远端 `main` 为 [`b03993c`](https://github.com/VigilanteWang/graphpermlist/commit/b03993cd4f1cd1b187190c9dcf0890f5a1a86202)，即 PR #19 的合并提交。本次逐一计算该树的三份默认源文件，摘要均与清单不符。默认加载器返回 `Permissions input SHA256 mismatch`。原因是 `cc138c6` 重排了 JSON，解析内容与原版一致，字节却发生变化。默认 SQLite 导入和 JSON 导出共用同一个源校验入口。早期 PR #19 复核在 [`8764f45`](https://github.com/VigilanteWang/graphpermlist/commit/8764f453606930800643b72231386fb0d97fe483) 记录迁移成功、默认导入与导出失败、Node 100 通过和 5 个摘要相关失败（含父项）。

PR #21 的首个提交 [`25a6385`](https://github.com/VigilanteWang/graphpermlist/commit/25a6385) 已在该分支恢复清单固定的源字节。PR #21 已合入远端 `main`（`fa28e28`）。#15 以该提交的干净副本通过两项迁移、两次默认导入、默认发布及显式校验。此前的源摘要阻塞已解除。[本次验收证据](verification/spfx-json-5.md)

## Product and code boundaries

网站与现有 SPFx 共用注入 `CatalogClient` 的 UI，保留一套 SPFx solution、Web Part 和包的既有身份。选源、React root、主题和 SharePoint 身份留在宿主。API 和 JSON 都提供五个目录查询。查询复用纯规则，ETL 的建模同时供 SQLite 导入与 JSON 发布。Node I/O、写入建模、数据库与身份模块不进入浏览器依赖。网站和 SharePoint 选源、权限、配置范围与回退见[宿主手册](catalog-hosts.md)。

HTTP 保留显式迁移、活动版本和按请求读取路径。JSON 用免 API 的静态发布路径。两者的同名合并、definition 筛选和计数规则见 [API README](../apps/api/README.md)与[分类配置](../data/README.md#登记已审查的新-resource)。租户授权、在线采集、RSC UI、额外身份注册和客户 Azure 资源在范围之外。

## JSON publication contract

当前 manifest 与快照使用 schema 6。API 和 JSON definition 都使用 `adminConsentRequired` 表示 admin consent，并提供三项独立的审批值。[API 查询结果](../apps/api/README.md#fields-and-counts) · [读取端和快照的配对切换](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)

`current.json` 存储版本、同目录快照文件名和快照原始字节 SHA-256。各 resource 记录源摘要、分类及排除的 RSC 数量。生成时间与数据库导入时间各自记录。校验包括字段和引用、文件路径、版本和摘要。JSON client 在会话内复用完全校验过的快照，刷新失败时保留上一份。发布物与独立选源文件的操作详见[离线生成、校验与回退](catalog-operations.md#offline-json-publication)。

## Stage 1 baseline and verification — 2026-11-17

[`ac70855`](https://github.com/VigilanteWang/graphpermlist/commit/ac70855115ed9dc53668e4e265bffaf6bd0d78c2) 提取中立契约与同源编译的 ESM/CommonJS 查询核心。主机继续走 HTTP，SQLite 与四路由行为保持。Node 22.16.0 / npm 10.9.2 在 macOS arm64 上完成干净构建、26 项 Node、26 项 Chromium、历史独立 `check:react` 和共享依赖检查。历史 `npm run verify:data` 检查源摘要及数量，保留[同字节输出](verification/clean-data.log.txt)。旧运行脚本复核 SQLite 四路由、错误与 CORS。[日志、脚本和包摘要](verification/spfx-json-1/) · [历史人工清单](verification/spfx-json-1-human-review.md) · [当时的命令和限制](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/sharepoint-json-plan.md#stage-1-results)

### #12 follow-up: component-local folders and Fluent UI — 2026-11-18

[`908c31a`](https://github.com/VigilanteWang/graphpermlist/commit/908c31a6246e8628cbd0b0e1bf7f012ffad762f5) 按功能归置共享 UI 并使用 Fluent 控件，保留两个公开出口、键盘与状态生命周期。契约随后按传输职责拆分。历史布局、Fluent 审核、失败排查和复验见[固定记录](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/sharepoint-json-plan.md#12-follow-up-component-local-folders-and-fluent-ui--2026-11-18)。现行规则见[共享 UI README](../common/ui/README.md)。

## Stage 2 delivery and verification

[`403fa66`](https://github.com/VigilanteWang/graphpermlist/commit/403fa662858628b6befd1effa039627de4c10d02) 交付 Graph 单资源 schema 1 发布和 JSON client，正式宿主保持 API。校验、纯查询与建模分层，按同一输入对照当时的 HTTP 四路由。89 项 Node、生产构建与当时独立边界检查通过。固定时间快照、实际 Chromium、安装环境、预期与限制记录在[历史命令与结果](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/sharepoint-json-plan.md#commands-and-results)及 [#13 清单](https://github.com/VigilanteWang/graphpermlist/issues/13#issuecomment-7015149708)。

## Stage 3 delivery and verification — #18

PR #19 将查询、JSON 校验、ETL 与 SQLite 读写分开，统一用资源清单导入和生成发布物，移除独立 `verify:data` 和 `sanitize:data`。Graph 用 category → family，Power BI 与 SharePoint 直接浏览 family。单项与多项使用同一个 Home 和查询契约。schema 2 是本阶段的历史交付，schema 1 在本阶段退役。早期匹配源清单上完成 SQLite 版本复用、固定时间发布、Graph-only 与合成第四资源浏览测试。最终合并提交的默认源限制见 [main 基线](#main-baseline-and-stage-gates)。

[历史人工清单](verification/spfx-json-3-human-review.md) · [完整阶段记录](https://github.com/VigilanteWang/graphpermlist/blob/8764f453606930800643b72231386fb0d97fe483/docs/sharepoint-json-plan.md#stage-3-delivery-and-verification--18) · [阶段 Issue 验收评论](https://github.com/VigilanteWang/graphpermlist/issues/18#issuecomment-7210533618)

### On-demand catalog reads — #18

`CatalogReader` 先固定活动版本，再以 SQLite 聚合、窄列候选或详情索引响应当前请求。新增 `families` 路由，UI 进入 resource 时读取，分类切换时本地筛选选项。[`16dea23` 的请求与人工检查](https://github.com/VigilanteWang/graphpermlist/blob/16dea237b24f9a427f4b1616303af54e5730400b/docs/verification/spfx-json-3-human-review.md#on-demand-reads)

#### Default catalog measurements

`16dea23` 同库对照 30 个 HTTP 结果，Home 从 10 条 SQL / 2,421 行降至 2 / 6，Graph 无关键词分类从 4 / 2,088 降至 3 / 35。Graph family 列表返回 22,756 字节。合成放大样本中 scoped 查询可受益于候选索引，宽关键词仍需匹配大量候选，本阶段沿用既有 SQLite schema。负载、样本和候选索引消耗详见[历史测量](https://github.com/VigilanteWang/graphpermlist/blob/16dea237b24f9a427f4b1616303af54e5730400b/docs/sharepoint-json-plan.md#default-catalog-measurements)。

### Type narrowing at catalog boundaries

[`8764f45` 验证记录](https://github.com/VigilanteWang/graphpermlist/blob/8764f453606930800643b72231386fb0d97fe483/docs/sharepoint-json-plan.md#type-narrowing-at-catalog-boundaries)涵盖源清单和字段、SQLite definition、五条 HTTP 响应以及 JSON 边界的校验与类型收窄。

## Stage 4 host configuration — #14

[`9e831c0`](https://github.com/VigilanteWang/graphpermlist/commit/9e831c06756c176de1e020ef7a81fa32b2742148) 实现两宿主选源与 SharePoint 文件传输。SPFx 配置路径留空时沿用 `apiBaseUrl`，外置配置失败时报告错误并支持重试。File loader 使用当前用户的 SPHttpClient，限制路径和重定向。会话中复用校验快照。初次交付的 schema 2、本地 43 项默认 Chromium、105 项 Node、solution 1.1.0.0、快照和 ZIP 摘要保留在[原提交的验收记录](https://github.com/VigilanteWang/graphpermlist/blob/9e831c06756c176de1e020ef7a81fa32b2742148/docs/sharepoint-json-plan.md#stage-4-host-configuration--14)。

PR #21 后续包含 schema 3、共享分类、VS Code 双模式、默认 SharePoint 发布目录、导航页脚标签和 Single Part App Page 支持。清单中的自定义分类统一使用 `classification.mode: "custom-categories"`。网站支持同源 `/api/v1`，刷新后保留已展开的来源详情及刷新按钮焦点。见[宿主手册](catalog-hosts.md)、[数据说明](../data/README.md)和[目录操作](catalog-operations.md)。

### Handoff verification — 2026-12-09

在 macOS arm64 上，从 `d391d57` 的干净副本加入本次纳入的源码和测试修复，使用 Node 22.16.0 / npm 10.9.2。证据对应 PR #21 的本次交接，历史阶段的命令和结果不在此复跑。

| 实际检查                                                                               | 结果                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`、`npm run typecheck`、`npm test`、`npm run build`                             | 干净安装、类型检查、113 项 Node 和完整生产构建通过。构建执行 React、共享依赖、SPFx 产物检查。核对修改文件的中文模块头、声明注释与关键规则，Graph 术语保持英文。                                                                                                                                                                                       |
| 隔离 `npm run db:migrate` 和两次默认 `npm run import:data`                             | 应用两项迁移。首次三资源分别导入 1,664、204、49 条，第二次三个活动版本均复用。                                                                                                                                                                                                                                                                        |
| `npm run export:json`、`npm run verify:json -- --output ./release/permissions/catalog` | 默认布局生成 `source.json`、指针和快照，验证通过。省略校验输出目录会返回用法错误。                                                                                                                                                                                                                                                                    |
| 网站配置示例                                                                           | 生产 JSON 构建后复制指针与匹配快照，目标目录校验通过。按 VS Code 的 `vscode-json` 模式启动 Vite，`/current.json` 和快照响应均与默认发布物逐字节一致。VS Code 调试断点本次未验证。                                                                                                                                                                     |
| 两份固定时间发布并分别验证                                                             | 均为 schema 3，2,003,358 字节，1,917 条普通 definitions，4 条禁用，60 条 RSC 排除。生成时间、命令与 SHA-256 见[人工清单第 1 项](verification/spfx-json-4-human-review.md)。                                                                                                                                                                           |
| `npm run test:browser`，独立 loopback 端口                                             | 43 项通过，按清单跳过 2 项。Graph-only 和合成第四资源分别补跑所对应的 1 项，均通过。测试包括生产网站同源 API、生产 AMD Web Part 模拟宿主和键盘刷新回退。首次沙箱内启动失败，macOS 拒绝 Chromium MachPort。放行 Chromium 进程后完整运行通过。                                                                                                          |
| SPFx ZIP 与浏览器产物                                                                  | 唯一包 131,621 字节，SHA-256 为 `9e833b81cad2ce58ba3d209367de583a4f32df25fa1cfcef4c1b1c4171bfc2a0`。AppManifest 检出 solution `1.3.0.0`，Web Part XML 检出组件 `0.2.0`，两项 ID 与现有配置相同，支持 `SharePointWebPart` 和 `SharePointFullPage`，React externals 为 `18.3.1`。唯一 JS 资产与浏览器使用的 AMD bundle 字节一致。ZIP 摘要对应此次构建。 |

[阶段验收目录](verification/) 保留每次执行的独立记录。[整理前的验证记录](https://github.com/VigilanteWang/graphpermlist/blob/f50c87b23e1cf54a8547c38b75a8d6fd98dcc016/docs/sharepoint-json-plan.md)保留当时的完整结果。删除七组共 10 个字节重复副本后，阶段 2 与 JSON 阶段 1 引用原 `clean-*` 日志，阶段 4 引用[阶段 3 日志和窄栏截图](verification/phase-3/)。首轮构建日志、结构化命令记录、历史运行脚本及独有证据继续保留。

### Tenant acceptance boundary

- **基线**。确认 PR #21 进入更新后的 main，从干净目录按[当前清单](verification/spfx-json-4-human-review.md)复跑默认迁移和两次导入、默认导出与校验、两份固定时间的 schema 3 及两宿主本地对比。记录提交、版本复用、摘要和包信息。
- **两种宿主的目录查询**。用同一提交的前端与 API 验证五个目录路由，在网站和 SharePoint 核对选源与查询结果。验证配置重载及 schema 3 快照切换和回退。
- **实际 SharePoint**。在获授权测试租户核对 App Catalog 安装、普通页面中不同配置的两个实例、Single Part App Page 选择器和页面转换后的属性与选源。用具有不同访问权限的账号核对 SPHttpClient 响应流、同源跨站 ACL、登录过期、401/403/404、API TLS/CORS、主题、窄栏、焦点和卸载。
- **目标负载**。记录冷加载体积、请求数、文件读取和校验时间，以及 API 延迟、SQL/driver rows、CPU 与内存。对照[历史同库和增长样本](#default-catalog-measurements)。[#20](https://github.com/VigilanteWang/graphpermlist/issues/20) 的 API client 实例内查询缓存独立跟踪。

[当前审阅清单](verification/spfx-json-4-human-review.md) · [#15 验收 Issue](https://github.com/VigilanteWang/graphpermlist/issues/15) · [压缩前完整计划](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/sharepoint-json-plan.md)

## Stage 5 final acceptance — #15

阶段 5 独立复核 #18 的模块迁移、按需读取、多资源和公开出口，以及 #14 的配置选源、共享 UI 和包身份。修复默认 JSON 发布在选源文件写入失败后仍推进指针的问题，记录 JSON 跨 schema 回退步骤。

[命令、结果及读性能](verification/spfx-json-5.md) · [真实环境人工清单](verification/spfx-json-5-human-review.md) · [#15 验收记录](https://github.com/VigilanteWang/graphpermlist/issues/15)

PR #22 审查修复在 `42e4dea` 的隔离副本通过 `npm ci`、`npm run typecheck`、`npm test`（113 项）及 `npm run build`，SPFx 包通过产物边界和 ZIP 完整性检查。`npm run test:browser -- tests/browser/spfx-config.spec.ts` 在初次沙箱拒绝 Chromium 启动后重跑，4 项均通过。真实 SharePoint 仍按人工清单验收。
