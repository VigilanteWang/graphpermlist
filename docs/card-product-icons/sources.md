# 人工选图参考与来源登记

以下是从历史素材清单（cc58eca）和原需求整理的候选线索。这里只登记产品 SVG。找不到合适的产品 SVG 时，保留现有 Fluent UI JSX，无需下载或登记替代文件。此处没有附带 SVG，也未重新核实外部链接、品牌版本或分发许可。接入代码和测试无需访问这些链接。

## 登记模板

实施时将下表复制到 `common/ui/src/assets/product-icons/README.md`。人工按[目标文件名](manual.md)逐份登记，SharePoint 只登记一次。待核实的素材先放在构建输入目录之外。有随附声明要求时，同时记录声明如何随 Web 和 SPFx 产物交付。

| 目标文件名 | 上游原文件名及版本 | 来源 URL | 条款 URL | 卡片展示及随应用分发核实结果 | 随附声明位置 | 核实日期 |
| --- | --- | --- | --- | --- | --- | --- |
| `sharepoint.svg`（示例） | 待填 | 待填 | 待填 | 待核实 | 待填 | 待填 |

## 产品素材候选

人工核对时同时关注产品版本、卡片右下角的使用场景及随两种宿主分发的条件。历史资料提到的参考文件包括 [Microsoft Trademark and Brand Guidelines](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks) · [Microsoft Fabric Assets License Agreement](https://res-1.cdn.office.net/files/fabric/assets/microsoft_fabric_assets_license_agreement_nov_2019.pdf) · [Microsoft 365 Trademark Guidelines](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/mscle/documents/presentations/FY26_Microsoft_365_trademark_guidelines.pdf)

| 页面和卡片 | 官方来源及待核实项 |
| --- | --- |
| 首页 Microsoft Graph | 官方 SDK 示例为 PNG，待确认有对应许可的原始 SVG。 [SDK 资产](https://github.com/microsoftgraph/msgraph-sdk-powershell/blob/main/docs/images/graph_color256.png) |
| 首页 SharePoint Online、Graph `sharepoint-onedrive` | 官方 CDN 提供 SVG，待确认卡片使用及分发授权。 [SharePoint SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/sharepoint_48x1.svg) |
| 首页 Power BI Service | 官方 CDN 提供 SVG，Fabric 下载包也有独立用途条款，待确认卡片使用及分发授权。 [Power BI SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/powerbi_48x1.svg) · [Fabric 图标条款](https://learn.microsoft.com/en-us/fabric/fundamentals/icons#terms) |
| Graph `entra` | 候选为 ZIP 中的 `Microsoft Entra color icons SVG/Microsoft Entra ID color icon.svg`，当前公开许可限指定用途。 [Entra 图标条款](https://learn.microsoft.com/en-us/entra/architecture/architecture-icons#icon-terms) |
| Graph `exchange`、`bookings` | 品牌指南展示产品图形，待确认有对应许可的原始 SVG。 [Microsoft 365 品牌指南第 6 页](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/mscle/documents/presentations/FY26_Microsoft_365_trademark_guidelines.pdf#page=6) |
| Graph `teams`、`onenote` | 官方 CDN 提供 SVG，待确认卡片使用及分发授权。 [Teams SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/teams_48x1.svg) · [OneNote SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/onenote_48x1.svg) |
| Graph `copilot` | 官方 CDN 提供名为 Copilot 的 SVG，待确认 Microsoft 365 Copilot 的具体版本及授权。 [Copilot SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/copilot_48x1.svg) |
| Graph `devices-windows`、`print` | 候选分别为 `Icons/intune/10329-icon-service-Intune.svg` 和 `Icons/management + governance/00571-icon-service-Universal-Print.svg`，当前公开许可限指定用途。 [Azure 图标条款](https://learn.microsoft.com/en-us/azure/architecture/icons/#icon-terms) |
| Graph `viva` | 已找到覆盖单个子产品的 Viva Engage SVG，待确认有对应许可的 Viva 产品家族 SVG。 [Viva 产品页](https://www.microsoft.com/en-us/microsoft-viva) · [Viva Engage SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/vivaengage_48x1.svg) |
| Graph `search`、`platform` | Microsoft Search 待确认可分发的产品 SVG。Microsoft 365 产品 SVG 的用途仍待确认。 [Microsoft Search 文档](https://learn.microsoft.com/en-us/graph/search-concept-overview) · [Microsoft 365 SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/m365_48x1.svg) |
| Graph `security-compliance`、`education`、`tasks`、`openid`、`uncategorized` | 暂无明确的产品 SVG 候选。沿用现有 JSX，后续找到适用的产品 SVG 时按[放图清单](manual.md)添加。 |
