# Common UI · `@graph/ui`

`@graph/ui` 是独立网站和 SPFx Web Part 共用的 UI。宿主通过 `CatalogClient` 提供 permission 数据，可以通过 HTTP API 读取 SQLite 数据库，也可以从 JSON 文件读取。

## 前端入口

| 宿主                                                                                            | 选源方式                                                    |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| [独立网站](../../apps/web/src/main.tsx)                                                         | 构建时选择 HTTP API 或同源静态 JSON。                       |
| [SPFx Web Part](../../apps/spfx/src/webparts/permissionsExplorer/PermissionsExplorerWebPart.ts) | 通过实例属性指定 SharePoint 选源文件，或沿用已有 API 地址。 |

目录就绪后，如果 client 提供刷新能力，Home 展开的侧栏底部会显示 **Refresh snapshot**。候选快照通过校验后，页面重新读取 resource 列表并保留刷新按钮焦点。刷新失败时显示错误，仍可浏览此前的快照。 [目录选源与回退](../../docs/catalog-hosts.md) · [SnapshotRefresh](src/explorer/ExplorerShell/components/SnapshotRefresh.tsx)

## 界面功能

### 导航和 family 页头

1. **按外壳宽度选择导航**。根容器达到 640px 时显示 200px 侧栏。用 **Collapse navigation** 收到 64px，再用 **Expand navigation** 展开。Tab 聚焦开关后也可以按 Enter 或空格。小于 640px 时，顶部只保留一行图标。宽度恢复后沿用桌面选择。在图标模式或名称被截断时，悬停或键盘聚焦可查看全名。 [外壳](src/explorer/ExplorerShell/ExplorerShell.tsx) · [宽度测量](src/explorer/ExplorerShell/hooks/useExplorerLayout.ts)
2. **在展开的侧栏查看更新信息**。两种图标布局都会隐藏时间、云信息和手动刷新入口。正在执行的刷新会继续，离开 Home 才会取消。收放不改变筛选、分组或数据请求。
3. **按正文宽度排列页头**。进入 category 或直接浏览 family 后，正文达到 720px 时，标题、计数和批量操作并排，说明与标题左侧对齐。更窄时计数和操作移到说明下方，空间不足时按钮组换行。直接浏览 family 时省去返回按钮及说明。 [FamilyHeader](src/explorer/ExplorerShell/components/FamilyHeader.tsx)
4. **恢复个人选择**。独立网站重新加载后默认展开。SPFx 在挂载时通过 `initialNavCollapsed` 传入偏好，仅在用户操作开关时通过 `onNavCollapsedChange` 保存。不同用户和实例各自记录，窄屏不改写偏好。

### Home 与 category 卡片

- **Home** 和侧栏共用 `CatalogClient.resources()` 的结果。首页按共享 Resource App ID 识别 Microsoft Graph、SharePoint 和 Power BI，显示对应的简短介绍及 Fluent UI 图标。其他 resource 使用目录名称。首页显示 permission 数和包含禁用项的 definition 总数。侧栏沿用目录名称，按浏览器本地时间显示 JSON 生成时间或各 resource 最晚的 SQLite 导入时间。有配置时还会显示 **Current cloud**。 [ResourceCards](src/explorer/HomePage/components/ResourceCards.tsx) · [ResourceNavigation](src/explorer/ExplorerShell/components/ResourceNavigation.tsx) · [共享标识](../contracts/src/constants.ts)
- 每个 resource 按目录提供的 `browseMode` 展示。默认清单中，Microsoft Graph 先显示 category 卡片，进入 category 后按 family 分组。SharePoint Online 和 Power BI Service 直接按 family 浏览。Graph 卡片按 category key 选择图标，**Security & Compliance** 的简介与分类页一起读取目录的分类文案。 [CategoryCards](src/explorer/ExplorerShell/components/CategoryCards.tsx) · [Graph 分类规则](../../catalog/etl/src/transform/graph-classification.ts)
- 两组卡片共用响应式网格和 `@fluentui/react-icons` 图标，SharePoint 共用 `DocumentFolderRegular`。图标在右下角，与左下角的两行计数并排。整张卡片是可键盘操作的按钮，图标为装饰。窄容器可以缩为单列，长文案可换行并撑高卡片。 [卡片样式](src/explorer/components/Card.styles.ts)

