# 依赖公告复核

[#37](https://github.com/VigilanteWang/graphpermlist/issues/37) 对照 `6c27a5f`。Node 22.16.0 和 npm 10.9.2。表中依次为总数 / Critical / High，包含上游受影响包。工作区有重叠。

| 范围 | 原全树 | 新全树 | 原 omit dev | 新 omit dev |
| --- | --- | --- | --- | --- |
| 根 | 127 / 24 / 21 | 46 / 0 / 11 | 28 / 3 / 4 | 0 |
| API | 15 / 3 / 5 | 0 | 14 / 3 / 4 | 0 |
| SPFx | 116 / 24 / 16 | 46 / 0 / 11 | 19 / 3 / 0 | 0 |
| Web | 1 / 0 / 0 | 0 | 0 | 0 |

```sh
npm audit --package-lock-only --ignore-scripts --json
npm audit --package-lock-only --ignore-scripts --json --omit=dev
for host in api spfx web; do
  npm audit --package-lock-only --ignore-scripts --json -w "@graph/$host"
  npm audit --package-lock-only --ignore-scripts --json -w "@graph/$host" --omit=dev
done
npm ls --all
npm ls -w @graph/api --omit=dev typeorm glob cross-spawn multer semver csv-parse qs
npm ls -w @graph/spfx --omit=dev glob cross-spawn semver
npm ls -w @graph/spfx domutils css-what uuid serialize-javascript parse5 websocket-driver glob minimatch
node scripts/check-boundaries.mjs
unzip -l apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg
```

审计命中时 npm 返回 1。相同锁文件另用空 npm 缓存复测原根目录得到 88 / 2 / 16，原 omit dev 为 22 / 1 / 2。两份全树原始报告的 42 个 GHSA 一致。上游传播数受 npm 元数据影响。以直接命中的公告和锁定路径复查。候选版剩 14 条，分布于 7 个工具包。

## 运行边界和选择

- API 采用 Nest 11.2.15 全套核心包与 testing，保持 Express 5。platform-express 固定 multer 2.5.0。现有 GET 路由没有上传拦截器。[@nestjs/typeorm 11.0.3](https://registry.npmjs.org/@nestjs/typeorm/11.0.3) 接受 TypeORM 1.x。[TypeORM 迁移说明](https://typeorm.io/docs/releases/1.0/upgrading-from-0.3/) 对应 0.3.31 → 1.1.4，移除生产路径 glob → foreground-child → cross-spawn。保留 better-sqlite3 12.11.1、显式迁移与事务。测试从 API 工作区解析 Nest 和 TypeORM，以使用相同的注入令牌。
- csv-parse 只用于离线读入。6.x 缺少修复，7.0.3 仍提供 CommonJS sync。示例 1,873 条解析记录与原版相同。3 份 commercial 输入经 `shasum -a 256 data/commercial/commercial-*.json` 与清单逐项匹配。
- SPFx 10 个直接 Microsoft 包统一 1.24.2。[Web Part peer 范围](https://registry.npmjs.org/@microsoft/sp-webpart-base/1.24.2) 接受 React 18.3.1。原 SPFx omit dev 的三个 Critical 在其生产 npm ls 中无对应路径。ESLint/Jest 使用 glob 等工具。生产树中 sp-module-interfaces → RushStack node-core-library 确有 semver。Vite 7.3.8 的 terser 属于开发树。
- 锁文件增 954 行、删 1,060 行，包含工作区嵌套位置变化。保留三项有限范围的 overrides。semver 7 和 qs 6 分别跨越 RushStack 的 ~7.7.4、开发服务器 Express 的 ~6.14.0 限制。SockJS 0.3.24 限定 websocket-driver ^0.7.4，改用 0.8.3 后本机回环 SockJS WebSocket 收发通过。每次上游发布时复核并优先移除可取消的覆盖。完整 SPFx 开发服务器热更新仍待验。
- Web 生产脚本和 SPFx 包脚本抽查未发现 typeorm、better-sqlite3、cross-spawn、csv-parse、semver 等标记。构建边界检查通过，包中唯一生产脚本与 dist 的 SHA-256 一致。manifest 中 React、React DOM 和 client 为外部 18.3.1，三个 Microsoft 外部组件为 1.24.2。文本抽查不能穷尽压缩代码或证明租户运行版本。

## 公告与锁定版本

每行链接到 GitHub Advisory Database。修复列列出与当前 npm 包相关的已修复分支版本。版本列含同名包的其他分支，是否受影响以范围列为准。

| 包 | 原锁 → 新锁 | 公告 | 受影响范围 | 修复版本 | 结果 |
| --- | --- | --- | --- | --- | --- |
| cross-spawn | 7.0.6 → 7.1.2 | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | `>=7.0.0 <7.1.0` | 7.1.0, 6.0.7 | 消除 |
| cross-spawn | 7.0.6 → 7.1.2 | [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) | `>=7.0.4 <7.1.0` | 7.1.0, 6.0.7 | 消除 |
| cross-spawn | 7.0.6 → 7.1.2 | [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) | `>=7.0.0 <7.1.1` | 7.1.1, 6.0.8 | 消除 |
| css-what | 6.2.2 → 6.2.2 | [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) | `>=2.0.0 <8.1.0` | 8.1.0 | 保留 |
| css-what | 6.2.2 → 6.2.2 | [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) | `>=3.0.0 <8.1.0` | 8.1.0 | 保留 |
| css-what | 6.2.2 → 6.2.2 | [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) | `>=3.0.0 <8.1.0` | 8.1.0 | 保留 |
| csv-parse | 6.2.1 → 7.0.3 | [GHSA-8cw4-87c7-c6xx](https://github.com/advisories/GHSA-8cw4-87c7-c6xx) | `<7.0.2` | 7.0.2 | 消除 |
| domutils | 2.8.0 → 2.8.0 | [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) | `>=1.3.0 <=4.0.2` | 4.1.0 | 保留 |
| domutils | 2.8.0 → 2.8.0 | [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj) | `>=1.0.0 <=4.0.2` | 4.1.0 | 保留 |
| domutils | 2.8.0 → 2.8.0 | [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) | `>=2.8.0 <=4.0.2` | 4.1.0 | 保留 |
| domutils | 2.8.0 → 2.8.0 | [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) | `>=1.1.0 <=4.0.2` | 4.1.0 | 保留 |
| domutils | 2.8.0 → 2.8.0 | [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) | `>=1.5.0 <=4.0.2` | 4.1.0 | 保留 |
| fast-xml-parser | 5.12.0 → 5.12.2 | [GHSA-7cfw-w2rf-f3jc](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc) | `<=5.12.0` | 5.12.1 | 消除 |
| glob | 10.5.0, 7.2.3 → 10.5.0, 7.2.3 | [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | `>=9.0.0 <13.0.7` | 14.0.2, 13.0.7 | 保留 |
| http-proxy-middleware | 2.0.11 → 2.0.12 | [GHSA-hvp5-3mrg-q5hg](https://github.com/advisories/GHSA-hvp5-3mrg-q5hg) | `>=0.8.0 <2.0.12` | 2.0.12, 3.0.11, 4.2.2 | 消除 |
| minimatch | 10.2.3, 3.1.5, 9.0.9 → 10.2.3, 3.1.5, 9.0.9 | [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | `>=7.4.0 <=11.0.7` | 11.0.8 | 保留 |
| minimatch | 10.2.3, 3.1.5, 9.0.9 → 10.2.3, 3.1.5, 9.0.9 | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | `>=7.0.0 <11.0.1` | 11.0.1 | 保留 |
| multer | 2.2.0 → 2.5.0 | [GHSA-3pph-fpjx-jg34](https://github.com/advisories/GHSA-3pph-fpjx-jg34) | `>=2.2.0 <2.4.0` | 2.4.0 | 消除 |
| multer | 2.2.0 → 2.5.0 | [GHSA-535w-7cp7-47q4](https://github.com/advisories/GHSA-535w-7cp7-47q4) | `<2.3.0` | 2.3.0 | 消除 |
| multer | 2.2.0 → 2.5.0 | [GHSA-q7qp-rjg7-q26m](https://github.com/advisories/GHSA-q7qp-rjg7-q26m) | `>=2.0.0 <2.5.0` | 2.5.0 | 消除 |
| multer | 2.2.0 → 2.5.0 | [GHSA-qfvm-cv95-jqjf](https://github.com/advisories/GHSA-qfvm-cv95-jqjf) | `=2.2.0` | 2.3.0 | 消除 |
| multer | 2.2.0 → 2.5.0 | [GHSA-qvfw-j98x-7q72](https://github.com/advisories/GHSA-qvfw-j98x-7q72) | `<2.3.0` | 2.3.0 | 消除 |
| multer | 2.2.0 → 2.5.0 | [GHSA-wc9g-mqfw-jrwm](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm) | `<2.3.0` | 2.3.0 | 消除 |
| node-forge | 1.4.3 → 1.4.6 | [GHSA-w73w-hhm4-q25p](https://github.com/advisories/GHSA-w73w-hhm4-q25p) | `<=1.4.3` | 1.4.4 | 消除 |
| parse5 | 7.3.0 → 7.3.0 | [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) | `>=7.0.0 <8.1.1` | 8.1.1 | 保留 |
| qs | 6.14.3, 6.16.2, 6.17.1 → 6.17.2 | [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g) | `>=2.2.5 <6.16.0` | 6.16.0 | 消除 |
| qs | 6.14.3, 6.16.2, 6.17.1 → 6.17.2 | [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) | `>=6.7.0 <=6.16.0` | 6.16.1 | 消除 |
| qs | 6.14.3, 6.16.2, 6.17.1 → 6.17.2 | [GHSA-q8mj-m7cp-5q26](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) | `>=6.11.1 <=6.15.1` | 6.15.2 | 消除 |
| qs | 6.14.3, 6.16.2, 6.17.1 → 6.17.2 | [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx) | `>=6.14.2 <=6.15.3` | 6.16.0 | 消除 |
| semver | 6.3.2, 7.7.4 → 6.3.2, 7.8.6 | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) | `>=7.0.0 <7.8.6` | 5.7.3, 6.3.2, 7.8.6 | 消除 |
| serialize-javascript | 7.0.5 → 7.0.5 | [GHSA-m5mm-p8h7-m29v](https://github.com/advisories/GHSA-m5mm-p8h7-m29v) | `<7.1.3` | 7.1.3 | 保留 |
| terser | 5.51.2 → 5.51.4 | [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) | `>=5.0.0 <5.51.3` | 4.8.2, 5.51.3 | 消除 |
| uuid | 11.1.1, 8.3.2, 9.0.1 → 8.3.2, 9.0.1 | [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | `<11.1.1` | 12.0.1, 13.0.1, 11.1.1 | 保留 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-7487-9gcw-9w8w](https://github.com/advisories/GHSA-7487-9gcw-9w8w) | `<0.8.1` | 0.8.1 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-9g4r-f5gq-qjrr](https://github.com/advisories/GHSA-9g4r-f5gq-qjrr) | `<0.8.0` | 0.8.0 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-c4gv-fww2-jp3r](https://github.com/advisories/GHSA-c4gv-fww2-jp3r) | `<0.8.0` | 0.8.0 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-j7r2-xppq-m353](https://github.com/advisories/GHSA-j7r2-xppq-m353) | `<0.8.2` | 0.8.2 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-mxfr-rg9v-vp3c](https://github.com/advisories/GHSA-mxfr-rg9v-vp3c) | `<0.8.3` | 0.8.3 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-pgmr-8h6h-x8vv](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv) | `<0.8.3` | 0.8.3 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-v36f-rjg3-3v46](https://github.com/advisories/GHSA-v36f-rjg3-3v46) | `<0.8.0` | 0.8.0 | 消除 |
| websocket-driver | 0.7.5 → 0.8.3 | [GHSA-v674-7268-hvqh](https://github.com/advisories/GHSA-v674-7268-hvqh) | `<0.8.1` | 0.8.1 | 消除 |
| ws | 8.22.2 → 8.23.4 | [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | `>=8.0.0 <8.23.0` | 5.2.8, 6.2.7, 7.5.14, 8.23.0 | 消除 |

## 存量处置

以下均由 SPFx 构建维护者复查。只处理可信项目输入，开发服务器限本机。PR 自动对比审计基线。若 GitHub Actions 提示基线条目过期，核对日志中的 `removed` 列表，确认后从 [审计基线](../.github/audit-baseline.json) 删除对应条目。该提醒不阻断 CI。上游发布或输入边界变化时可手动重跑上方命令。出现生产路径或新增公告需重新分级。

| 包 | 留存原因与复查条件 |
| --- | --- |
| css-what | sp-css-loader → cssnano → SVGO → css-select 4 依赖 6.x。等待上游支持 8.1，再复查选择器解析和序列化。 |
| domutils | 同一 CSS 压缩链依赖 2.x。待支持 4.1 后验证 SVG 优化，避免引入未经审查的深层文档。 |
| glob | Jest 30 报告与运行器依赖 10.x。等待支持 13.0.7 以上的修复分支，复验文件匹配和取消。 |
| minimatch | API Extractor、TypeScript ESLint 和 glob 使用 9/10 系。待支持 11.0.8 后复验匹配规则。 |
| parse5 | html-loader 与 jsdom 依赖 7.x。待支持 8.1.1 后复验 HTML 构建和测试。 |
| serialize-javascript | RushStack module-minifier 精确指定 7.0.5。未发现不可信函数内联场景。待上游采用 7.1.3 后复查压缩脚本。 |
| uuid | Heft 插件、SockJS 和 jest-junit 使用 8/9 系。待支持 11.1.1 等修复版本后复验打包与开发服务。 |
