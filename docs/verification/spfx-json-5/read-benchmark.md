## PR #19 读取性能复核

macOS arm64、Apple M1、Node 22.16.0、npm 10.9.2。分别构建 `29f9b5a` 和 `fa28e28`，通过 Nest 在 loopback 启动并读取同一份从默认资源清单导入的隔离 SQLite。预热后客户端计时到接收完整响应体。默认每路由每并发档 120 次，放大样本每档 48 次。SQL 条数与实际驱动输出行数来自每路由的单请求追踪。CPU、堆和 GC 仅采服务端进程。GC 窗口可能包含进入测量前的强制 GC 事件，堆是窗口起止值。并行本地验收及短采样会影响绝对延迟。

| 默认查询                                                          | SQL / 驱动行数，两版一致 | 原始响应字节，两版一致 | PR #19 p95 毫秒，1/8/32 | main p95 毫秒，1/8/32 |
| ----------------------------------------------------------------- | ------------------------ | ---------------------- | ----------------------- | --------------------- |
| Home                                                              | 2 / 6                    | 1289                   | 3.99 / 44.15 / 86.43    | 4.59 / 39.66 / 120.98 |
| Graph categories                                                  | 3 / 35                   | 3383                   | 6.59 / 60.82 / 125.16   | 4.73 / 66.20 / 154.19 |
| Graph categories `q=read`                                         | 3 / 1678                 | 3381                   | 7.63 / 78.11 / 225.89   | 8.77 / 83.49 / 172.96 |
| Graph categories `q=read` + Exchange/Mail/Delegated/false consent | 3 / 26                   | 478                    | 3.55 / 17.79 / 49.49    | 1.93 / 26.40 / 37.07  |
| Graph families                                                    | 2 / 407                  | 22756                  | 1.89 / 17.88 / 31.33    | 2.46 / 13.39 / 17.87  |
| Graph permissions Exchange                                        | 2 / 74                   | 41393                  | 3.16 / 27.12 / 52.71    | 3.12 / 15.01 / 60.69  |
| Graph permissions Exchange/Mail/Delegated/false consent           | 2 / 14                   | 5458                   | 2.90 / 10.68 / 34.96    | 3.09 / 15.03 / 51.99  |
| Graph permissions Mail family                                     | 2 / 14                   | 7211                   | 3.19 / 15.75 / 42.32    | 1.68 / 16.26 / 24.60  |
| Graph detail User.Read / Delegated                                | 2 / 2                    | 1655                   | 1.81 / 5.80 / 13.59     | 1.39 / 11.24 / 11.65  |

各数据维度独立变化。Graph definitions ×10 保留 family 和 category 分布，同类查询沿用相同参数。增加 resource 时复制三种资源各 9 份。增加 family 时为每条非 Mail definition 给出独立 family，保留 Mail 供 family-only 对照。历史样本为 Graph 添加 9 个完整非活动版本。索引只在隔离副本创建。

| 样本                       | resource | 活动 definitions 总数 | Graph definitions | Graph family 配对 | 历史版本数 | SQLite 字节 |
| -------------------------- | -------- | --------------------- | ----------------- | ----------------- | ---------- | ----------- |
| PR #19 `29f9b5a`           | 3        | 1917                  | 1664              | 406               | 0          | 2871296     |
| main `fa28e28`             | 3        | 1917                  | 1664              | 406               | 0          | 2871296     |
| Graph definitions ×10      | 3        | 16893                 | 16640             | 406               | 0          | 25251840    |
| resource ×10               | 30       | 19170                 | 1664              | 406               | 0          | 28258304    |
| Graph family 扩大          | 3        | 1917                  | 1664              | 1652              | 0          | 3280896     |
| Graph 历史版本增加         | 3        | 1917                  | 1664              | 406               | 9          | 25186304    |
| 放大库加 category 联合索引 | 3        | 16893                 | 16640             | 406               | 0          | 26484736    |
| 放大库加 family 联合索引   | 3        | 16893                 | 16640             | 406               | 0          | 26320896    |