### 筛选与 family 浏览

- 筛选框提供 **Search permissions**、**Permission type** 和 **Show disabled**。输入框即时更新。停止输入 250 ms 后提交搜索词，输入法合成期间暂不提交。清空、切换 resource 和调整其他筛选会立即应用已确认的输入。等待期间会取消旧查询并隐藏旧结果。有筛选条件时，重置图标按钮 **Reset filters** 可用。重置会清空搜索词、将类型恢复为 **All** 并取消勾选 **Show disabled**，保留当前 resource 和 category。 [CatalogToolbar](src/explorer/components/CatalogToolbar.tsx)
- 切换 resource 时保留这三项筛选，清除选中的 category 和打开的 details。普通浏览的 family 展开记录按 resource 和 category 保存。搜索时自动展开命中的 family，清空搜索后恢复普通浏览的记录。进入 category 时焦点移到标题，通过 **Back to categories** 返回时恢复到原卡片，若该卡片已被筛选掉则聚焦 resource 标题。 [useExplorerController](src/explorer/ExplorerShell/hooks/useExplorerController.ts) · [useFamilyBrowse](src/explorer/ExplorerShell/hooks/useFamilyBrowse.ts)

### Permission 列表、审批与 details

同名 permission 在列表中合为一行。**Summary**、**Consent message**、**Admin consent** 和 **Approval** 按命中的 definition 逐条对齐。若同一类型有多条 definition，标签会显示各自的 GUID。每条 definition 独立显示 **DP Approval**、**Security** 和 **Owner Approval**，按文档锁、盾牌、人群的顺序排列。 [PermissionGrid](src/permissions/PermissionGrid/PermissionGrid.tsx) · [DefinitionField](src/permissions/PermissionGrid/components/DefinitionField.tsx)

| 审批值  | 列表中的 Approval                                       | Details |
| ------- | ------------------------------------------------------- | ------- |
| `true`  | H05「蓝调时刻」双色图标，Regular 轮廓叠在 Filled 底色上 | Yes     |
| `false` | 单层 Regular 图标，继承正文颜色                         | No      |
| `null`  | N/A                                                     | N/A     |

每项审批都有包含名称及状态的提示和无障碍名称。列表与 details 共用字段顺序、标签和状态文案。 [审批配置](src/permissions/PermissionGrid/approvals.ts) · [离线配色参考](../../docs/approval-icon-palettes/README.md)

打开 **Permission details** 后，可查看该 permission 的全部 definitions，包括未命中当前筛选和已禁用的项。每张卡显示 GUID、**Description**、**Consent message**、**Admin consent required**、**Enabled** 和三项审批文字。GUID 显示为纯文本。**Copy permission name** 成功后显示绿色勾和 **Copied**，约两秒后消失。浏览器拒绝 Clipboard 写入时，提供可手动复制的只读输入框。通过 **Close details** 或 Esc 关闭后，如果原入口仍在页面上，焦点回到该入口。 [DetailsPanel](src/permissions/DetailsPanel/DetailsPanel.tsx) · [DefinitionDetails](src/permissions/DetailsPanel/components/DefinitionDetails.tsx) · [CopyValue](src/permissions/DetailsPanel/components/CopyValue.tsx) · [useCopyValue](src/permissions/DetailsPanel/hooks/useCopyValue.ts)

## 组件与 Hook 架构

