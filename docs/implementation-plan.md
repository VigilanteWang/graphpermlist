# Implementation plan

[V1 基线 #2](https://github.com/VigilanteWang/graphpermlist/issues/2) 已关闭。以下记录 V1 的交付、取舍与证据。当前操作从[项目 README](../README.md)进入。

## Current SharePoint JSON increment

[SharePoint JSON 增量计划](sharepoint-json-plan.md)维护当前范围、阶段和交接。自定义分类清单统一使用 `classification.mode: "custom-categories"`。默认输入修复与前序 Issue 的关闭条件见 [main 基线](sharepoint-json-plan.md#main-baseline-and-stage-gates)。阶段 5 从包含 PR #21 的 `fa28e28` 复验，证据见 [#15 验收记录](verification/spfx-json-5.md)。真实 SharePoint 运行依照[阶段 5 人工清单](verification/spfx-json-5-human-review.md)在获授权的指定测试环境验收。

分类清单调整后，`npm run typecheck` 和 113 项 Node 测试通过。隔离清单检查确认支持 `custom-categories`，未知模式返回分类规则校验错误。

## Permission approval increment

[父需求 #23](https://github.com/VigilanteWang/graphpermlist/issues/23) 的 #24、#25 已随 PR #28 合并，#26 从合并后的 main 独立交付。

### 第一步 · 首页与导航

[#24](https://github.com/VigilanteWang/graphpermlist/issues/24) 基于已核对的 `main` `bc061c2`，使用 Node 22.16.0、npm 10.9.2 和 Playwright 1.56.1 的 Chromium。在 `codex/permission-approvals` 上验收共享首页，两个宿主沿用各自的选源及构建配置。

- **数据与构建**。`npm ci`、`npm run typecheck`、`npm test` 和 `PERMISSIONS_OUTPUT_NAME=Commercial npm run build` 通过。默认商业云清单在隔离 SQLite 上完成 `db:migrate` 和 `import:data`，导入 Graph 1,664、SharePoint Online 49、Power BI Service 204 条 definitions。独立目录中的 JSON 导出和校验通过，共 1,917 条 definitions，其中 4 条禁用，另排除 60 条 RSC。
- **Chromium**。`PERMISSIONS_OUTPUT_NAME=Commercial npm run test:browser` 通过 42 项。默认清单跳过的单 resource 和第四个 resource 用例各自以隔离清单运行通过。Vite 生产 API / JSON 与本地 SPFx 生产 AMD 宿主核对首页文案、实际统计、键盘与 320px 布局。SPFx 测试使用两个已验证的快照，检查刷新失败保留原目录、回退后显示正确目录并保留刷新按钮焦点。
- **显式空值与包检查**。用 `PERMISSIONS_OUTPUT_NAME= npm run build:spfx` 重建，再运行 `PERMISSIONS_OUTPUT_NAME= npm run test:browser -- --grep 'Home content|Home resource cards resize'`，3 项通过。两种构建均通过包和浏览器依赖边界检查。`unzip -tq` 与包内 XML 核对通过，包名为 `graph-permissions-explorer.sppkg`，solution 版本为 `1.3.0.0`，仅包含一个既有 Web Part，solution 与组件 ID 保持基线。
- **交接**。新增和修改的程序源码已检查文件头、TSDoc、关键逻辑说明及英文领域术语。真实 SharePoint 页面验收待授权，在租户中按[宿主验收清单](verification/spfx-json-5-human-review.md)复核。

#### 本地复调预览

- 在主工作树按批注调整共享首页。浏览器内核对 1081×1057 和 320px 布局，`Updated` 和 `Current cloud` 均为 12px，更新时间保持单行。移除首页分隔线，标题与卡片之间留 32px、卡片与介绍之间留 56px。更新时间使用浏览器本地时区，卡片的 definitions 总数包含禁用项。
- `npm run typecheck`、生产构建及 SPFx 包检查通过。Chromium 默认套件有 37 项通过，修正侧栏断言的查询范围和详情关闭顺序后，生产网站的 5 项定向复验通过。另以隔离清单复验单 resource 与第四个 resource，并以显式空值重建 SPFx 后通过 3 项定向检查。固定 `Asia/Shanghai` 时区验证了 JSON 生成时间、多 resource 最晚的 SQLite 导入时间、快照失败及回退后的时间与焦点。
- 缩短标签并调整留白后，`npm run build -w @graph/ui`、`npm run build:spfx` 和首页、窄布局及快照回退相关的 5 项 Chromium 复验通过。

### 第二步 · 审批数据链路

[#25](https://github.com/VigilanteWang/graphpermlist/issues/25) 接续 `codex/permission-approvals` 的 `91f6f19`，使用 Node 22.16.0 和 npm 10.9.2。可选 `PERMISSIONS_APPROVALS_CSV` 由数据准备、SQLite 导入和 JSON 导出共同使用。JSON 读取端和发布物统一使用 schema 6，升级及回退需要配对切换。[审批 CSV](../data/README.md#permission-approvals-csv) · [切换与回退](catalog-operations.md#manual-switch-and-rollback-in-sharepoint)

- **隔离数据与契约**。对默认商业云清单显式选用模拟 CSV，在隔离 SQLite 执行 `npm run db:migrate` 和两次 `npm run import:data`，第二次复用三个 resource 的活动版本。用 `npm run export:json` 固定 `--generated-at 2026-12-10T00:00:00.000Z` 导出，并通过 `npm run verify:json` 校验，共 1,917 条 definitions、4 条禁用、60 条 RSC 排除。1,865 条具有模拟结果，52 条三项均为 `null`，其中 8 条为 CSV 标记的 `DEPRECATED`，其余 44 条对应 22 个跨 resource 冲突键。快照为 2,172,472 字节，SHA-256 为 `8138893cf7d3a4249b2256219d17f0d6adab0f2f4503ad345bcc34763a56c6bc`。
- **Node 回归**。`npm ci`、`npm run typecheck`、`npm test` 通过，共 128 项。比对 HTTP、API client 和 JSON reader 的列表及详情，验证旧库迁移为 SQL `NULL`、同名异类型、两类歧义、无效值、版本复用和按 resource 更新。错误 CSV 保留原 `.env`、SQLite 活动版本和 JSON 指针。新版读取端拒绝旧 schema，以及审批字段缺失或类型错误的 schema 6。
- **Chromium**。放行本地 Chromium 进程后，`PERMISSIONS_OUTPUT_NAME=Commercial npm run test:browser` 通过默认清单的 42 项，另以隔离清单分别通过单 resource 和第四个 resource 用例。验证 Vite 和本地 SPFx 宿主、旧 schema 拒绝及 schema 6 回退。筛选测试曾因返回后焦点恢复与清空搜索重叠而超时，加入焦点断言后定向复跑 5 次及完整回归均通过。
- **本地包**。`PERMISSIONS_OUTPUT_NAME=Commercial npm run build` 和产物依赖检查通过。`unzip -tq` 与包内 XML 检查通过，`graph-permissions-explorer.sppkg` 版本为 `1.3.0.0`，含一个 Web Part。solution 与组件 ID 沿用第一步，CSV parser 留在 Node 输入模块。
- **交接**。新增和修改的程序源码已核对文件头、TSDoc/JSDoc、关键逻辑、术语和说明准确性。正式 CSV 的格式及覆盖率待取得文件后核验，真实 SharePoint 页面运行待授权。#26 可在同一分支使用本阶段的三项审批字段。
- **JSON 命令复调**。`export:json` 和 `verify:json` 复用已编译的目录包，首次运行或修改目录源码后执行 `npm run build:catalog-core`。VS Code 的 `Rebuild Catalog` 在导出前执行该编译。无参数 `npm run verify:json` 已通过默认发布目录的校验。隔离目录使用 `--output` 导出和校验也通过，两次均读到 1,917 条 definitions。显式传入空目录参数仍返回用法错误。
- **审批规则复调**。当时 CSV 中控制整行审批的旧表头为 `depreciated`，仅填写 `TRUE` 时停用整行审批。`ownerApproval=DEPRECATED` 只将 Owner 审批设为 `null`。回归验证旧列从 `FALSE` 改为空白时，SQLite 复用活动版本，JSON 发布内容不变。`npm run typecheck` 和 `npm run build:api` 通过。清空继承的本机 CSV 配置后执行 `PERMISSIONS_APPROVALS_CSV= node --test tests/*.test.mjs`，128 项通过，审批测试单独显式选用夹具和样例。用样例和隔离输出重跑 JSON 导出与校验，1,917 条 definitions 中有 8 条仅 Owner 为 `null`、45 条三项均为 `null`。禁用数和 RSC 排除数分别为 4 和 60。
- **审批 CSV 列名映射**。基于 `ea3fab2` 增加 `PERMISSIONS_APPROVALS_COLUMN_MAP`，规定列名更正为 `deprecated`，旧表头可显式映射。Extract 按实际表头定位六列并以记录结束的字节位置计算源行号，跨行 CRLF 后的 warning 仍能定位到记录。用 Node 22.16.0、npm 10.9.2 在隔离副本运行 `npm ci --no-audit --no-fund`、`npm run prepare:data`、`npm run db:migrate`、`npm run import:data`、`npm run export:json` 和 `npm run verify:json`。使用带额外列、重排和别名的模拟 CSV，三个入口均给出第 3、1,876 行的重复键 warning，SQLite 与 JSON 的 1,917 条 definitions 的三项审批逐条一致，其中 54 条 DP 为 `true`、Security 为 `false`，1,172 条 DP 为 `false`、Security 为 `true`。用 shell 覆盖 `.env` 选用等价标准六列表头，及移除映射后再次运行，均复用三个 SQLite 版本，JSON 指针完全相同。样例生成器重跑产物逐字节一致。
- **映射验收与交接**。`npm run typecheck` 和 `PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}' npm test` 通过，131 项 Node 测试通过。已确认新增和修改的程序源码维护了中文文件头、TSDoc/JSDoc、关键逻辑说明和英文领域术语。复验时可按[审批 CSV 配置](../data/README.md#permission-approvals-csv)确认标准与旧表头的写法。正式审批 CSV 和真实 SharePoint 运行待验证。
- **审批 CSV 诊断调整**。Extract 取消源行号计算，只返回按规定顺序排列的六个字段。重复键 warning 显示组合键和记录数，无效审批值 warning 显示组合键和无效字段名。列数错误使用固定英文提示，保留严格校验。[Excel 排查步骤](../data/README.md#permission-approvals-csv)
- **诊断验收**。使用 Node 22.16.0、npm 10.9.2，`npm run typecheck` 和 `PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}' npm test` 通过，131 项 Node 测试全部通过。隔离副本执行 `npm ci --no-audit --no-fund`、`npm run prepare:data`、`npm run build:catalog-core`、`npm run build:api`、`npm run db:migrate`、`npm run import:data`、`npm run export:json` 和 `npm run verify:json`。同一份带别名、重排和跨行 CRLF 备注的模拟 CSV 在三个入口产生相同的 warning。SQLite 与 JSON 的 1,917 条 definitions 三项审批逐条一致，重复键及无效审批值对应的 definitions 保留，三项均为 `null`。用 shell 选用等价六列 CSV 后复用三个 SQLite 活动版本，JSON 指针相同。追加列数错误后，三个入口均以退出码 1 返回同一诊断，保留原 `.env`、准备目录、SQLite 版本和 JSON 指针。正式审批 CSV 和真实 SharePoint 运行待验证。#25 的诊断验收说明待授权后同步。

- **审批字段命名**。共享契约、HTTP 和 JSON schema 6 使用 `dpApprovalRequired`、`securityApprovalRequired`、`ownerApprovalRequired`。TypeORM 将属性映射到已有 SQLite 列，旧版字段名的 JSON 快照需重新导出。已核对修改处的中文注释及英文领域术语。`npm run typecheck` 通过。覆盖本机 CSV 配置后执行 `PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}' node --test tests/*.test.mjs`，131 项通过。运行 `npm run test:browser -- tests/browser/core.spec.ts tests/browser/json-client.spec.ts`，3 项 Chromium 测试通过，覆盖共享目录模块、HTTP 与 JSON 浏览一致性和快照回退。真实 SharePoint 运行待验证。

- **读取基准复验**。运行 `npm run build:shared` 和 `npm run build:api`，在隔离 SQLite 用 `npm run db:migrate` 和 `npm run import:data` 导入默认清单与模拟审批 CSV。以 `-` 跳过旧版 checkout 对照，运行 `node docs/verification/spfx-json-5/read-benchmark.mjs "$PWD" - "$isolated_sqlite" "$report_json"`。`history-10x` 复制 9 个历史版本，`resources-10x` 新增 27 个 resource 和对应活动版本，两组 HTTP 路径均通过。逐行比对 definition 的审批值和顺序，重新计算每个副本的审批摘要，均与源版本和副本保存的 `approvalHash` 一致。新增和修改处已核对中文文件头、JSDoc 和说明准确性。此次复验使用模拟 CSV 和本地 API。

### 第三步 · Permission 列表与详情

[审批图标离线选色页](approval-icon-palettes/README.md) 独立存放于文档目录。用 Playwright Chromium 的离线模式打开本地 `index.html`，逐套对照原网页，100 套方案的编号、文字、SVG 路径和颜色一致。复验 23 套纯色、77 套双色、混排预览、跨组收藏与刷新、复制 HEX 和 320px 窄屏布局。此次仅收录设计参考，未构建或部署产品。

[#26](https://github.com/VigilanteWang/graphpermlist/issues/26) 从已合并 [PR #28](https://github.com/VigilanteWang/graphpermlist/pull/28) 的 `origin/main` `0e821a8` 建立 `codex/permission-approval-ui`。共享 UI 继续使用 `CatalogClient` 和 schema 6。[列表和详情的审批映射](../common/ui/src/permissions/approvals.ts)按单条 definition 读取三个字段。页面移除 Admin consent 与 Permission family 筛选及其选项请求，保留 family 浏览、Admin consent 信息和客户端查询能力。搜索词非空、Permission type 非 All 或勾选 Show disabled 时，`Reset filters` 可用。重置同时清空搜索词、恢复 All、取消 Show disabled，保留当前 resource 和 category。

#### 本地复验

在仓库根目录用 Node 22.16.0、npm 10.9.2 和 Playwright Chromium 执行。首次导出前先构建目录包。以下命令在子 shell 中限定模拟 CSV 和隔离路径。

```sh
(
  set -e
  work=$(mktemp -d)
  echo "$work"
  export SQLITE_PATH="$work/catalog.sqlite"
  export PERMISSIONS_CONFIG="$PWD/data/commercial/catalog-resources.json"
  export PERMISSIONS_APPROVALS_CSV="$PWD/data/commercial/permission-approvals.example.csv"
  export PERMISSIONS_APPROVALS_COLUMN_MAP='{}' PERMISSIONS_OUTPUT_NAME=Commercial
  npm ci --no-audit --no-fund
  npm run build:catalog-core
  npm run build:api
  npm run db:migrate
  npm run import:data
  npm run export:json -- --output "$work/pub" --generated-at 2026-12-10T00:00:00.000Z
  npm run verify:json -- --output "$work/pub"
  npm run typecheck
  PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= npm test
  npm run build
  export CATALOG_TEST_API_PORT=3261 CATALOG_TEST_WEB_PORT=5361
  npm run test:browser
  mkdir "$work/four"
  node tests/fixtures/add-verification-resource.mjs "$work/four"
  node -e 'const fs=require("node:fs"), dir=process.argv[1], {resources}=require(dir+"/catalog-resources.json"); fs.writeFileSync(dir+"/single.json",JSON.stringify({resources:resources.slice(0,1)}))' "$work/four"
  CATALOG_TEST_RESOURCE_CONFIG="$work/four/single.json" npm run test:browser -- -g "single-entry manifest"
  CATALOG_TEST_RESOURCE_CONFIG="$work/four/catalog-resources.json" npm run test:browser -- -g "configured fourth resource"
)
```

- **数据对照**。迁移、导入、导出和校验通过。快照 SHA-256 为 `d49059744a4560fa548e5083345e42b7d7c955c661182bc346fe752aab90bd8f`。本地 Nest 读取上述 SQLite，逐个 resource 请求 `GET /api/v1/resources/{resourceId}/permissions?showDisabled=true`，按 value、permissionType、GUID 对照快照中同一 resource 的 definition 全部字段。1,917 条一致，含 4 条禁用，另排除 60 条 RSC。45 条三项均为 null，8 条仅 Owner 为 null。
- **类型与构建**。类型检查、131 项 Node 回归、生产构建和依赖边界检查通过。Vite 主 JS 为 602.87 kB（gzip 173.52 kB），触发 500 kB 体积提示。核对新增和修改的程序源码及手写类型声明，中文文件头、接口、函数、TSDoc/JSDoc 和关键逻辑说明与代码一致，保留英文领域术语。检查了审批空值、复制反馈、选项请求移除和卡片图标映射。
- **本地 Chromium**。默认清单通过 46 项，单 resource 和第四个 resource 两项分别用隔离清单补验通过。浏览器套件自行建立内存 SQLite 和临时 JSON。用上面的环境运行 `npm run test:browser -- -g "per-definition approvals"` 可单独复验 [Vite 生产网站](../tests/browser/website-config.spec.ts) 和 [SPFx 本地宿主](../tests/browser/spfx-config.spec.ts) 的 API、JSON 四种组合。用键盘从首页进入 Graph，验证筛选、重置筛选、返回卡片、详情、复制名称、核对各卡片的 GUID 纯文本及无复制按钮、Esc 与焦点恢复。四种组合均未观察到外部 HTTP 请求。另验长文案换行和复制失败的手动复制入口。
- **SPFx 包**。用 ZIP 完整性检查和包内 XML 核对 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`，版本 `1.3.0.0`，solution `6b548792-d67e-40d6-8bea-9050d4a80656`，唯一 Web Part `125b85bf-862e-4c47-b499-c56fc875169c`。

- **审批图标复验**。使用上述模拟 CSV，`PERMISSIONS_OUTPUT_NAME=Commercial npm run build` 和 SPFx 包检查通过。`npm run test:browser -- -g "per-definition approvals"` 在本地网站和 SPFx 的 API、JSON 四种组合均通过，核对 Yes 的双色图层重合、No 的单层图标继承正文颜色、提示和无障碍名称。真实 SharePoint 页面待验。

[模拟 CSV 验收](../tests/browser/approval-assertions.ts)按 DP、Security、Owner 排列。列表按 [Fluent UI 多色图标示例](https://storybooks.fluentui.dev/react/?path=/docs/fluent-system-icons_icons-recipes--docs)使用蓝色文档锁、青绿色盾牌和紫色人群。Yes 在 Filled 底色上叠加 Regular 轮廓，No 仅显示继承正文颜色的 Regular 轮廓，N/A 保留文字。详情逐项显示下表文案。

| resource 与 permission           | Application     | Delegated       |
| -------------------------------- | --------------- | --------------- |
| Graph Mail.Read                  | Yes / Yes / Yes | No / No / No    |
| Graph Sites.Read.All             | N/A / N/A / N/A | No / No / Yes   |
| SharePoint Online Sites.Read.All | N/A / N/A / N/A | 无此 definition |
| Graph Contracts.Read.All         | No / Yes / N/A  | No / No / Yes   |

#### Permission 列表与详情排版

- [PermissionGrid](../common/ui/src/permissions/PermissionGrid/PermissionGrid.tsx) 保留合并的 Permission 列。其余四列按匹配的 definition 数等分高度，标签在各自分区顶部对齐，不显示内部分隔线。列表的 Admin consent 列宽为 128px。详情保留 Admin consent required，Application 和 Delegated 表格中的字段名和值均垂直居中。
- **本地验收**。在 1040px 视口打开 Security & Compliance，搜索 `AuditLogsQuery-CRM.Read.All`，五列同时可见，四列中的 Application 和 Delegated 分别对齐。打开 `SubjectRightsRequest.Read.All` 核对两张详情表的 GUID 和多行文案。用上述模拟 CSV 环境运行 `npm run test:browser -- -g "per-definition approvals"`，复验两个宿主的单项及组合筛选重置、标签对齐、详情和键盘操作。

#### 首页与 Graph 分类卡片

[ResourceCards](../common/ui/src/explorer/HomePage/components/ResourceCards.tsx) 和 [CategoryCards](../common/ui/src/explorer/ExplorerShell/components/CategoryCards.tsx) 共用[卡片样式](../common/ui/src/explorer/components/Card.styles.ts)。网格按 230px 最小列宽和 16px 间距排版，保留空列，容器不足 230px 时缩为单列。首页按 Resource App ID 显示 Microsoft Graph、SharePoint、Power BI，按钮可访问名称使用相同短名。侧栏和目录保留原名。

两页在 JSX 中渲染 `@fluentui/react-icons` 的 resizable 组件，SharePoint 共用 `DocumentFolderRegular`。图标设置 `aria-hidden`，点击和键盘操作由整张卡片处理。共享 UI 通过 TypeScript 编译，已移除独立的 SVG 嵌入步骤。检查 Vite 产物与 SPFx 包中的 JavaScript，均未检出原 7 份图标的 Base64 前缀。

卡片统一高 224px，内边距 18px，可容纳两行标题和三行说明。标题、说明和计数的字号与行高分别为 22/30px、15/22px 和 13/18px。标题与说明相隔 12px。标题使用 `colorNeutralForeground1`，说明、计数和图标使用 `colorNeutralForeground2`。底部左侧分两行显示 permissions 和 definitions，仅加粗数字。右下角图标为 40px。仅在 Graph 卡片上精简 Security & Compliance 的简介，保留所有分类原名。极窄容器或自定义文案超出预留空间时，网格各行一起增高，避免裁切。

- **布局复验**。用上述模拟 CSV 环境运行 `npm run typecheck`、`npm run build` 和 `npm run test:browser`。[卡片断言](../tests/browser/approval-assertions.ts)在 1420px、1040px、981px、580px 和 320px 视口下核对首页 3 张和 Graph 17 张卡片的等宽、等高、文字排版、图标位置和两行计数。只有 Security & Compliance 允许换行。用 Enter 进入 Graph 和 Exchange，返回分类后焦点回到 Exchange。
- **Vite**。本地开发页在 1040px 视口下显示三列，1420px 下显示四列且首页第四列空白。另在 230px 最小卡宽复验 Microsoft Graph、Uncategorized 和 Universal Print 均为单行。
- **本地 SPFx**。使用生产 AMD 包和模拟 SharePoint 上下文。在 320px 容器中逐张用键盘打开首页卡片，核对资源标题和侧栏当前项，再用空格键返回 Home。
- 正式审批 CSV 和真实 SharePoint 页面待验。本地宿主使用模拟 SharePoint 上下文，未上传租户文件、安装或部署。

## 目录类型复用

基于 PR #28 的 `326803b` 在隔离副本完成验证后，将重构应用到当前工作树。Extract 和 Transform 共用建模选项及源文件引用，目录条目和聚合行共用 category/family，三组原始 permission 共用 GUID、value 和启用状态，首页直接复用 resource 卡片的 props。

- **本地构建与回归。** Node 22.16.0、npm 10.9.2 下，`npm ci --offline --no-audit --no-fund`、`npm run typecheck`、`PERMISSIONS_OUTPUT_NAME=Commercial npm run build` 和构建后执行的 `npm test --ignore-scripts` 通过。131 项 Node 测试通过，覆盖 SQLite、HTTP、JSON 与审批结果。Chromium 的 4 项定向检查通过，覆盖 Vite、生产网站 API/JSON 两种模式和本地 SPFx 首页。
- **快照与本地包。** 基线和重构版使用默认清单、仓库审批样例和固定生成时间 `2026-12-10T00:00:00.000Z` 分别执行 `export:json` 和 `verify:json`。两个目录中的 `current.json` 与快照逐字节一致，均有 1,917 条 definitions、4 条禁用、60 条 RSC 排除。SPFx 依赖边界和包完整性检查通过，`graph-permissions-explorer.sppkg` 版本为 `1.3.0.0`，包含一个 Web Part。真实 SharePoint 运行待授权验证。

### 目录模型的源文件引用

- 基于 `4fa1037`，Transform 返回带 `source.fileName` 和 `source.sha256` 的 `CatalogModel[]`，供 SQLite 导入和 JSON 导出直接使用。新增断言逐项核对三个商业云 resource 的模型和清单，确认顺序、resource ID 和源文件引用一致。`prepare:data` 仍在切换选源前重新读取暂存清单并执行审批预检。
- 在 Node 22.16.0、npm 10.9.2 的隔离副本中，`npm ci`、`npm run typecheck` 和 `npm run build:api` 通过。`PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}' npm test --ignore-scripts` 通过全部 131 项，包含 `json-parity`、`permission-approvals` 和 `prepare:data` 预检回归。已核对修改处的中文源码注释和 ETL 源码链接，`git diff --check` 通过。
- 基线执行 `npm run build:catalog-core`、`npm run build:api`、`npm run db:migrate` 和 `npm run --silent import:data`。改动版用同一份商业云清单、仓库审批样例和同一个隔离 SQLite 数据库执行 `npm run --silent import:data`，三个 resource 的活动版本 ID 全部复用。两版以 `--generated-at 2026-12-10T00:00:00.000Z` 执行 `export:json`，各自通过 `verify:json`。`cmp` 确认 `current.json` 和快照逐字节一致，共 1,917 条 definitions、4 条禁用、60 条 RSC 排除。用 `node scripts/generate-permission-approvals-example.mjs` 重跑的样例 CSV 也与仓库样例逐字节一致。

### Extract 和 Transform 的交接契约

- Extract 返回与 Transform 入参共用 `CatalogResourceSource`。源文件的本地路径用于 Extract 内部读取，返回值只携带建模需要的数据、文件名、摘要和可选配置。源文件统计的测试改为直接检查加载后的数据和返回字段。
- 用 Node 22.16.0、npm 10.9.2 验证 `npm run typecheck`、`npm run build:api` 和 `git diff --check`。对 `data`、`prepare-data`、`multi-resource`、`permission-approvals` 和 `json-parity` 执行 Node 回归，共 23 项通过。默认商业云清单和仓库审批样例在固定 `--generated-at 2026-12-10T00:00:00.000Z` 的条件下分别导出基线和改动版，两版均通过 `verify:json`，`current.json` 和快照逐字节一致，共 1,917 条 definitions。

## JSON Client 模块拆分

- 基于 `codex/permission-approvals` 的 `cade534` 在当前工作树准备独立重构预览。[包入口和查询](../catalog/json-client/src/index.ts) 通过 [快照加载器](../catalog/json-client/src/publication-loader.ts) 取得已校验的发布物。加载器负责下载、`Flight`、取消、刷新和内存缓存。`@graph/json-client` 入口及 schema 6 契约沿用基线。已核对新增和迁移源码的中文文件头、TSDoc、关键逻辑注释和英文领域术语。
- 使用 Node 22.16.0 和 npm 10.9.2 在隔离副本运行 `npm ci --offline --no-audit --no-fund`、`npm run typecheck` 和 `PERMISSIONS_OUTPUT_NAME=Commercial npm run build`，均通过。构建产物检查覆盖新模块的 ESM/CJS 依赖，两种入口都成功构造客户端。本地 `.sppkg` 通过 `unzip -tq` 和包标识检查。
- 构建后用 `PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}' npm test --ignore-scripts` 运行 131 项 Node 测试，全部通过。隔离端口运行 `npm run test:browser` 的 `json-client`、`website-config` 和 `spfx-config` 定向用例，6 项通过，覆盖 JSON 与 HTTP 查询一致性、快照回退和本地 SPFx 刷新。真实 SharePoint 租户运行待验证。
- PR #28 进入 `main` 后，从重新核实的最新 `main` 开独立分支交付此重构。

## Stages and workflow

| V1 阶段                                                                       | 合并记录                                                                    | 交付与证据                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#3 工程骨架](https://github.com/VigilanteWang/graphpermlist/issues/3)        | [PR #7](https://github.com/VigilanteWang/graphpermlist/pull/7)，`81682a9`   | 初始化共享契约、Nest/SQLite、Vite 和 SPFx。干净安装、四路由骨架、6 项 Node 与 2 项 Chromium 通过。Heft 在 npm hoisting 下使用 workspace 固定工具和 `--unmanaged`。[阶段记录](verification/phase-1.md)                                                             |
| [#4 导入和 HTTP API](https://github.com/VigilanteWang/graphpermlist/issues/4) | [PR #8](https://github.com/VigilanteWang/graphpermlist/pull/8)，`b13d5c9`   | 引入显式迁移、事务导入和活动版本复用。隔离库导入 Graph 1,664 条 definitions，排除 60 条 RSC，14 项 Node 及 2 项 Chromium 通过。CLI 初始化失败时固定错误输出，避免泄露路径。[阶段记录](verification/phase-2.md) · [人工清单](verification/phase-2-human-review.md) |
| [#5 共享 UI](https://github.com/VigilanteWang/graphpermlist/issues/5)         | [PR #9](https://github.com/VigilanteWang/graphpermlist/pull/9)，`53d85a1`   | Vite 与 SPFx 共用界面，补齐搜索状态共享、稳定布局和固定侧栏。用真实导入的本地 Nest API 回归 Chromium。[阶段记录](verification/phase-3.md) · [人工清单](verification/phase-3-human-review.md)                                                                      |
| [#6 交付审查](https://github.com/VigilanteWang/graphpermlist/issues/6)        | [PR #10](https://github.com/VigilanteWang/graphpermlist/pull/10)，`c6310f3` | 独立审查复现返回焦点失败并修复，完成干净构建、SQLite/API/UI 回归与 #2 验收映射。真实 SharePoint 页面、双宿主对照、其他平台及托管 CI 当时均未验证。[阶段记录](verification/phase-4.md) · [人工清单](verification/phase-4-human-review.md)                          |

## Compatibility decisions

- V1 使用 Nest 默认 Express、TypeORM + better-sqlite3 和版本化 SQLite 迁移。底层以 resource、version、type 和 GUID 保存 definitions。UI 按 permission value 合并，同一 definition 上应用类型与 consent 筛选。外部 SQL 驱动和部署留作单独范围。
- Vite 和 SPFx 分别构建，共享 Fluent UI v9 与 React 18.3.1。SPFx 1.24.1 使用独立 Heft rig。历史 React 依赖检查区分宿主 externals 和 SDK 内部依赖。对应 TypeScript 模块设置和浏览器构建目标见[当时的 README](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/README.md#typescript-与浏览器兼容基线)。
- V1 保留 189 条保守归入 Uncategorized 的 Graph definitions。family 数组改写逐项对比了 341 条 family 映射、8 条精确覆盖及 1,664 条 definitions，结果和分类摘要一致。[阶段 2 补充](verification/phase-2.md)
- V1 后曾研究双 SPFx 包，比较统一升级与分开发布的影响。后续父需求选择一包两模式，研究记录保留在[固定提交](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/implementation-plan.md#research-follow-up-spfx-solution-boundaries--2026-11-17)。

## Human review at every stage completion

阶段清单应记录实际提交、环境、步骤、预期与观察结果，以及未验范围。核对前置阶段在 main 上的代码和证据后，再开始已经授权的阶段。人工评审区分隔离数据、生产包检查和真实宿主运行，保留可复现的脱敏证据。

更早的命令流水、研究和实施决策可在[压缩前的实施计划](https://github.com/VigilanteWang/graphpermlist/blob/d391d57d33bcb34b7776b3df87bda413c32cdcc6/docs/implementation-plan.md)查阅。

## 目录发布物读取包拆分

- 在隔离副本以 PR #28 的 `cade534` 为基线，将发布物读取迁移到 [`@graph/catalog-publication-reader`](../catalog/publication-reader/src/index.ts)。入口显式导出清单、快照与现有错误类型，内部按清单、快照、definition 和共享校验拆分。逐项比较 35 个函数、类和常量，确认实现一致，并核对新增模块的中文文件头、TSDoc、关键规则和领域术语。
- Node 22.16.0、npm 10.9.2 下，`npm ci`、`npm run typecheck`、ESM/CommonJS 入口及 `node scripts/check-boundaries.mjs --shared-only` 通过。允许测试临时监听本机回环地址后，`npm run build:api` 生成的应用通过 131 项 Node 回归。另在隔离副本接入已有 JSON client 加载器预览并调整其包引用，构建、依赖检查和 77 项 JSON client 回归通过。
- 用默认商业云清单、仓库审批样例和固定 `--generated-at 2026-12-10T00:00:00.000Z` 分别运行 `npm run export:json` 和 `npm run verify:json`。拆分前后的 `current.json` 与快照逐字节一致，共 1,917 条 definitions、4 条禁用、60 条 RSC 排除。快照 SHA-256 为 `0d752b5e448fd574426326c6bd541189ad21a7741f8f88d82b05fbc7e74c8d52`。
- `npm run build:web`、`PERMISSIONS_OUTPUT_NAME=Commercial npm run build:spfx` 和 SPFx 包完整性检查通过。隔离端口运行 `npm run test:browser -- tests/browser/json-client.spec.ts`，2 项通过，覆盖读取和回退。真实 SharePoint 租户运行待验证。正式分支在 PR #28 合入后从重新核实的 `main` 建立。
- 已将拆分应用到 `codex/permission-approvals` 的当前工作树，并保留已有加载器拆分。当前工作树复验通过类型检查、ESM/CommonJS 入口、共享依赖边界、131 项 Node 回归和 2 项 Chromium 回归。固定生成时间导出的清单与快照仍与拆分前基线逐字节一致。
