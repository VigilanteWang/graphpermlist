# #14 人工验收

使用阶段分支和 Node 22.16.0 / npm 10.9.2，从仓库根目录执行命令。SQLite、发布物及测试端口均使用隔离位置。线上操作另需指定环境与授权。配置示例、地址规则、升级与两种回退见[宿主操作说明](../catalog-hosts.md)。

1. **默认输入和发布物。** 执行以下命令。预期三份源均通过固定摘要校验，首次导入 1,917 条普通定义，第二次三个版本均显示 `reused: true`。两个目录各自产生 schema 2 快照，`verify:json` 成功。固定时间快照摘要见[阶段证据](../sharepoint-json-plan.md#stage-4-host-configuration--14)。

   ```sh
   npm ci
   npm run build:shared
   npm run build:api
   catalog_review_dir=$(mktemp -d)
   unset PERMISSIONS_CONFIG
   export SQLITE_PATH="$catalog_review_dir/catalog.sqlite"
   npm run db:migrate
   npm run import:data
   npm run import:data
   for day in 19 20; do
     npm run export:json -- --output "$catalog_review_dir/$day" --generated-at "2026-11-${day}T00:00:00.000Z"
     npm run verify:json -- --output "$catalog_review_dir/$day"
   done
   ```

2. **包身份及依赖。** 运行 `npm run typecheck`、`npm test`、`npm run build`、`npm run check:react`。在 `apps/spfx/sharepoint/solution/` 确认只有 `graph-permissions-explorer.sppkg`。将包作为 ZIP 查看。预期 AppManifest 的 ProductID 为 `6b548792-d67e-40d6-8bea-9050d4a80656`，版本为 `1.1.0.0`。唯一的 WebPart XML 内组件 ID 为 `125b85bf-862e-4c47-b499-c56fc875169c`，版本 `0.2.0`。对照 ComponentManifest 的入口文件与 ClientSideAssets 中的 JS。React / ReactDOM 来自宿主，版本 18.3.1。可用 `unzip -t` 检查包，`unzip -Z1` 查看文件名。

3. **生产网站。** 安装 Playwright Chromium 后，运行 `CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341 npm run test:browser`。用[构建示例](../catalog-hosts.md#独立网站)分别打开 API 和 JSON 网站。Graph 的首页卡片显示 1,660 个启用定义。进入 Graph，API 单独请求 categories 和 families。进入 Exchange、选 Mail family、筛选 Delegated，列表仅请求当前范围。对照 Mail.Read 的两种模式详情、官方文案、GUID 和来源文件摘要。JSON 只请求一次指针和一次快照，单项清单仍显示 Home 并支持 family 筛选。独立静态服务器可以在 API 停止时完成相同浏览。

4. **单包多实例和错误。** `tests/browser/spfx-config.spec.ts` 在 Chromium 加载生产 AMD bundle。检查空配置的旧实例、外置 API 和外置 JSON 实例各自的 Home、浏览状态和请求。更换配置、重载后才切换来源；改属性或卸载时迟到的结果不会更新实例。配置 401/403、404、登录 HTML、坏字段或越界路径应显示配置错误且没有备用请求。修复配置后用 **Retry configuration**；错误在 manifest 或快照时用 **Retry**。验证不带 SharePoint 凭据的 API 请求与当前用户权限下的同源文件读取分别走对应通道。

5. **两份 schema 2 回退。** 在本地静态目录保留步骤 1 的两个版本文件，先用 20 日的 `current.json` 加载 Home。把临时指针改成旧 schema，点 **Refresh snapshot** 应显示错误，并可继续浏览 20 日的目录。恢复为 19 日已验证的指针，刷新后从 Graph 来源详情确认生成时间为 19 日。配置文件地址和内容均无需调整。单独验收配置回退时恢复选源文件、重载页面，检查请求目的地。

6. **#15 真实 SharePoint 待验。** 在获得明确授权后，由管理员在指定测试环境验收旧页面升级、App Catalog 加载及双实例。分别使用可读及无权读取的账号检查真实 SPHttpClient 响应流、会话过期、跨站同源文件 ACL、API TLS/CORS、主题、窄栏、键盘/焦点、卸载、文件缓存与两种回退。记录请求次数、文件字节和耗时。目标平台性能和真实页面状态均需实测。

在 [#14](https://github.com/VigilanteWang/graphpermlist/issues/14) 按“步骤编号 · pass / change-needed / blocked · 预期 · 实际 · 脱敏证据”提交结果。涉及租户的步骤可以记录 blocked 和缺少的环境。