```mermaid
flowchart LR
    Shell["ExplorerShell"]
    Shell --> Nav["ResourceNavigation"]
    Shell --> Home["HomePage"]
    Shell --> Toolbar["CatalogToolbar"]
    Shell --> Content["CatalogContent"]
    Shell --> Detail["DetailsPanel"]
    Shell -.-> Controller["useExplorerController"]

    Nav -->|"Home 侧栏底部"| Refresh["SnapshotRefresh"]
    Home --> ResourceCards["ResourceCards"]
    Home --> About["CatalogAbout"]

    Content --> Cards["CategoryCards"]
    Content --> Header["FamilyHeader"]
    Content --> Families["FamilyPermissions"]
    Families --> Grid["PermissionGrid"]

    Controller -.-> Layout["useExplorerLayout"]
    Controller -.-> Catalog["useExplorerCatalog"]
    Controller -.-> Browse["useFamilyBrowse"]
    Catalog -.->|"每路查询各调用一次"| Request["useCatalogRequest"]

    Detail -.-> DetailRequest["usePermissionDetails"]
    Detail --> DefinitionDetails["DefinitionDetails"]
    Detail --> Copy["CopyValue"]
    Copy -.-> CopyState["useCopyValue"]

    classDef component fill:#dbeafe,stroke:#1d4ed8,color:#172554
    classDef hook fill:#f3e8ff,stroke:#7e22ce,color:#3b0764
    class Shell,Nav,Home,Toolbar,Content,Detail,Refresh,ResourceCards,About,Cards,Families,Grid,DefinitionDetails,Copy component
    class Controller,Layout,Catalog,Browse,Request,DetailRequest,CopyState hook
```

<sub>蓝色为 React 组件，紫色为自定义 Hook。实线表示渲染子组件，虚线表示调用 Hook。</sub>

### 组件职责

| 组件                                                                                                                                                                                                                                  | 做什么                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`ExplorerShell`](src/explorer/ExplorerShell/ExplorerShell.tsx)                                                                                                                                                                       | 共享 UI 的入口，组合导航、首页和资源浏览页面。                                                                                                                                                                  |
| [`ResourceNavigation`](src/explorer/ExplorerShell/components/ResourceNavigation.tsx)、[`SnapshotRefresh`](src/explorer/ExplorerShell/components/SnapshotRefresh.tsx)                                                                  | 显示 Home 和 resource 导航、目录时间、云标签，并在可刷新时提供快照刷新入口。                                                                                                                                    |
| [`HomePage`](src/explorer/HomePage/HomePage.tsx)、[`ResourceCards`](src/explorer/HomePage/components/ResourceCards.tsx)、[`CatalogAbout`](src/explorer/HomePage/components/CatalogAbout.tsx)                                          | 组合目录首页、API 卡片与目录介绍。                                                                                                                                                                              |
| [`CatalogToolbar`](src/explorer/components/CatalogToolbar.tsx)                                                                                                                                                                        | 显示当前筛选条件，用 `updateSearch` 更新输入，其他修改交给 `updateCriteria`。                                                                                                                                                           |
| [`CatalogContent`](src/explorer/ExplorerShell/components/CatalogContent.tsx)                                                                                                                                                          | 根据 resource 的浏览方式和当前 category 显示 [`CategoryCards`](src/explorer/ExplorerShell/components/CategoryCards.tsx) 或 [`FamilyPermissions`](src/explorer/ExplorerShell/components/FamilyPermissions.tsx)。 |
| [`CategoryCards`](src/explorer/ExplorerShell/components/CategoryCards.tsx)、[`FamilyPermissions`](src/explorer/ExplorerShell/components/FamilyPermissions.tsx)、[`PermissionGrid`](src/permissions/PermissionGrid/PermissionGrid.tsx) | 分别显示 category 卡片、可展开的 family 分组和 permission 表格。                                                                                                                                                |
| [`DetailsPanel`](src/permissions/DetailsPanel/DetailsPanel.tsx)、[`DefinitionDetails`](src/permissions/DetailsPanel/components/DefinitionDetails.tsx)、[`CopyValue`](src/permissions/DetailsPanel/components/CopyValue.tsx)           | 展示选中 permission 的完整定义，并提供名称复制操作。                                                                                                                                                            |
| [`DefinitionLabel`](src/permissions/components/DefinitionLabel.tsx)、[`MetadataTable`](src/components/MetadataTable.tsx)、[`RequestError`](src/components/RequestError.tsx)                                                           | 提供可复用的定义标签、元数据表和请求错误提示。                                                                                                                                                                  |

