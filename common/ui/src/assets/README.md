# 首页与 Graph category 卡片图标

## 随应用分发的 SVG

`fluent/` 中的原始 SVG 来自微软维护的 Fluent System Icons，固定在上游提交 `acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331`。MIT 许可证允许复制和分发，随副本保留版权与许可声明。原文件与许可证保存在仓库，构建将两者嵌入 SVG data URL 供 Vite 和 SPFx 共用。 [上游仓库](https://github.com/microsoft/fluentui-system-icons/tree/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331) · [许可证原文](./fluent/LICENSE)

| Graph category key | 图标含义 | 上游 SVG |
| --- | --- | --- |
| `security-compliance` | Security & Compliance 跨安全和合规服务 | [Shield Checkmark](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Shield%20Checkmark/SVG/ic_fluent_shield_checkmark_32_regular.svg) |
| `search` | Search 涵盖多种 Microsoft 365 内容 | [Search](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Search/SVG/ic_fluent_search_32_regular.svg) |
| `education` | Education 跨教育场景 | [Hat Graduation](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Hat%20Graduation/SVG/ic_fluent_hat_graduation_32_regular.svg) |
| `tasks` | Tasks 跨任务和业务场景 | [Clipboard Task](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Clipboard%20Task/SVG/ic_fluent_clipboard_task_24_regular.svg) |
| `platform` | Platform 跨 Microsoft 365 管理能力 | [Apps](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Apps/SVG/ic_fluent_apps_32_regular.svg) |
| `openid` | OpenID Connect 登录 | [Person Key](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Person%20Key/SVG/ic_fluent_person_key_32_regular.svg) |
| `uncategorized` | 中性目录分类 | [Tag](https://github.com/microsoft/fluentui-system-icons/blob/acc9fdaa5aa29883ff9acf9b5c944c18d2eb7331/assets/Tag/SVG/ic_fluent_tag_32_regular.svg) |

## 产品图标待核实项

产品专属图标需要明确授权。Microsoft Fabric Assets License Agreement 第 1 条限定了 API 集成等使用目的，其附录 1 第 9 项限制在角落等品牌或装饰位置使用产品图标。Entra、Azure 和 Microsoft Fabric 下载包的公开条款提供架构图、培训材料和文档等指定用途的许可。当前目录卡片及随应用分发仍待确认。 [Microsoft Trademark and Brand Guidelines](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks) · [Microsoft Fabric Assets License Agreement](https://res-1.cdn.office.net/files/fabric/assets/microsoft_fabric_assets_license_agreement_nov_2019.pdf) · [Microsoft 365 Trademark Guidelines](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/mscle/documents/presentations/FY26_Microsoft_365_trademark_guidelines.pdf)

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
| Graph `search`、`platform` | 当前使用上表的 Fluent 图标。Microsoft Search 待确认可分发的产品 SVG。Microsoft 365 产品 SVG 的用途仍待确认。 [Microsoft Search 文档](https://learn.microsoft.com/en-us/graph/search-concept-overview) · [Microsoft 365 SVG](https://res-1.cdn.office.net/files/fabric-cdn-prod_20251008.001/assets/brand-icons/product/svg/m365_48x1.svg) |

有适用许可的产品素材可在 `ResourceCards` 按 Resource App ID 接入，在 `CategoryCards` 按 Microsoft Graph Resource App ID 和 category key 接入。SharePoint Online（`00000003-0000-0ff1-ce00-000000000000`）和 `sharepoint-onedrive` 共用一份 SVG。
