# Implementation plan

## Permission approval increment

[父需求 #23](https://github.com/VigilanteWang/graphpermlist/issues/23)由三个阶段交付。远端 `main` 的 `0e821a8` 合入 [PR #28](https://github.com/VigilanteWang/graphpermlist/pull/28)，包含 [#24 首页与导航](https://github.com/VigilanteWang/graphpermlist/issues/24)、[#25 审批数据链路](https://github.com/VigilanteWang/graphpermlist/issues/25)，以及目录模型、JSON client 和发布物读取包拆分。开放的 [PR #29](https://github.com/VigilanteWang/graphpermlist/pull/29) 从该基线继续交付 [#26 Permission 列表与详情](https://github.com/VigilanteWang/graphpermlist/issues/26)，远端分支为 `codex/permission-approval-ui`。

- **数据契约**。SQLite 与 JSON 使用同一批目录模型。API 与 schema 6 快照按 definition 提供三个可空审批字段。重建数据和发布步骤见[目录操作手册](catalog-operations.md)，字段匹配规则见[数据说明](../data/README.md#permission-approvals-csv)。
- **列表与详情**。共享 UI 按可见 definition 展示审批状态，详情保留同名的全部 definitions。筛选、重置、卡片图标、焦点和复制反馈见[共享 UI README](../common/ui/README.md)。
- **交接**。正式审批 CSV 与真实 SharePoint 页面待验。按[本地回归](catalog-operations.md#local-verification)准备构建，并按[宿主检查步骤](catalog-hosts.md#sharepoint-runtime-checks)记录真实页面结果。审批相关浏览器用例需显式提供模拟 CSV。 [定向复验命令](../common/ui/README.md#接入与验证)
- **后续规划**。[Product Icon 接入计划](card-product-icons/README.md)记录待实施的素材映射、构建和人工放图步骤。

## Stages and workflow

- Start each authorized stage from a verified `main` baseline and link the governing issue and pull request. Record the revision, commands, observed results, and next handoff.
- Record isolated data checks, SPFx package inspection, and SharePoint runtime results separately. Use the current operation and host guides for repeatable checks.

文档整理复验通过：`npm run build:shared`、`npm run build:api`、隔离库迁移与两次导入、本地五个目录查询，以及隔离目录的 schema 6 导出和校验。默认清单共 1,917 条 definitions，第二次导入复用三个活动版本。本次检查了文档中的浏览器用例筛选，真实 SharePoint 验收另行记录。

| 历史交付                                | 记录                                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1 工程骨架、SQLite/API、共享 UI 与交付 | [父需求 #2](https://github.com/VigilanteWang/graphpermlist/issues/2) · [阶段记录](https://github.com/VigilanteWang/graphpermlist/blob/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/implementation-plan.md#stages-and-workflow)                                                             |
| 单一 SPFx 包、网站与 SharePoint 选源    | [父需求 #11](https://github.com/VigilanteWang/graphpermlist/issues/11) · [阶段计划](https://github.com/VigilanteWang/graphpermlist/blob/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/sharepoint-json-plan.md) · [验收与读取性能](https://github.com/VigilanteWang/graphpermlist/issues/15) |
| 历次本地验收报告、日志、截图和性能基准  | [固定提交中的证据目录](https://github.com/VigilanteWang/graphpermlist/tree/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/verification)                                                                                                                                                      |
| 审批链路与共用包拆分复验                | [PR #28](https://github.com/VigilanteWang/graphpermlist/pull/28) · [PR #29 分支的阶段记录](https://github.com/VigilanteWang/graphpermlist/blob/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/implementation-plan.md#permission-approval-increment)                                          |