### Hook 与数据访问

| Hook 或接口                                                                                                                                                | 做什么                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [`useExplorerController`](src/explorer/ExplorerShell/hooks/useExplorerController.ts)                                                                       | 管理页面、当前 category、筛选条件和键盘焦点，把数据和操作交给 [`ExplorerShell`](src/explorer/ExplorerShell/ExplorerShell.tsx)。 |
| [`useExplorerLayout`](src/explorer/ExplorerShell/hooks/useExplorerLayout.ts)                                                                               | 观察 [`ExplorerShell`](src/explorer/ExplorerShell/ExplorerShell.tsx) 的容器宽度，判断是否需要窄布局。                           |
| [`useExplorerCatalog`](src/explorer/ExplorerShell/hooks/useExplorerCatalog.ts)                                                                             | 读取 resource 列表，按当前页面和筛选条件准备 category 或 permission 查询。                                                      |
| [`useCatalogRequest`](src/hooks/useCatalogRequest.ts)                                                                                                      | 执行传入的查询函数，处理加载、失败、取消和重试。                                                                                |
| [`useFamilyBrowse`](src/explorer/ExplorerShell/hooks/useFamilyBrowse.ts)                                                                                   | 按 family 分组并保存展开状态。                                                                                                  |
| [`usePermissionDetails`](src/permissions/DetailsPanel/hooks/usePermissionDetails.ts)、[`useCopyValue`](src/permissions/DetailsPanel/hooks/useCopyValue.ts) | 分别加载选中 permission 的详情、管理复制结果。                                                                                  |
| [`CatalogClient`](../contracts/src/catalog-client.ts)                                                                                                      | UI 统一使用的查询接口。HTTP client 通过后端 API 查询 SQLite，JSON client 在浏览器中查询已加载的快照。                           |

## 页面如何更新

以下流程从用户在某个 category 内输入 `mail` 开始。

```mermaid
flowchart TD
    Toolbar["CatalogToolbar<br/>用户输入 mail"]
    Controller["useExplorerController<br/>更新 criteria，组装 query"]
    Catalog["useExplorerCatalog<br/>准备 permission 查询"]
    Request["useCatalogRequest<br/>Effect 调用查询函数，保存结果"]
    Browse["useFamilyBrowse<br/>按 family 分组"]
    Content["ExplorerShell<br/>显示更新后的内容"]

    Toolbar -->|"调用 updateSearch"| Controller
    Controller -->|"重新渲染时传入 query"| Catalog
    Catalog --> Request
    Request -->|"查询完成后重新渲染"| Browse
    Browse --> Content
```

1. **用户输入**。在 `CatalogToolbar` 输入 `mail`，筛选框调用 `updateSearch('mail')`。
2. **组装查询**。`useExplorerController` 更新 `criteria`。计时结束或立即提交时，它用 `submittedQ`、其他筛选条件和当前 `category` 生成 `query`。
3. **执行查询**。`useExplorerCatalog` 准备 permission 查询函数。渲染提交后，`useCatalogRequest` 的 Effect 调用它，通过 `client.permissions(resourceId, query, signal)` 请求当前 category 的结果。停留在 category 卡片页时，对应的请求是 `client.categories(resourceId, query, signal)`。
4. **显示结果**。请求完成后保存结果并触发渲染。`useFamilyBrowse` 对返回的 permission 行分组并展开命中的 family，`ExplorerShell` 把结果交给内容区显示。