| 样本 / 查询                                                                                    | SQL / 驱动行数 | p50 毫秒，1/8/32         | p95 毫秒，1/8/32         | req/s，1/8/32               |
| ---------------------------------------------------------------------------------------------- | -------------- | ------------------------ | ------------------------ | --------------------------- |
| Graph definitions ×10 / Graph categories `q=read`                                              | 3 / 16618      | 62.53 / 372.55 / 1657.34 | 97.60 / 896.05 / 2623.85 | 14.86 / 15.89 / 14.38       |
| 放大库加 category 联合索引 / Graph categories `q=read`                                         | 3 / 16618      | 55.80 / 389.62 / 1339.12 | 67.07 / 836.21 / 1787.88 | 17.41 / 17.84 / 17.85       |
| Graph definitions ×10 / Graph categories `q=read` + Exchange/Mail/Delegated/false consent      | 3 / 98         | 8.97 / 48.42 / 195.36    | 13.59 / 105.05 / 256.22  | 105.48 / 125.97 / 124.67    |
| 放大库加 category 联合索引 / Graph categories `q=read` + Exchange/Mail/Delegated/false consent | 3 / 98         | 0.85 / 3.96 / 15.44      | 1.13 / 8.44 / 19.66      | 1119.23 / 1489.09 / 1565.76 |
| Graph definitions ×10 / Graph permissions Exchange                                             | 2 / 731        | 19.04 / 101.45 / 380.02  | 24.34 / 224.49 / 500.48  | 50.69 / 60.45 / 64.36       |
| 放大库加 category 联合索引 / Graph permissions Exchange                                        | 2 / 731        | 4.17 / 22.79 / 93.18     | 4.97 / 49.31 / 165.01    | 235.87 / 261.98 / 263.04    |
| Graph definitions ×10 / Graph permissions Mail family                                          | 2 / 131        | 13.90 / 83.70 / 333.17   | 16.01 / 185.43 / 501.54  | 70.90 / 72.08 / 74.87       |
| 放大库加 category 联合索引 / Graph permissions Mail family                                     | 2 / 131        | 11.24 / 66.01 / 267.20   | 12.14 / 143.18 / 356.50  | 87.85 / 90.65 / 89.84       |
| 放大库加 family 联合索引 / Graph permissions Mail family                                       | 2 / 131        | 1.08 / 5.27 / 21.64      | 2.20 / 11.67 / 30.55     | 873.15 / 1161.34 / 1079.39  |
| Graph family 扩大 / Graph families                                                             | 2 / 1653       | 1.27 / 7.32 / 24.59      | 2.48 / 15.08 / 33.72     | 699.44 / 865.75 / 945.41    |
| resource ×10 / Home                                                                            | 2 / 60         | 25.03 / 150.67 / 570.66  | 30.40 / 335.79 / 1051.14 | 38.54 / 38.80 / 41.85       |
| Graph 历史版本增加 / Graph detail User.Read / Delegated                                        | 2 / 2          | 0.57 / 2.35 / 8.02       | 1.01 / 4.97 / 11.48      | 1597.75 / 2690.65 / 2832.15 |

SQLite 对详情使用 `catalog_definition_value(versionId,value)`，对 family 元数据使用 `catalog_family(versionId,category,family)` 覆盖索引。列表在当前版本筛选并按 rowid 保序。放大库的 `(versionId,category,family)` 支持 Exchange 和 category+family 范围，`(versionId,family)` 支持 family-only 范围。宽关键词仍按版本读取候选并在 Node 匹配。

导入复测用 Graph 默认源生成 10 倍的独立合成清单，重新计算源文件摘要。每种索引场景在三个新迁移的空库中调用实际导入 CLI。墙钟时间含 CLI 启动与退出，SQLite 大小记录导入后状态。

| 导入场景      | 定义数 | 导入毫秒，3 次           | SQLite 字节，3 次              |
| ------------- | ------ | ------------------------ | ------------------------------ |
| unchanged     | 16640  | 747.40 / 726.81 / 726.32 | 24961024 / 24961024 / 24961024 |
| categoryIndex | 16640  | 760.95 / 773.08 / 773.01 | 26308608 / 26308608 / 26308608 |
| familyIndex   | 16640  | 747.05 / 752.37 / 766.11 | 26132480 / 26132480 / 26132480 |

同机离线 gzip 默认级别测得 Graph families 从 22756 B 到 3524 B，Exchange permission 列表从 41393 B 到 5248 B。schema 3 快照从 2003358 B 到 181600 B，单次耗时 13.00 ms。HTTP 测量使用未压缩响应，实际代理和 SharePoint 的压缩、网络、首屏、校验及页面内存待指定环境实测。

并发 32 的示例进程数据。完整 JSON 包含每路由并发 1、8、32 的 SQL、query plan、驱动行数、CPU、堆、RSS、GC 和压缩字节。

| 样本 / 查询                                                                               | CPU ms  | 起止堆 MiB   | 起止 RSS MiB  | GC 次数 / ms |
| ----------------------------------------------------------------------------------------- | ------- | ------------ | ------------- | ------------ |
| main `fa28e28` / Graph categories `q=read`                                                | 717.61  | 26.3 → 36.3  | 129.9 → 130.0 | 35 / 16.80   |
| Graph definitions ×10 / Graph categories `q=read`                                         | 4665.35 | 23.0 → 122.3 | 333.3 → 383.5 | 201 / 542.23 |
| Graph definitions ×10 / Graph categories `q=read` + Exchange/Mail/Delegated/false consent | 403.40  | 23.1 → 27.0  | 382.7 → 382.7 | 1 / 1.06     |
| main `fa28e28` / Graph families                                                           | 101.47  | 26.5 → 31.1  | 133.6 → 133.8 | 2 / 1.03     |

目标部署的规模、机器配置、真实流量与可接受延迟待提供，以上负载用于复核读侧形状与观察增长趋势。

### 复跑

在两个独立目录检出当前和 `29f9b5a`，分别执行 `npm ci`、`npm run build:shared` 和 `npm run build:api`。用当前检出从默认清单生成独立 SQLite，停止使用该文件的进程后运行：

```sh
node docs/verification/spfx-json-5/read-benchmark.mjs \
  "$current_checkout" "$pr19_checkout" "$isolated_sqlite" "$report_json"
```

脚本使用临时数据库副本。索引、合成资源和历史版本仅存在于副本。计时结果可能随进程竞争和运行顺序波动。对照 [逐查询原始指标](read-benchmark-results.json) 与 [复跑脚本](read-benchmark.mjs)。
