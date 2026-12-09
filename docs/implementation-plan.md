# Implementation plan

[V1 基线 #2](https://github.com/VigilanteWang/graphpermlist/issues/2) 已关闭。以下记录 V1 的交付、取舍与证据。当前操作从[项目 README](../README.md)进入。

## Current SharePoint JSON increment

[SharePoint JSON 增量计划](sharepoint-json-plan.md)维护当前范围、阶段和交接。自定义分类清单统一使用 `classification.mode: "custom-categories"`。默认输入修复与前序 Issue 的关闭条件见 [main 基线](sharepoint-json-plan.md#main-baseline-and-stage-gates)。阶段 5 从包含 PR #21 的 `fa28e28` 复验，证据见 [#15 验收记录](verification/spfx-json-5.md)。真实 SharePoint 运行依照[阶段 5 人工清单](verification/spfx-json-5-human-review.md)在获授权的指定测试环境验收。

分类清单调整后，`npm run typecheck` 和 113 项 Node 测试通过。隔离清单检查确认支持 `custom-categories`，未知模式返回分类规则校验错误。

## Stages and workflow

| V1 阶段 | 合并记录 | 交付与证据 |
| --- | --- | --- |
| [#3 工程骨架](https://github.com/VigilanteWang/graphpermlist/issues/3) | [PR #7](https://github.com/VigilanteWang/graphpermlist/pull/7)，`81682a9` | 初始化共享契约、Nest/SQLite、Vite 和 SPFx。干净安装、四路由骨架、6 项 Node 与 2 项 Chromium 通过。Heft 在 npm hoisting 下使用 workspace 固定工具和 `--unmanaged`。[阶段记录](verification/phase-1.md) |
| [#4 导入和 HTTP API](https://github.com/VigilanteWang/graphpermlist/issues/4) | [PR #8](https://github.com/VigilanteWang/graphpermlist/pull/8)，`b13d5c9` | 引入显式迁移、事务导入和活动版本复用。隔离库导入 Graph 1,664 条 definitions，排除 60 条 RSC，14 项 Node 及 2 项 Chromium 通过。CLI 初始化失败时固定错误输出，避免泄露路径。[阶段记录](verification/phase-2.md) · [人工清单](verification/phase-2-human-review.md) |
| [#5 共享 UI](https://github.com/VigilanteWang/graphpermlist/issues/5) | [PR #9](https://github.com/VigilanteWang/graphpermlist/pull/9)，`53d85a1` | Vite 与 SPFx 共用界面，补齐搜索状态共享、稳定布局和固定侧栏。用真实导入的本地 Nest API 回归 Chromium。[阶段记录](verification/phase-3.md) · [人工清单](verification/phase-3-human-review.md) |
| [#6 交付审查](https://github.com/VigilanteWang/graphpermlist/issues/6) | [PR #10](https://github.com/VigilanteWang/graphpermlist/pull/10)，`c6310f3` | 独立审查复现返回焦点失败并修复，完成干净构建、SQLite/API/UI 回归与 #2 验收映射。真实 SharePoint 页面、双宿主对照、其他平台及托管 CI 当时均未验证。[阶段记录](verification/phase-4.md) · [人工清单](verification/phase-4-human-review.md) |

## Compatibility decisions

- V1 使用 Nest 默认 Express、TypeORM + better-sqlite3 和版本化 SQLite 迁移。底层以 resource、version、type 和 GUID 保存 definitions。UI 按 permission value 合并，同一 definition 上应用类型与 consent 筛选。外部 SQL 驱动和部署留作单独范围。
- Vite 和 SPFx 分别构建，共享 Fluent UI v9 与 React 18.3.1。SPFx 1.24.1 使用独立 Heft rig。历史 React 依赖检查区分宿主 externals 和 SDK 内部依赖。对应 TypeScript 模块设置和浏览器构建目标见[当时的 README](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/README.md#typescript-与浏览器兼容基线)。
- V1 保留 189 条保守归入 Uncategorized 的 Graph definitions。family 数组改写逐项对比了 341 条 family 映射、8 条精确覆盖及 1,664 条 definitions，结果和分类摘要一致。[阶段 2 补充](verification/phase-2.md)
- V1 后曾研究双 SPFx 包，比较统一升级与分开发布的影响。后续父需求选择一包两模式，研究记录保留在[固定提交](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/implementation-plan.md#research-follow-up-spfx-solution-boundaries--2026-11-17)。

## Human review at every stage completion

阶段清单应记录实际提交、环境、步骤、预期与观察结果，以及未验范围。核对前置阶段在 main 上的代码和证据后，再开始已经授权的阶段。人工评审区分隔离数据、生产包检查和真实宿主运行，保留可复现的脱敏证据。

更早的命令流水、研究和实施决策可在[压缩前的实施计划](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/implementation-plan.md)查阅。
