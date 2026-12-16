# 首页与 Graph 分类卡片的 Product Icon 接入计划

**待实施。** 下一位 agent 的交付目标是让维护者把 SVG 放入 `common/ui/src/assets/product-icons/` 后，重新构建即可同时更新 Web 和 SPFx。即使一份正式素材也没有，也能完成接入和本地测试。

## 从这里开始

本目录配合当前仓库源码使用。需求和验收条件已整理到本地，无需读取 GitHub issue、PR、旧提交或本次对话。外部素材链接仅供人工选图时参考。安装依赖、下载 Chromium 和远端 Git 操作仍取决于环境。

| 读者 | 本地资料 | 用途 |
| --- | --- | --- |
| 实施 agent | [需求与源码基线](baseline.md) | 确认入口、卡片现有行为和不可改变的边界 |
| 实施 agent 和维护者 | [人工放图与预览](manual.md) | 以此表为准实现 20 个位置到 19 个可选文件名的映射 |
| 人工选图人员 | [候选来源和登记模板](sources.md) | 查找原始文件、登记来源和待核实项 |

**所有卡片按同一规则选图。** 人工只下载对应的产品 SVG。只要已放入有效的产品 SVG，就优先显示它。没有对应文件时，直接在 JSX 中渲染该卡片现有的 `@fluentui/react-icons` 组件。不要下载、导出或打包独立的 Fluent System Icons SVG。两种显示方式都可作为最终验收结果。

agent 负责接入、验证、文档和交接。构建时生成模块是建议方案。正式目录只接收人工提供的产品 SVG。

## 实施步骤

1. **核对起点。** 读取仓库 [AGENTS.md](../../AGENTS.md) 和[基线说明](baseline.md)列出的本地源码。用 `git worktree list`、`git status -sb` 和 `git rev-parse HEAD` 确认主工作树、现有改动和版本。按项目规则核对远端基线。无法访问远端时记录限制，不把本地 main 当作已同步，也不要覆盖现有改动。按授权范围继续本地工作。只处理两类卡片，保留审批、工具栏和侧栏图标，保持数据契约、ETL、选源及 SPFx 标识不变。
2. **建立素材目录。** 创建 `common/ui/src/assets/product-icons/README.md`，链接[放图清单](manual.md)并复制[来源登记模板](sources.md)。允许目录中只有 README。由人工提供素材，agent 不下载、不伪造产品标识，不把测试 SVG 放入正式目录。
3. **接入构建。** [共享 UI](../../common/ui/package.json) 当前用 tsc 编译。建议在 `common/ui/scripts/` 添加 Node 生成脚本，由 UI 的 build 和 typecheck 在 tsc 前显式调用。按固定文件清单读取本地 SVG，按文件名排序，生成忽略提交的 `src/generated/productIcons.ts`，导出按文件名查询的只读映射，值为 `data:image/svg+xml;base64,...`。同一文件只编码一次。每次从头生成，空目录也输出有效空映射，移除素材后不得残留旧数据。分别列出已载入的产品 SVG 和使用 JSX 的卡片。Node 文件读取和编码只在构建时执行，两个宿主都从 UI 编译结果取图，不依赖宿主静态路径或联网。
4. **校验输入。** 用 XML 解析器检查根元素、SVG 命名空间和有效的正尺寸 viewBox。拒绝脚本、事件属性、外部资源引用、内嵌位图和非法 XML，允许文件内渐变等片段引用。发现错误文件、未知文件名或大小写不符时报告文件名和原因并中止构建，忽略 README 和系统隐藏文件。可选文件不存在时正常构建，无需告警。
5. **接入两处映射。** 在 [ResourceCards](../../common/ui/src/explorer/HomePage/components/ResourceCards.tsx) 按小写 Resource App ID、在 [CategoryCards](../../common/ui/src/explorer/ExplorerShell/components/CategoryCards.tsx) 仅对 Graph 按 category key 关联文件名。保留每个已知键对应的 Fluent UI 组件。未知 resource、未知分类以及非 Graph 的同名分类保持原有无图行为。使用 [contracts 常量](../../common/contracts/src/constants.ts)，避免依赖显示名或顺序。
6. **共用渲染。** 在两页共用的 explorer/components 中封装卡片图标。有素材时用 `<img alt="" aria-hidden="true" />` 显示生成的 URI，没有文件时只渲染 `<Icon aria-hidden="true" className={styles.icon} />`。沿用[右下角 40 × 40 样式](../../common/ui/src/explorer/components/Card.styles.ts)，设置 `object-fit: contain`，保留原色、比例及 `pointer-events: none`。保持按钮名称、描述、计数、点击和焦点恢复行为。按项目规范补中文源码注释。

## 验收和交接

- **生成器测试**。用临时目录和测试专用 SVG 验证空目录、仅 SharePoint、全量 19 份、同名替换、移除后重建及错误输入。断言两处 SharePoint 共用同一项，移走文件再构建后两处都恢复 DocumentFolderRegular 且不生成空 img。用临时副本验证完整流程，保护人工素材。
- **本地检查**。按 `.nvmrc` 和 npm 10.9.2 在根目录运行 `npm ci`、`npm run typecheck`、`npm test`、`npm run build`、`npx playwright install chromium`（尚未安装时）、`npm run test:browser`。补充 Chromium 用例，在 Web API、Web JSON 和本地 SPFx 宿主检查产品 SVG 和 Fluent UI JSX 两种状态。验证图片解码成功、无外部图标请求，320px 和常规宽度下无裁切或遮挡，点击图标区域、键盘打开和返回焦点正常。检查非 Graph 同名 key 不误配。
- **包检查**。对有素材的构建分别检查 Web 产物和解包后的 `.sppkg`，确认包含预期 SVG 数据，保留单一 Web Part 和原有标识。使用测试素材时明确标注，验收后用真实目录重建。
- **交付界限**。在 [common/ui README](../../common/ui/README.md) 链接人工步骤，在[实施记录](../implementation-plan.md)写明实际命令、结果、两种图标的实际使用情况和待核实来源。向人工交付目录路径和预览方法。使用 JSX 的卡片通过验证即可验收，无需凑齐 19 份文件。真实 SharePoint 需另行授权后验证页面能显示内嵌 SVG，单独记录结果。
