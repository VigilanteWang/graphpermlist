# #15 最终人工验收

提交、构建环境、校验过的两份 schema 3 发布物和包身份见[本地证据](spfx-json-5.md)。以下真实环境项目均为 **blocked**，本轮没有指定且已明确授权的 SharePoint 测试环境以及对应的 API、测试账号、回退包和负载目标。验收前记录租户当前安装的 solution 版本、测试页面类型、旧实例属性、旧新 API 和 SQLite 配对、测试客户端版本，以及实际使用的包和两份发布物的摘要。操作及证据保留脱敏记录。

| 验收项 | 操作 | 预期 |
| --- | --- | --- |
| 1. 原 API 实例升级 | 在指定 App Catalog 比较已装版本和验收包的版本、solution ID、Web Part ID。保留一个已有的普通页面及有效的 `apiBaseUrl`，其 `catalogConfigPath` 留空。按[升级顺序](../catalog-hosts.md#api-客户端与服务端的升级和回退)先查混合版本，再在授权范围内切换，每步重载。 | 实例仍使用保存的 API 基址，五个目录查询返回预期数据，未读取选源文件。TLS 信任、CORS、GUID、consent 和详情正确。旧 client 仍在线时使用配对旧端。 |
| 2. 同包配置与页面宿主 | 普通页面添加两个相同 Web Part 实例，分别指定 API 与 JSON 的选源文件，比较 Home、Exchange、Mail family、筛选、禁用项和 `Mail.Read` 详情。从选择器创建 Single Part App Page，检查属性锁定。另在普通页配置来源后按[单部件流程](../catalog-hosts.md#单部件应用页)转换。改变主题和列宽，用键盘导航、打开并关闭详情，再移除一个实例。 | 两实例分别向自己的来源发请求。现代 API 进入 resource 仅加载一次 family，分类及筛选不重复读取。JSON 搜索复用已校验快照。窄栏、主题、焦点及外部页面样式正常，卸载不会影响另一实例。转换后的页保留配置并实际选中来源。 |
| 3. 文件权限与错误 | 用有权限和无权限的账号，逐一核对选源文件、manifest 与快照，并检查同 origin 跨站路径。覆盖缺文件 404、权限拒绝 403、未登录/过期会话 401 或登录 HTML、无效配置、旧 schema、损坏文件和摘要不符。恢复有效配置或文件及权限，点击对应重试。 | 读权限由真实 SharePoint 执行。未授权的内容读不到。坏配置报告配置错误，`Retry configuration` 只重试配置。坏快照报告目录错误，`Retry` 可恢复。已有快照刷新失败时仍可浏览原版本。 |
| 4. 两份 schema 3 与选源回退 | 按[发布步骤](../catalog-operations.md#manual-switch-and-rollback-in-sharepoint)先上传新版本、用读者权限读回并校验，再更新 `current.json`。记录两次 `Refresh snapshot` 的版本、时间、资源和详情，第二次恢复上一份校验通过的指针。另改动选源文件，分别重载改动前后及恢复后的页面。 | 新旧指针指向各自完整的校验快照，刷新不串版。已展开的来源详情和刷新按钮键盘焦点保留。选源配置只在重载时改变，指针可独立于配置回退。 |
| 5. 跨版本回退 | 用独立位置先校验配对的旧读取端与旧 manifest/快照，准备复原网站、SPFx 包、API 和兼容 SQLite。按[升级回退手册](../catalog-hosts.md#api-客户端与服务端的升级和回退)在授权环境演练。 | 跨 schema 恢复配对版本后，重载页面并核对五路由、内容、选源和 ACL。旧 client 不接入新版 API，旧 API 使用可读取的旧 SQLite。切换 SPFx 包影响安装范围内的 API 和 JSON 实例。 |
| 6. 真实负载 | 记录负载目标的 resource、definition、family 和历史版本数，记录 CPU、内存与并发。打开浏览器 Network 和 Performance，从冷缓存测首屏、首个 resource 可筛选、配置/指针/快照的请求序列与字节、解析校验及内存。并发 1/8/32 对照[本地读性能](spfx-json-5/read-benchmark.md)。 | 搜索无需重复下载快照。用实际 p50/p95、吞吐、SQL 和资源占用对照部署预算。以数据决定是否另立索引或快照分片改动。 |

在 [#15](https://github.com/VigilanteWang/graphpermlist/issues/15) 逐项记录「编号 · pass / change-needed / blocked · 预期 · 实际 · 脱敏证据」。验收结果分别记录本地 Chromium、SPFx 包检查、真实 SharePoint 页面以及目标环境负载。
