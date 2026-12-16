# 人工放图与预览

从仓库根目录进入 **`common/ui/src/assets/product-icons/`**。只在这一层放入产品 SVG，首页和分类共用，无需复制到 Web、SPFx、`dist` 或 SharePoint 文档库。

1. 从微软官方来源手动下载原始产品 SVG。确认图标可用于该场景并随应用分发，在目录的 `README.md` 中按文件记录原文件名、来源链接、适用条款链接及核实结果。用途未确认或只有 PNG 时先留空。不要改扩展名、描摹或把位图包进 SVG。
2. 按下表重命名并放入目录。使用小写英文和半角连字符，避免双重扩展名。找不到对应的产品 SVG 就跳过该文件，界面会直接用 JSX 渲染下表中的 Fluent UI 组件。无需下载 Fluent 图标。产品素材详见[候选来源和登记模板](sources.md)。下表只规定目标文件名，不表示已经找到对应素材或取得使用许可。
3. 已有 API 在运行时，在仓库根目录运行下方命令。首次准备环境按[宿主说明](../catalog-hosts.md)和[目录操作说明](../catalog-operations.md)配置 Node、npm 和可用的 API 或 JSON 数据源，干净安装使用 `npm ci`。

```bash
npm run build:shared
npm run dev:web
```

   如已有可用的本地 JSON 快照，可将第二条命令换成 `VITE_CATALOG_SOURCE=json VITE_API_BASE_URL= VITE_CATALOG_MANIFEST_PATH=/current.json npm run dev -w @graph/web -- --mode vscode-json`。首次生成快照见[仓库 README](../../README.md)。只换图时无需重新导入数据或导出快照。

4. 查看构建输出中的产品 SVG 和 JSX 使用清单。打开终端显示的 Web 地址，先看首页，再进入 Microsoft Graph。比如只放入 `common/ui/src/assets/product-icons/sharepoint.svg` 时，两处 SharePoint 卡片右下角都应出现同一图标，其余卡片保持原样。若分类未显示，先确认当前目录有该分类并清除筛选。
5. 替换时覆盖同名文件，恢复默认图标时移走该文件。停止开发服务后重复第 3、4 步。需要交付两个宿主时运行 `npm run build`，核对新包。已部署的 Web 和 SharePoint 页面不会自动更新，发布与部署另行授权。

### 文件名对照表

首页 3 个位置，Graph 分类 17 个位置，SharePoint 共用一份文件，最多可放 19 份产品 SVG，无需全部备齐。页面名称仅供人工识别。

| 页面 | 卡片文字 | 代码匹配键 | 目标文件名 | 无产品 SVG 时的 JSX 组件 |
| --- | --- | --- | --- | --- |
| 首页 | Microsoft Graph | `GRAPH_APP_ID` | `microsoft-graph.svg` | `BranchRegular` |
| 首页 | SharePoint | `SHAREPOINT_APP_ID` | `sharepoint.svg` | `DocumentFolderRegular` |
| 首页 | Power BI | `POWER_BI_APP_ID` | `power-bi.svg` | `ChartMultipleRegular` |
| Graph | Entra ID | `entra` | `entra.svg` | `OrganizationRegular` |
| Graph | Exchange | `exchange` | `exchange.svg` | `MailRegular` |
| Graph | SharePoint | `sharepoint-onedrive` | `sharepoint.svg` | `DocumentFolderRegular` |
| Graph | Teams | `teams` | `teams.svg` | `PeopleTeamRegular` |
| Graph | Copilot | `copilot` | `copilot.svg` | `SparkleRegular` |
| Graph | Security & Compliance | `security-compliance` | `security-compliance.svg` | `ShieldCheckmarkRegular` |
| Graph | Intune | `devices-windows` | `intune.svg` | `PhoneLaptopRegular` |
| Graph | Search | `search` | `search.svg` | `SearchRegular` |
| Graph | Viva | `viva` | `viva.svg` | `PeopleCommunityRegular` |
| Graph | Education | `education` | `education.svg` | `HatGraduationRegular` |
| Graph | Tasks | `tasks` | `tasks.svg` | `ClipboardTaskRegular` |
| Graph | OneNote | `onenote` | `onenote.svg` | `NotebookRegular` |
| Graph | Bookings | `bookings` | `bookings.svg` | `CalendarClockRegular` |
| Graph | Universal Print | `print` | `universal-print.svg` | `PrintRegular` |
| Graph | Platform | `platform` | `platform.svg` | `AppsRegular` |
| Graph | OpenID | `openid` | `openid.svg` | `PersonKeyRegular` |
| Graph | Uncategorized | `uncategorized` | `uncategorized.svg` | `TagRegular` |
