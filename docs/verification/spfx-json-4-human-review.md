# #14 人工验收

本清单用于 [PR #21](https://github.com/VigilanteWang/graphpermlist/pull/21) 的 schema 3 验收。请记录实际检出的提交及工作树状态，使用 Node 22.16.0 和 npm 10.9.2，从干净检出的仓库根目录执行，避免使用已有 SQLite、发布目录和开发服务。

默认输入修复与阶段前置条件见 [main 基线](../sharepoint-json-plan.md#main-baseline-and-stage-gates)，#14 初次提交的 schema 2 结果见[阶段记录](../sharepoint-json-plan.md#stage-4-host-configuration--14)，配置与快照回退见[宿主操作说明](../catalog-hosts.md)。

1. **默认输入和发布物。** 预期三份源均通过固定摘要校验，首次导入 1,917 条普通定义，第二次三个版本均显示 `reused: true`。核对默认发布布局中的 `source.json`，校验 `catalog/` 中的指针与快照，再分别发布和独立校验两份固定时间的 schema 3 产物。确认两个 `current.json` 的 schema 均为 3，校验输出各报告 2,003,358 字节、1,917 条普通定义、4 条禁用及排除 60 条 RSC 定义。

   ```sh
   npm ci
   npm run build:shared
   npm run build:api
   catalog_review_dir=$(mktemp -d)
   export PERMISSIONS_CONFIG=""
   export SQLITE_PATH="$catalog_review_dir/catalog.sqlite"
   npm run db:migrate
   npm run import:data
   npm run import:data
   npm run export:json
   npm run verify:json -- --output ./release/permissions/catalog
   npm run export:json -- --output "$catalog_review_dir/19" --generated-at 2026-11-19T00:00:00.000Z
   npm run verify:json -- --output "$catalog_review_dir/19"
   npm run export:json -- --output "$catalog_review_dir/20" --generated-at 2026-11-20T00:00:00.000Z
   npm run verify:json -- --output "$catalog_review_dir/20"
   ```

   | 生成时间（UTC）          | Artifact version                                                   | 快照 SHA-256                                                       |
   | ------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
   | 2026-11-19T00:00:00.000Z | `651f90f6805919abb80ac620a5b9ceabd53e1f31c44ebae19601723b91467083` | `738e32aaf5aedbc9e709c1a91584ab717bcd4e3b13648873faeefc7734829f1c` |
   | 2026-11-20T00:00:00.000Z | `e4235a34a362abdbf9200ac4be7be7886cba34bf1ac3124a55d72bd6908df61f` | `1e8e00c6b0ba7c741a00745b7e72803bdf92c232b6ce9090b82a9bebf11d9ae4` |

2. **包身份及依赖。** 运行 `npm run typecheck`、`npm test` 和 `npm run build`。根构建包含 SPFx 生产打包及 React、共享依赖和打包产物检查，`export:json` 也执行发布所需的边界检查。在 `apps/spfx/sharepoint/solution/` 确认只有一份 `graph-permissions-explorer.sppkg`。用 `unzip -t` 检查包完整性，`unzip -Z1` 查看文件名，并记录该次构建的提交、包版本及 `shasum -a 256` 摘要。预期 AppManifest 的 ProductID 为 `6b548792-d67e-40d6-8bea-9050d4a80656`，solution 版本为 `1.3.0.0`。唯一的 Web Part XML 内组件 ID 为 `125b85bf-862e-4c47-b499-c56fc875169c`，版本为 `0.2.0`。ComponentManifest 支持 `SharePointWebPart` 和 `SharePointFullPage`，入口对应 ClientSideAssets 内的 JS。React / ReactDOM 来自宿主，版本为 18.3.1。

3. **生产网站。** 完成构建后运行 `CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341 npm run test:browser`。本机缺少 Playwright Chromium 时，先运行 `npx playwright install chromium`。用[构建示例](../catalog-hosts.md#独立网站)分别打开 API 和 JSON 网站。Graph 的首页卡片显示 1,660 个启用定义。进入 Graph，API 单独请求 categories 和 families。进入 Exchange、选 Mail family、筛选 Delegated，列表仅请求当前范围。对照 Mail.Read 的两种模式详情、官方文案、GUID 和来源文件摘要。JSON 只请求一次指针和一次快照，单项清单仍显示 Home 并支持 family 筛选。独立静态服务器可以在 API 停止时完成相同浏览。

4. **单包多实例和错误。** `tests/browser/spfx-config.spec.ts` 在 Chromium 加载生产 AMD bundle。检查直接配置 API 属性、外置 API 和外置 JSON 的实例各自的 Home、浏览状态和请求。更换配置、重载后才切换来源；改属性或卸载时迟到的结果不会更新实例。配置 401/403、404、登录 HTML、坏字段或越界路径应显示配置错误且没有备用请求。修复配置后用 **Retry configuration**；错误在 manifest 或快照时用 **Retry**。验证不带 SharePoint 凭据的 API 请求与当前用户权限下的同源文件读取分别走对应通道。

5. **两份 schema 3 回退。** 在本地静态目录保留步骤 1 的两个版本文件，先用 20 日的 `current.json` 加载 Home。把临时指针的 `schemaVersion` 改为不支持的数字版本，点 **Refresh snapshot** 应显示错误，并可继续浏览 20 日的目录。恢复为 19 日已验证的指针，展开 Graph 来源详情，用键盘聚焦 **Refresh snapshot** 并按 Enter。预期来源详情保持展开，生成时间更新为 19 日，焦点留在刷新按钮上。单独验收配置回退时恢复选源文件、重载页面，检查请求目的地。

6. **#15 真实 SharePoint 待验。** 在获得明确授权后，由管理员在指定测试环境核对包的 solution 版本，验收 App Catalog 安装、普通页面双实例与[单部件应用页](../catalog-hosts.md#单部件应用页)选择器、属性锁定及转换后的配置。分别使用可读及无权读取的账号检查真实 SPHttpClient 响应流、会话过期、跨站同源文件 ACL、API TLS/CORS、主题、窄栏、键盘与焦点、卸载、缓存与两种回退。记录请求次数、文件字节和耗时。此项需要真实租户中的实测记录，前五项覆盖本地构建、网站和模拟 SharePoint 上下文。

在 [#14](https://github.com/VigilanteWang/graphpermlist/issues/14) 按“步骤编号 · pass / change-needed / blocked · 预期 · 实际 · 脱敏证据”提交结果。涉及租户的步骤可以记录 blocked 和缺少的环境。
