# Implementation plan

## Epic #36 第二批交互性能

[第一批 PR #45](https://github.com/VigilanteWang/graphpermlist/pull/45) 已合入。主工作树初始干净，`git fetch origin main`、`git ls-remote origin refs/heads/main`、main 均为 `3bcfd86`。本批按授权共用分支 `codex/react-batch-36` 和一个 PR，每步独立提交。仅使用默认 commercial 三资源（1,917 definitions）与示例审批。Node 22.16.0、npm 10.9.2，`npm ci` 安装 1,416 个包，基线 `npm run build` 通过。

### 测量方法

1. 用 `npm run build:shared` 和 `npm run build:api` 编译。按下方回归命令设置示例审批，用 `node tests/browser/start-api.mjs` 在回环地址启动内存 SQLite 服务。用 `npm run export:json -- --output "$dir"` 和 `npm run verify:json -- --output "$dir"` 生成并校验临时快照。
2. 生产 Web 用 Vite build，API 指向上述服务，JSON 指向同源 current.json。仅在临时构建注入函数入口计数和 ExplorerShell 无依赖数组的 useLayoutEffect 提交计数。Chromium 141.0.7390.37，1440×900，减少动画，逐次新建页面，待数据稳定后操作。CDP Emulation.setCPUThrottlingRate 取 1 和 4。每组 3 次，按指标取中位数，另标的探索样本除外。
3. 表中调用依次为 PermissionGrid / DefinitionField / 外壳提交。DOM 为 catalog-body 内元素数。耗时依次为 PerformanceObserver 最长任务 / CDP Performance.getMetrics 的 ScriptDuration 和 LayoutDuration 增量，单位 ms。0 表示未观察到 ≥50 ms 的长任务或耗时四舍五入为零。窗口从操作前至结果出现后两帧加 180 ms，正常动画加 550 ms，包含自动化开销，不等同于用户等待时间。GET 为新增目录请求，JSON 查询为本地调用，文件读取另计。

### S02 · [#38](https://github.com/VigilanteWang/graphpermlist/issues/38)

依次进入 Graph → Entra ID 或 Power BI Service，Expand all 后收导航、打开首行、Escape 关闭。base 为 main，memo 仅用 useCallback 稳定引用和 React.memo 默认比较。点击时仍从宿主取 activeElement。两组计数各为 355/634、202/204，焦点回到 APIConnectors.Read.All 和 App.Read.All。ResizeObserver 的卸载 disconnect 保持原样。

| 构建、数据与操作 | 宽度、动效、CPU | 调用 | DOM | 耗时 | GET/JSON 查询 |
| --- | --- | --- | --- | --- | --- |
| base graph close | 1440 reduce 1 | 123/2840/1 | 26380 | 186/188/7 | 0/0 |
| base graph close | 1440 reduce 4 | 123/2840/1 | 26380 | 654/659/20 | 0/0 |
| base graph nav | 1440 reduce 1 | 123/2840/1 | 26380 | 222/221/26 | 0/0 |
| base graph nav | 1440 reduce 4 | 123/2840/1 | 26380 | 824/782/106 | 0/0 |
| base graph open | 1440 reduce 1 | 123/2840/1 | 26380 | 216/192/7 | 1/0 |
| base graph open | 1440 reduce 4 | 123/2840/1 | 26380 | 862/750/25 | 1/0 |
| base power close | 1440 reduce 1 | 60/1616/1 | 10048 | 83/84/4 | 0/0 |
| base power close | 1440 reduce 4 | 60/1616/1 | 10048 | 304/310/15 | 0/0 |
| base power nav | 1440 reduce 1 | 60/1616/1 | 10048 | 99/107/11 | 0/0 |
| base power nav | 1440 reduce 4 | 60/1616/1 | 10048 | 382/397/43 | 0/0 |
| base power open | 1440 reduce 1 | 60/1616/1 | 10048 | 99/92/3 | 1/0 |
| base power open | 1440 reduce 4 | 60/1616/1 | 10048 | 393/347/11 | 1/0 |
| memo graph close | 1440 reduce 1 | 0/0/1 | 26380 | 0/18/7 | 0/0 |
| memo graph close | 1440 reduce 4 | 0/0/1 | 26380 | 202/79/23 | 0/0 |
| memo graph nav | 1440 reduce 1 | 0/0/1 | 26380 | 56/49/24 | 0/0 |
| memo graph nav | 1440 reduce 4 | 0/0/1 | 26380 | 223/231/99 | 0/0 |
| memo graph open | 1440 reduce 1 | 0/0/1 | 26380 | 52/29/6 | 1/0 |
| memo graph open | 1440 reduce 4 | 0/0/1 | 26380 | 209/109/24 | 1/0 |
| memo power close | 1440 reduce 1 | 0/0/1 | 10048 | 0/11/4 | 0/0 |
| memo power close | 1440 reduce 4 | 0/0/1 | 10048 | 69/38/14 | 0/0 |
| memo power nav | 1440 reduce 1 | 0/0/1 | 10048 | 0/29/11 | 0/0 |
| memo power nav | 1440 reduce 4 | 0/0/1 | 10048 | 104/111/41 | 0/0 |
| memo power open | 1440 reduce 1 | 0/0/1 | 10048 | 0/20/3 | 1/0 |
| memo power open | 1440 reduce 4 | 0/0/1 | 10048 | 86/68/11 | 1/0 |

定向运行 `npm run test:browser -- catalog.spec.ts -g "expanded Entra|User.Read opens|search expansion"`，3 项通过，含末行详情关闭后的滚动位置和键盘焦点。

### S03 · [#39](https://github.com/VigilanteWang/graphpermlist/issues/39)

从 memo 的折叠 Entra ID 分别 Expand all 或输入 a，结果均为 355/634，起始 scrollTop 为 0。两项临时对照单独从 memo 构建。以最后一行 VerifiedId-Profile.ReadWrite.All 做 Chromium window.find 检查，再跳到底部，350 ms 后重读高度。

- lazy 用 IntersectionObserver 首次相交时才挂载，之后保留。每行预估 130px，表头 40px。首次只能找到部分行，末行查找失败，未挂载的按钮也无法 Tab 到达。宽屏高度 59,508 → 60,103px。排除。
- cv 仅给 AccordionPanel 添加 content-visibility auto 和相同的固有高度估算。仍挂载全部表格。能找到末行，但宽屏高度 63,604 → 65,023px，布局时间增加。排除。上述两案均未进入产品代码。
- group 保留全部表格和原 useMemo 依赖。只向本轮 Map 内每个 family 独有的数组追加。用真实 Entra 列表在 Node 中对两种分组做 deepStrictEqual，保留 family、行顺序与行对象。新建分组数组从 355 减到 123，省去 897 次已有行引用复制。各预热一万轮，再做三组各一万轮，单次中位数约 22.4 → 10.8 μs。首次挂载量没有变化，不能据此宣称解决了大表长任务。
- `npm run test:browser -- catalog.spec.ts -g "broad search|expanded Entra"` 两项通过，覆盖 580px 查找和 Tab、清空搜索、末行焦点和滚动。另用 `node_modules/.bin/tsc --noEmit --strict --target ES2022 --module NodeNext --skipLibCheck tests/browser/catalog.spec.ts` 通过。

| 构建与操作 | 宽度、动效、CPU | 调用 | DOM | 耗时 | GET/JSON 查询 |
| --- | --- | --- | --- | --- | --- |
| cv search | 1440 reduce 1 | 123/1420/4 | 26380 | 505/358/188 | 1/0 |
| cv search | 1440 reduce 4 | 123/1420/4 | 26380 | 1819/1258/708 | 1/0 |
| cv expand | 1440 reduce 1 | 123/1420/1 | 26380 | 466/323/167 | 0/0 |
| cv expand | 1440 reduce 4 | 123/1420/1 | 26380 | 1736/1205/680 | 0/0 |
| group search | 1440 reduce 1 | 123/1420/4 | 26380 | 403/302/107 | 1/0 |
| group search | 1440 reduce 4 | 123/1420/4 | 26380 | 1536/1105/436 | 1/0 |
| group expand | 1440 reduce 1 | 123/1420/1 | 26380 | 424/295/102 | 0/0 |
| group expand | 1440 reduce 4 | 123/1420/1 | 26380 | 1598/1063/421 | 0/0 |
| lazy search | 1440 reduce 1 | 16/180/4 | 4449 | 57/81/25 | 1/0 |
| lazy search | 1440 reduce 4 | 16/180/4 | 4449 | 230/294/94 | 1/0 |
| lazy expand | 1440 reduce 1 | 16/180/1 | 4449 | 64/72/20 | 0/0 |
| lazy expand | 1440 reduce 4 | 16/180/1 | 4449 | 244/250/82 | 0/0 |
| memo search | 1440 reduce 1 | 123/1420/4 | 26380 | 415/308/112 | 1/0 |
| memo search | 1440 reduce 4 | 123/1420/4 | 26380 | 1537/1106/438 | 1/0 |
| memo expand | 1440 reduce 1 | 123/1420/1 | 26380 | 452/317/104 | 0/0 |
| memo expand | 1440 reduce 4 | 123/1420/1 | 26380 | 1624/1079/432 | 0/0 |

补充探索每格单次。两操作列依次为表格首次调用 / DOM / 最长任务 / 脚本 / 布局，末两列为能否查找及滚动高度变化。宽窄均为网站容器，正常动画时高度还受过渡影响。另执行 `npm run build:spfx` 和 `npm run test:browser -- spfx-config.spec.ts -g "narrow packaged"`，生产 AMD 模拟宿主 580px 两种动效均通过，展开、收起、搜索、末行和计数正确。

| 构建、宽度、动效、CPU | 展开 | 搜索 a | 展开查找与高度 | 搜索查找与高度 |
| --- | --- | --- | --- | --- |
| cv 1440 no-preference 1 | 123/26380/429/307/148 | 123/26380/428/313/155 | True 46760→48179 | True 47280→48699 |
| cv 1440 no-preference 4 | 123/26380/1966/1308/741 | 123/26380/1776/1258/660 | True 50637→52056 | True 62621→64040 |
| cv 580 no-preference 1 | 123/26380/417/292/156 | 123/26380/402/295/151 | True 49405→53388 | True 49685→53668 |
| cv 580 no-preference 4 | 123/26380/1493/996/579 | 123/26380/1486/1040/600 | True 67888→71871 | True 72882→76865 |
| cv 580 reduce 1 | 123/26380/383/264/138 | 123/26380/389/278/144 | True 74302→78285 | True 74302→78285 |
| cv 580 reduce 4 | 123/26380/1896/1164/859 | 123/26380/1484/1032/596 | True 74302→78285 | True 74302→78285 |
| lazy 1440 no-preference 1 | 16/4449/73/75/29 | 16/4449/59/76/29 | False 59508→60103 | False 59508→60103 |
| lazy 1440 no-preference 4 | 16/4449/234/231/78 | 16/4449/230/287/94 | False 59508→60103 | False 59508→60103 |
| lazy 580 no-preference 1 | 12/3901/55/64/26 | 12/3901/0/76/30 | False 63183→64822 | False 63183→64822 |
| lazy 580 no-preference 4 | 12/3901/198/203/73 | 12/3901/196/283/95 | False 63183→64822 | False 63183→64822 |
| lazy 580 reduce 1 | 12/3901/56/66/19 | 12/3901/0/71/24 | False 63183→64822 | False 63183→64822 |
| lazy 580 reduce 4 | 12/3901/188/202/65 | 12/3901/180/245/83 | False 63183→64822 | False 63183→64822 |
| memo 1440 no-preference 1 | 123/26380/423/294/111 | 123/26380/394/292/149 | True 80585→80585 | True 80585→80585 |
| memo 1440 no-preference 4 | 123/26380/1815/1224/477 | 123/26380/1898/1341/541 | True 80585→80585 | True 80585→80585 |
| memo 580 no-preference 1 | 123/26380/443/289/127 | 123/26380/390/287/155 | True 122185→122185 | True 122185→122185 |
| memo 580 no-preference 4 | 123/26380/1641/1058/457 | 123/26380/1475/1027/459 | True 122185→122185 | True 122185→122185 |
| memo 580 reduce 1 | 123/26380/408/265/110 | 123/26380/370/274/111 | True 122185→122185 | True 122185→122185 |
| memo 580 reduce 4 | 123/26380/1728/1118/496 | 123/26380/1548/1064/519 | True 122185→122185 | True 122185→122185 |

### S04 · [#40](https://github.com/VigilanteWang/graphpermlist/issues/40)

从 group 到 debounce。Power BI Service 聚焦输入框，Playwright pressSequentially 输入 report，delay 75 ms。API 原来依次发送 r、re、rep、repo、repor、report，现仅 report。JSON 冷启动读取 current.json 和快照，热查询两版均零新增文件读取。两种模式最终均为 8 permissions、8 definitions，输入保持焦点。另复测 Entra ID 的 a。250 ms 等待计入响应延迟，不计为脚本执行。单次输入的等待和大结果成本仍在。

- 输入值与提交词分开，等待时停用旧 load，沿用 AbortSignal 和迟到保护。其他筛选与当前词一起提交。合成期间不提交，切 resource 丢弃未确认候选。清空、Reset、切换、慢输、模拟中文 composition 和 75 ms 输入见 `npm run test:browser -- search.spec.ts`，原 5 项通过。自审补测合成结束时清空、合成中切 resource 保留合成前草稿。修复前两项均失败，改用本次确认信号和合成前的草稿后，集成分支 7 项通过。另复验 catalog.spec.ts 的乱序、展开记忆、三类 Retry 和 spfx-config.spec.ts 卸载。输入法用合成事件模拟，未使用系统输入法。
- 复核 Effect。试过按分组身份直接派生搜索展开，report 外壳提交从防抖版 10 降到 9，但 4× 的 a 仍需 123 张表，最长任务 1,846 ms，未证明大结果改善，沿用原展开记忆。目录清空写入与重试保留数据、详情清空写入与同键重开相关。保留两者，外壳计数不包含详情组件内部独立提交。

| 构建与场景 | 宽度、动效、CPU | 调用 | DOM | 耗时 | GET/JSON 查询 |
| --- | --- | --- | --- | --- | --- |
| debounce a search | 1440 reduce 1 | 123/1420/5 | 26380 | 469/353/164 | 1/0 |
| debounce a search | 1440 reduce 4 | 123/1420/5 | 26380 | 1907/1447/533 | 1/0 |
| debounce json type | 1440 reduce 1 | 2/32/10 | 406 | 0/30/6 | 0/1 |
| debounce json type | 1440 reduce 4 | 2/32/10 | 406 | 87/133/25 | 0/1 |
| debounce report type | 1440 reduce 1 | 2/32/10 | 406 | 0/30/5 | 1/0 |
| debounce report type | 1440 reduce 4 | 2/32/10 | 406 | 72/114/23 | 1/0 |
| group a search | 1440 reduce 1 | 123/1420/4 | 26380 | 403/302/107 | 1/0 |
| group a search | 1440 reduce 4 | 123/1420/4 | 26380 | 1536/1105/436 | 1/0 |
| group json type | 1440 reduce 1 | 130/1704/18 | 406 | 190/355/96 | 0/6 |
| group json type | 1440 reduce 4 | 130/1704/18 | 406 | 742/1263/352 | 0/6 |
| group report type | 1440 reduce 1 | 130/1704/24 | 406 | 194/355/103 | 6/0 |
| group report type | 1440 reduce 4 | 130/1704/24 | 406 | 672/1323/318 | 6/0 |

### S05 · [#20](https://github.com/VigilanteWang/graphpermlist/issues/20)

从 debounce 到 cache。性能表记录各步候选构建，自审后补的合成边界和取消后校验顺序只做回归，未重采整套数据。在 Graph → Bookings 展开，打开 Bookings.Manage.All 两次，每次 Escape，再返回、重进，依次选 Application、Delegated、Application。首次详情、首次 A 和 B 各一个 GET。重开、返回、重进、回到 A 各从一个降为零。列表为 4/8，类型筛选均为 4/4，行类型随之更新。返回为 1,034/1,660 并聚焦 Bookings。生产网站和打包后的 AMD 模拟宿主另用同一套断言覆盖 Exchange 54/73、两条详情 GUID、焦点和缓存命中。补充探针在 usePermissionDetails 内统计提交，原速和 4× 各一次，首次打开 3 次，缓存重开 2 次。保留清空写入，未把可重开的相同键当成同一次请求。

每实例共用 32 项 LRU，5 分钟自校验成功起算，命中不续期。只有 ready 可写入。URL 保持原编码，仅键排序和忽略空 q、showDisabled=false。并发请求独立，按发出顺序保护较新的成功结果。命中交付独立副本。导入后旧页可能短时间混用不同版本，见[刷新说明](catalog-hosts.md#api-查询缓存)。跨版本测试先检查旧实例，再用新 client 验证同一服务的最新分类、审批和 2,001 条拒绝。服务端、共享契约和 JSON client 没有改动。

| 构建与操作 | CPU | 调用 | DOM | 耗时 | GET |
| --- | --- | --- | --- | --- | --- |
| debounce 详情初开 | 1 | 0/0/1 | 347 | 0/12/2 | 1 |
| debounce 详情重开 | 1 | 0/0/1 | 347 | 0/10/2 | 1 |
| debounce 返回 | 1 | 0/0/3 | 174 | 0/9/2 | 1 |
| debounce 再进入 | 1 | 2/16/3 | 347 | 0/11/4 | 1 |
| debounce A | 1 | 2/16/3 | 239 | 0/10/3 | 1 |
| debounce B | 1 | 2/16/3 | 231 | 0/8/2 | 1 |
| debounce 回到 A | 1 | 2/16/3 | 239 | 0/8/2 | 1 |
| debounce 详情初开 | 4 | 0/0/1 | 347 | 0/51/5 | 1 |
| debounce 详情重开 | 4 | 0/0/1 | 347 | 0/40/6 | 1 |
| debounce 返回 | 4 | 0/0/3 | 174 | 0/32/7 | 1 |
| debounce 再进入 | 4 | 2/16/3 | 347 | 0/37/14 | 1 |
| debounce A | 4 | 2/16/3 | 239 | 0/34/9 | 1 |
| debounce B | 4 | 2/16/3 | 231 | 0/32/10 | 1 |
| debounce 回到 A | 4 | 2/16/3 | 239 | 0/33/10 | 1 |
| cache 详情初开 | 1 | 0/0/1 | 347 | 0/11/1 | 1 |
| cache 详情重开 | 1 | 0/0/1 | 347 | 0/6/1 | 0 |
| cache 返回 | 1 | 0/0/2 | 174 | 0/6/2 | 0 |
| cache 再进入 | 1 | 2/16/2 | 347 | 0/8/3 | 0 |
| cache A | 1 | 2/16/3 | 239 | 0/9/2 | 1 |
| cache B | 1 | 2/16/3 | 231 | 0/9/3 | 1 |
| cache 回到 A | 1 | 2/16/2 | 239 | 0/7/2 | 0 |
| cache 详情初开 | 4 | 0/0/1 | 347 | 0/58/7 | 1 |
| cache 详情重开 | 4 | 0/0/1 | 347 | 0/33/5 | 0 |
| cache 返回 | 4 | 0/0/2 | 174 | 0/28/7 | 0 |
| cache 再进入 | 4 | 2/16/2 | 347 | 56/39/14 | 0 |
| cache A | 4 | 2/16/3 | 239 | 0/47/14 | 1 |
| cache B | 4 | 2/16/3 | 231 | 0/41/12 | 1 |
| cache 回到 A | 4 | 2/16/2 | 239 | 0/38/12 | 0 |

### 第二批复验与交接

在根目录按顺序运行，避免编译共享包时 Vite 重载干扰页面状态。

```sh
export PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}'
unset CATALOG_TEST_RESOURCE_CONFIG
npm test
npm run typecheck
npm run build
node scripts/check-boundaries.mjs
node_modules/.bin/tsc --noEmit --strict --target ES2024 --module NodeNext --skipLibCheck tests/browser/{catalog,spfx-config,website-config,search}.spec.ts
export CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341
export PERMISSIONS_APPROVALS_CSV="$PWD/data/commercial/permission-approvals.example.csv"
npm run test:browser
dir=$(mktemp -d)
node tests/fixtures/add-verification-resource.mjs "$dir"
jq '.resources |= .[:1]' "$dir/catalog-resources.json" > "$dir/one.json"
CATALOG_TEST_RESOURCE_CONFIG="$dir/catalog-resources.json" npm run test:browser -- multi-resource.spec.ts -g 'fourth resource|Home and navigation'
CATALOG_TEST_RESOURCE_CONFIG="$dir/one.json" npm run test:browser -- multi-resource.spec.ts -g single-entry
git diff --check main
node scripts/check-advisories.mjs
```

- 本地 typecheck、build、单测 151 项通过。原三项跨版本断言曾命中旧数据，补上新旧实例对照后通过。候选 2,000 条完整返回，2,001 条列表与搜索统计返回 422。JSON 热快照无额外文件读取，主动刷新、失败保留原快照和回退通过。浏览器文件补充类型检查使用 ES2024，覆盖现有 Promise.withResolvers。
- 首次全量浏览器与 npm test 的预编译有重叠。第一个分类测试计数缺失，失败快照停在 Home，怀疑 Vite 重载。独立端口 3242/5342 原样重复 3 次通过。顺序全量复跑 86 项通过、2 项按清单跳过。专用清单四资源 2 项和单资源 1 项通过。自审补充 IME 两项后，搜索组 7 项通过。最终本地全量 88 通过、2 项按清单跳过。Linux Headless Shell 对末行和对照词 Permission 均返回 false。目录测试改用同版本完整 Chromium 和 en-US，离开输入框后校验原生查找返回值、完整选中文字及末行按钮归属，保留 Tab 和滚动断言。macOS 与 Linux 全量通过。未单独归因于可执行文件或区域设置。远端最终检查见 PR #46。
- 最终生产代码补测（含详情提交探针），原速和 4× 各 3 次。Expand all 最长任务 474 / 1,884 ms，a 为 462 / 1,741 ms。两者均为 123 张表、26,380 个正文元素，末行可查找。report 的 API 脚本为 42 / 116 ms，JSON 为 41 / 111 ms，6 组均仅提交一次，结果 8/8。Bookings 重开、返回、重进和切回 A 均零新增 GET。各次采样存在波动，未解决大结果的首次挂载成本。
- 包检查使用现有 check-boundaries 脚本，仓库无旧的 check:react 命令。React 18.3.1、浏览器依赖、唯一 solution 和 Web Part 标识及 `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg` 通过，版本仍为 1.3.0.0。复核中文模块头、声明、规则与边界注释，界面与领域术语沿用原文。
- 依赖审计退出 1。全树 known 18、added 14、removed 0，生产 0。npm explain 定位 SPFx 工具链 html-loader → html-minifier-terser 7.2.0（8 条）、debug-certificate-manager → node-forge 1.4.6（6 条）。与 main 的清单、锁文件和审计基线无差异。合并前单独处理上游修复与远端检查，未增加豁免。
- [真实 SharePoint](catalog-hosts.md#sharepoint-runtime-checks) 的站点主题、实例与账号隔离、外部依赖、权限、实际输入法和网络性能仍待验证。当前只交付本地与模拟宿主证据。未合并、关单、部署、上传或启动 #41、#44。下批待授权后从已核实的 main 重新建立基线。

## Epic #36 第一批安全检查

[父需求 #36](https://github.com/VigilanteWang/graphpermlist/issues/36) 本批按授权合用分支 `codex/security-batch-36` 和一个 PR，各 Issue 独立提交。主工作树初始干净，`git fetch origin main`、`git ls-remote origin refs/heads/main` 与本地 main 同为 `6c27a5fdc9753e3e1ef72a0413474c40a0ef1e96`，开始时没有开放 PR。

### S01 · [#37](https://github.com/VigilanteWang/graphpermlist/issues/37)

[审计表、全部 42 条公告、锁文件变化与复查条件](dependency-audit.md)。Nest 核心 11.2.15、TypeORM 1.1.4、csv-parse 7.0.3、Microsoft SPFx 1.24.2。保留 React 18.3.1。全树 127 → 46，Critical 24 → 0，High 21 → 11，omit dev 28 → 0。三份数据摘要匹配。残留 14 条工具链公告。

两版均以 Node 22.16.0、npm 10.9.2、Chromium 141.0.7390.37 原速运行。沿用测试定义的视口和动效，含 320px、915×705、1135×900、减少动效和正常动效。默认 commercial 三资源共 1,917 definitions。旧版复用已有安装，候选版先执行 `npm ci`。在仓库根执行以下命令。

```sh
export CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341
export PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= PERMISSIONS_APPROVALS_COLUMN_MAP='{}'
unset CATALOG_TEST_RESOURCE_CONFIG
npm run typecheck
npm test
npm run build
node scripts/check-boundaries.mjs
export PERMISSIONS_APPROVALS_CSV="$PWD/data/commercial/permission-approvals.example.csv"
npm run test:browser
dir=$(mktemp -d)
node tests/fixtures/add-verification-resource.mjs "$dir"
jq '.resources |= .[:1]' "$dir/catalog-resources.json" > "$dir/one.json"
CATALOG_TEST_RESOURCE_CONFIG="$dir/catalog-resources.json" npm run test:browser -- multi-resource.spec.ts -g 'fourth resource|Home and navigation'
CATALOG_TEST_RESOURCE_CONFIG="$dir/one.json" npm run test:browser -- multi-resource.spec.ts -g single-entry
git diff --check
```

两版类型、132 项单测、构建、包与边界检查通过。浏览器各通过 74 项，按清单跳过 2 项。候选版另用端口 3242/5342 补验四资源 2 项、单资源 1 项通过。覆盖网站与模拟 AMD 宿主 API/JSON。核对改动的 SPFx 源码注释与实际 getter。唯一 solution 和 Web Part 标识及包名不变。真实 SharePoint 外部组件供应、主题、身份及文档库权限待验，未部署。

### S07 · [#42](https://github.com/VigilanteWang/graphpermlist/issues/42)

原 HTTP 和 CLI 共用可写模块。现在由入口选择角色，HTTP 不注册导入服务或迁移，文件使用 SQLite readonly，内存连接启用 query_only。只有 migrate 注册迁移并允许建库，import 只打开已有库。测试夹具单独组装可写模块。应用响应头、标识、日志和[代理职责](catalog-operations.md#api-与反向代理的安全职责)已分开。保留 Express、DTO、CORS 与错误契约。

```sh
npm run build:api
export SQLITE_PATH="$(mktemp -d)/sub/db.sqlite"
export PERMISSIONS_CONFIG="$PWD/data/commercial/catalog-resources.json"
export PERMISSIONS_APPROVALS_CSV="$PWD/data/commercial/permission-approvals.example.csv"
export PERMISSIONS_APPROVALS_COLUMN_MAP='{}'
npm run start:api
npm run import:data
npm run db:migrate
npm run import:data
npm run import:data
PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= node --test tests/*.test.mjs
npm run typecheck
```

逐条运行。缺库的前两条启动与导入命令均按预期退出 1，无文件或目录产生。3 次迁移、1,917 条导入及第二次全复用通过。135 项测试通过，含文件与内存拒写、错误脱敏、CORS 预检、400/413、失败回退及旧库升级。用写连接造数、真实只读 HTTP 查询，2,000 条完整返回，2,001 条超限搜索返回 422，无搜索的分类统计仍为 2,001。复核源码文件头、声明、关键逻辑中文注释和英文契约。真实反向代理、文件账号权限及平台日志待验。

### S08 · [#43](https://github.com/VigilanteWang/graphpermlist/issues/43)

原基线没有工作流。[Catalog verification](../.github/workflows/verify.yml) 仅在目标为 main 的 PR 上运行依赖审计和回归测试。项目用于演示，不安排每周审计。固定 checkout、setup-node 提交，仅授予 contents read，关闭凭据持久化和自动缓存。无租户凭据、私有输入或产物上传。审批示例只传给 Chromium。

取消定时任务后，使用 Node 和 yaml 解析工作流，与 `985d9fa` 比对，确认仅保留目标为 main 的 pull_request，移除冗余事件判断，两项任务的步骤与权限不变。`node scripts/check-advisories.mjs` 无新增或移除，生产命中 0。`node --test tests/advisories.test.mjs` 两项通过。远端结果见 PR #45 的对应提交。

1. 执行 `node scripts/check-advisories.mjs`。有依赖和仅有锁文件、工作区清单的环境均通过。[基线](../.github/audit-baseline.json) 对应 S01 的 14 条 GHSA、18 个公告与安装路径组合。全树 known 18、added 0、removed 0，生产为 0。脚本报告新增与消失的公告，按严重度、路径和版本复核，拒绝未知或不完整报告。新增命中或生产命中使任务失败。基线改动须单独审阅原因和移除条件，修复后删去对应记录。
2. 执行 `node --test tests/advisories.test.mjs tests/sensitive-files.test.mjs`。4 项通过，含模拟严重度、版本和范围变化、报告错误、`git check-ignore --no-index` 和 `git ls-files`。两份 .env.example、示例 CSV、脱敏源及测试夹具均可跟踪，索引命中忽略规则 0 项。真实审批 CSV 放在仓库外或 temp/、data/private/、data/approvals/。任意目录下的 permission-approvals*.csv 默认忽略，仅保留指定示例。忽略规则不能阻止强制添加、任意改名或清除历史记录。
3. `actionlint .github/workflows/verify.yml`（1.7.12）通过。按 S01 命令复验，第二次 `npm ci` 安装 1,416 个包，类型、构建和 SPFx 边界通过。新增审计测试前 `npm test` 137 项通过。加入后 `node --test tests/*.test.mjs` 139 项通过。复查脚本文件头、函数说明和关键逻辑中文注释。最终浏览器及远端运行记录见本批 PR 和 #43。
4. 建议合并前确认 audit 与 regression 通过并审阅基线变化。GitHub 接口未返回 Dependabot alerts、Secret scanning、Push protection 和 main 分支保护状态，均未知。未更改远端设置。后续从本批 PR 的 HEAD 核对 CI 和 Issue 记录，再按授权安排其他阶段。不要据本地结果推断真实代理和 SharePoint 已验收。

#### PR 检查改进

- 以 `315dddd` 为对照，使用 Node 和 yaml 验证工作流只新增按工作流名和 PR 编号分组的并发控制。新提交取消同一 PR 的旧运行。未用连续推送模拟远端取消。
- `CI=true npm run test:browser -- --list` 发现 76 项。隔离配置副本加一条 `test.only`，本地列表退出 0，CI 列表因 forbidOnly 退出 1。列表检查不执行浏览器测试。
- `node --test tests/advisories.test.mjs` 两项通过。用隔离的空审计报告和两条过期基线模拟 GitHub Actions，只输出一条含数量的 warning，退出 0。无过期条目或本地环境均无注解。复核脚本中文注释和 AGENTS.md 的 Review guidelines。
- `node scripts/check-advisories.mjs` 本地退出 1，原有 18 条保留，移除 0，生产命中 0。新增 4 条来自 node-forge 1.4.6（High 1、Moderate 1、Low 2）。`npm explain node-forge` 定位到 SPFx 开发工具 @rushstack/debug-certificate-manager 1.7.30 的 ~1.4.0 约束。四条公告的修复版本从 1.5.0 开始。需单独评估上游兼容升级，未扩大豁免或改动锁文件。合并前核对 PR #45 最新 audit、regression 和 Codex 审查提交。

## Family 页头、响应式资源导航与 SharePoint 导航偏好

[Epic #31](https://github.com/VigilanteWang/graphpermlist/issues/31) 从已核实的 `main` `5c1b60ce7574cbddd31499676c1d3b8f2b625b03` 建立 `codex/family-header-navigation`。本阶段开始时 #29、#30 已合入。下方审批阶段记录保留当时的交接状态。

- [F01 #32](https://github.com/VigilanteWang/graphpermlist/issues/32) 用正文宽度决定 family 页头布局。在 1135×900 打开 Graph → Bookings，选 Application，搜索 `on behalf`。仍为 2 permissions、2 definitions，表头距视口顶部从 387px 变为 239px。719px 正文采用纵排，720px 起操作与标题同排。直接打开 SharePoint Online 或 Power BI Service 时没有返回占位。
- [F02 #33](https://github.com/VigilanteWang/graphpermlist/issues/33) 在 915×705 重复上述筛选。收放导航时，侧栏 200 → 64 → 200px，正文 667 → 803 → 667px。页头 A → B → A，筛选、分组、计数与请求清单保持不变。根宽小于 640px 时切到 56px 图标行。图标模式下隐藏刷新入口，已启动的刷新继续执行。
- [F03 #34](https://github.com/VigilanteWang/graphpermlist/issues/34) 在 SPFx 中按用户与实例恢复桌面选择。共享 UI 只接收初值和主动切换回调。独立网站重载后展开。登录名变化可能使原偏好失效。参见[宿主边界和实测步骤](catalog-hosts.md#sharepoint)。

### 本地复验

Node 22.16.0，npm 10.9.2。复用已安装的工作区依赖与 Chromium。修改前 `npm run build` 通过，shell 和 multi-resource 合计 11 项通过，单资源与第四资源用例按清单跳过。以下命令从仓库根目录逐条执行。

```sh
export CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341
export PERMISSIONS_APPROVALS_COLUMN_MAP='{}'
unset CATALOG_TEST_RESOURCE_CONFIG
npm run build:shared
npm run typecheck
PERMISSIONS_CONFIG= PERMISSIONS_APPROVALS_CSV= npm test
npm run build
export PERMISSIONS_APPROVALS_CSV="$PWD/data/commercial/permission-approvals.example.csv"
npm run test:browser -- tests/browser/catalog.spec.ts tests/browser/multi-resource.spec.ts tests/browser/page-layout.spec.ts
npm run test:browser -- tests/browser/shell.spec.ts tests/browser/page-layout.spec.ts
npm run test:browser -- tests/browser/website-config.spec.ts tests/browser/spfx-config.spec.ts
npm run test:browser
git diff --check
```

单测需要默认空审批输入。将浏览器示例 CSV 传给单测会改变审批值及导入复用结果。浏览器测试通过隔离内存 SQLite 和本地生产包执行。修复了手机提示浮层截获卡片点击的问题，并保留 320px 长文本回归。

[功能提交](https://github.com/VigilanteWang/graphpermlist/commit/0a6c6b6e9b03fe127e2376f2dbda91a654617e8c) 的定向测试通过。Family 与多资源组通过 30 项，另外两项需要不同清单。导航与联动通过 16 项。八个相关浏览器文件另经严格 TypeScript 检查，Playwright 减少动画选项置于 `contextOptions`。

单独复验专用清单时，在空的临时目录使用 `node tests/fixtures/add-verification-resource.mjs "$dir"` 生成第四资源。另存一份只包含第一项 Graph 的清单到同目录。分别将 `CATALOG_TEST_RESOURCE_CONFIG` 指向对应文件，运行 `npm run test:browser -- multi-resource.spec.ts -g 'fourth resource|Home and navigation'` 和 `npm run test:browser -- multi-resource.spec.ts -g single-entry`。两组分别通过 2 项和 1 项。测试夹具仅供隔离验证。

**结果**。类型检查、构建和差异空白检查通过。Node 单测 132 项通过，无失败或跳过。审阅前浏览器全量运行 73 项通过、0 失败、2 项按清单跳过，已按上文分别补验。宿主定向复跑 30 项通过，其中生产网站 9 项，生产 AMD 模拟宿主相关 21 项。模拟场景覆盖同一存储区 A/X → 手机重载 → B/X → A/Y → A/X、同页实例重挂、首帧、存储异常、深色焦点和刷新。复核了新增与改动模块的中文注释、领域术语和英文界面。

**独立审阅与复验**。只读审阅发现展开侧栏中的两个长名称可能显示为相同前缀。新增用例复现了无法查看全名的问题。修复后，名称被截断时可通过悬停和键盘聚焦查看全名。另补两处验收缺口，在 320px 放入八个入口，确认 Tab 到末项时只有导航横向滚动，并在正常动效下同时检查 SPFx 首帧的导航宽度和父网格过渡。四项定向用例通过，独立审阅复核三项修复后未发现新问题。

**最终回归**。修复后重新执行类型检查、132 项单测、生产构建和包校验，均通过。浏览器全量运行 76 项，74 项通过，0 失败。按默认清单跳过的单资源和第四资源用例均已用各自清单补跑通过，另在四资源清单下复验首页和导航。

**包检查**。构建末尾的 React 18.3.1、共享依赖边界和 SPFx 产物校验通过。`apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg` 包含原有单个 Web Part 及生产脚本。版本与标识未改。

**实际 SharePoint 待验**。按[宿主验收](catalog-hosts.md#sharepoint-runtime-checks)检查同页多实例、重载后的实例 ID、不同账号、站点主题、窄列及文档库权限。当前交付未上传租户文件、部署或合并。

## Permission approval increment

[父需求 #23](https://github.com/VigilanteWang/graphpermlist/issues/23)由三个阶段交付。远端 `main` 的 `0e821a8` 合入 [PR #28](https://github.com/VigilanteWang/graphpermlist/pull/28)，包含 [#24 首页与导航](https://github.com/VigilanteWang/graphpermlist/issues/24)、[#25 审批数据链路](https://github.com/VigilanteWang/graphpermlist/issues/25)，以及目录模型、JSON client 和发布物读取包拆分。开放的 [PR #29](https://github.com/VigilanteWang/graphpermlist/pull/29) 从该基线继续交付 [#26 Permission 列表与详情](https://github.com/VigilanteWang/graphpermlist/issues/26)，远端分支为 `codex/permission-approval-ui`。

- **数据契约**。SQLite 与 JSON 使用同一批目录模型。API 与 schema 6 快照按 definition 提供三个可空审批字段。重建数据和发布步骤见[目录操作手册](catalog-operations.md)，字段匹配规则见[数据说明](../data/README.md#permission-approvals-csv)。
- **列表与详情**。共享 UI 按可见 definition 展示审批状态，详情保留同名的全部 definitions。筛选、重置、卡片图标、焦点和复制反馈见[共享 UI README](../common/ui/README.md)。
- **交接**。正式审批 CSV 与真实 SharePoint 页面待验。按[本地回归](catalog-operations.md#local-verification)准备构建，并按[宿主检查步骤](catalog-hosts.md#sharepoint-runtime-checks)记录真实页面结果。审批相关浏览器用例需显式提供模拟 CSV。 [定向复验命令](../common/ui/README.md#接入与验证)
- **后续规划**。[Product Icon 接入计划](card-product-icons/README.md)记录待实施的素材映射、构建和人工放图步骤。

## Stages and workflow

- Start each authorized stage from a verified `main` baseline and link the governing issue and pull request. Record the revision, commands, observed results, and next handoff.
- Record isolated data checks, SPFx package inspection, and SharePoint runtime results separately. Use the current operation and host guides for repeatable checks.

文档整理复验通过：`npm run build:shared`、`npm run build:api`、隔离库迁移与两次导入、本地五个目录查询，以及隔离目录的 schema 6 导出和校验。默认清单共 1,917 条 definitions，第二次导入复用三个活动版本。本次检查了文档中的浏览器用例筛选，真实 SharePoint 验收另行记录。

| 历史交付                                | 记录                                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1 工程骨架、SQLite/API、共享 UI 与交付 | [父需求 #2](https://github.com/VigilanteWang/graphpermlist/issues/2) · [阶段记录](https://github.com/VigilanteWang/graphpermlist/blob/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/implementation-plan.md#stages-and-workflow)                                                             |
| 单一 SPFx 包、网站与 SharePoint 选源    | [父需求 #11](https://github.com/VigilanteWang/graphpermlist/issues/11) · [阶段计划](https://github.com/VigilanteWang/graphpermlist/blob/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/sharepoint-json-plan.md) · [验收与读取性能](https://github.com/VigilanteWang/graphpermlist/issues/15) |
| 历次本地验收报告、日志、截图和性能基准  | [固定提交中的证据目录](https://github.com/VigilanteWang/graphpermlist/tree/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/verification)                                                                                                                                                      |
| 审批链路与共用包拆分复验                | [PR #28](https://github.com/VigilanteWang/graphpermlist/pull/28) · [PR #29 分支的阶段记录](https://github.com/VigilanteWang/graphpermlist/blob/458925cc1c9d95cfe8d682f846ee33be92d7a79c/docs/implementation-plan.md#permission-approval-increment)                                          |