## 常用名词与查询结果

| 名称         | 含义与用途                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `criteria`   | 筛选框保存的搜索词、permission 类型和 Show disabled 的状态。                                       |
| `category`   | 按配置为 permission 划分的大类，例如 Graph 的 Exchange。                                           |
| `family`     | 在 resource 或 category 中显示的 permission 分组，例如 `Mail`。每组可以展开查看其中的 permission。 |
| `query`      | 用已提交的搜索词替换草稿，再结合其他筛选和当前 `category` 得到的查询参数。                         |
| `catalog`    | 此处指 `useExplorerCatalog` 返回给页面的查询状态和派生数据。                                       |
| `resources`  | API 资源列表和目录状态。Home 和侧栏使用同一份结果，并按 Resource App ID 定位选中的 resource。      |
| `categories` | category 列表和计数，用于显示分类卡片。                                                            |
| `rows`       | 当前 resource 或 category 中符合查询条件的 permission 行，用于 family 分组和表格。                 |

Home 直接使用每个 resource 概览的 `permissionCount` 和 `totalDefinitionCount`。单项和多项资源清单使用相同的查询和页面结构。

## 接入与验证

前端应用创建好 `client` 后，从公开入口导入并挂载 `ExplorerShell`。独立网站通过 `viewportLayout` 启用视口布局。SPFx 使用默认的嵌入布局，也可以通过 props 提供主题或主题模式。

```tsx
import { ExplorerShell } from "@graph/ui";

<ExplorerShell
  client={client}
  permissionsOutputName="Commercial"
  viewportLayout
/>;
```

先完成本地构建，再按改动范围选择浏览器用例。 [共享 UI 规则](AGENTS.md) · [本地回归与端口配置](../../docs/catalog-operations.md#7-运行本地回归)

- **页头、导航与偏好**。运行 `npm run test:browser -- tests/browser/page-layout.spec.ts tests/browser/shell.spec.ts tests/browser/multi-resource.spec.ts tests/browser/website-config.spec.ts tests/browser/spfx-config.spec.ts`。检查 719/720px 正文、639/640px 外壳、915px 联动、刷新及用户和实例隔离。
- **卡片与键盘导航**。运行 `npm run test:browser -- -g 'Home content'`，核对首页及 category 卡片的名称、图标和计数，检查窄容器及键盘导航。 [卡片断言](../../tests/browser/approval-assertions.ts)
- **筛选与详情**。运行 `npm run test:browser -- tests/browser/catalog.spec.ts`，验证重置和返回后的焦点、搜索时的 family 展开、details 全量 definitions、复制及失败回退、窄容器和减少动画。 [目录交互用例](../../tests/browser/catalog.spec.ts)
- **审批图标**。用下列命令显式选择模拟审批 CSV，检查 Vite 和本地 SPFx 的 API、JSON 四种组合。 [Vite 用例](../../tests/browser/website-config.spec.ts) · [SPFx 用例](../../tests/browser/spfx-config.spec.ts)

  ```sh
  PERMISSIONS_APPROVALS_CSV="$PWD/data/commercial/permission-approvals.example.csv" \
    npm run test:browser -- -g 'per-definition approvals'
  ```

- **快照刷新**。运行 `npm run test:browser -- -g 'snapshot refresh'`，核对失败时原目录仍可浏览、成功后加载目标版本并保留焦点。 [快照刷新用例](../../tests/browser/spfx-config.spec.ts)

Chromium 中的 SharePoint 测试使用生产 AMD bundle 和模拟宿主。实际 SharePoint 页面按[宿主检查步骤](../../docs/catalog-hosts.md#sharepoint-runtime-checks)核对选源、权限和交互。 [本地 HTTPS 调试](../../docs/catalog-hosts.md#本地-https-调试)
