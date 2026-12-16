# 需求与源码基线

这份摘要收录父需求 #23、首页 #24 和卡片图标 #26 中与本次工作有关的内容。编号仅供追溯。当前任务由人工下载 SVG，agent 先完成无素材也能运行的接入流程。本次选图规则适用于全部已映射卡片，包括跨产品和概念分类。

## 要保留的行为

- **父需求**。Vite 与 SPFx 共用同一套 Fluent UI v9 界面。API 和 JSON 数据源显示同样的卡片。图标随应用打包，不请求外部图标服务，不依赖租户文件或修改目录数据。
- **首页**。按目录实际返回的 resource 显示卡片，保留云标识、快照刷新、导航、文字和计数。点击 Microsoft Graph 先选 category，SharePoint 和 Power BI 直接浏览 family。新增 resource 仍可进入，不因缺少图标被过滤。
- **图标**。三个已知 resource 和 Graph 分类在右下角显示图标。两处 SharePoint 共用一个文件。保持比例、辨识度和原色。图标只作装饰，不增加读屏名称、焦点或独立点击目标。窄布局不得遮挡标题、说明、permissions 和 definitions。
- **素材**。优先采用符合卡片含义的官方产品 SVG。没有对应产品 SVG 时，直接以 JSX 渲染现有 Fluent UI 图标组件，无需下载任何替代文件。候选链接、PNG 示例和品牌指南中的图形均不能直接作为已确认可分发的 SVG。人工确认后才放入构建目录。

## 在本地查什么

| 本地入口 | 当前行为与修改边界 |
| --- | --- |
| [ResourceCards.tsx](../../common/ui/src/explorer/HomePage/components/ResourceCards.tsx) | `resourceCards` 用小写 Resource App ID 查找短名、说明和 Fluent 组件。三者分别使用 BranchRegular、DocumentFolderRegular、ChartMultipleRegular。保留 `Browse …`、aria-describedby 和 onBrowse。 |
| [CategoryCards.tsx](../../common/ui/src/explorer/ExplorerShell/components/CategoryCards.tsx) | 仅当 resourceId 对应 Graph 时查 `categoryCardIcons`。保留 `Open …`、onOpen 和用于返回定位的 data-category。 |
| [ID 常量](../../common/contracts/src/constants.ts) · [Graph 分类定义](../../catalog/etl/src/transform/graph-classification.ts) | 核对 [20 行映射](manual.md)。Intune 的 key 是 devices-windows，SharePoint 是 sharepoint-onedrive，Uncategorized 对应 UNCATEGORIZED_CATEGORY。 |
| [Card.styles.ts](../../common/ui/src/explorer/components/Card.styles.ts) | 当前卡片最小列宽 230px，间距 16px，页脚左侧两行计数，右侧图标 40px。保留极窄容器单列和长文案增高行为。 |
| [根脚本](../../package.json) · [UI 脚本](../../common/ui/package.json) · [边界检查](../../scripts/check-boundaries.mjs) | build:shared 编译 @graph/ui，两个宿主消费 dist。直接调宿主构建时应先更新共享产物。Node 生成脚本不能被浏览器代码导入。 |

## 验收定位

1. 在 [shell.spec.ts](../../tests/browser/shell.spec.ts) 检查 320px 和宽屏下的键盘访问。在 [catalog.spec.ts](../../tests/browser/catalog.spec.ts) 验证筛选后计数及返回分类的焦点。
2. 在 [website-config.spec.ts](../../tests/browser/website-config.spec.ts) 复核生产 Web API 和 JSON 两种选源。在 [spfx-config.spec.ts](../../tests/browser/spfx-config.spec.ts) 复核本地 SPFx。空目录时检查现有 JSX 组件生成的内联 SVG，并确认没有图标 img，只有 sharepoint.svg 时检查两处图片均能解码且内容一致。全量映射用测试逐键检查，目录里没有数据的分类无需强行显示。
3. 检查 `apps/web/dist/` 和 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`。将后者作为 ZIP 检查 AppManifest.xml、唯一的 WebPart_*.xml 和打包脚本，对照 [solution 配置](../../apps/spfx/config/package-solution.json) 及构建前的组件 ID。真实租户显示情况单独留待授权验证。
4. 交接时列出实际测试的素材组合、各宿主结果、未放置的文件名和未完成检查。若无法访问 GitHub，将复验步骤和结果保存在本地实施记录，注明远端状态未核实。
