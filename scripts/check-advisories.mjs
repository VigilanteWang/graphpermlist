/** 对照已审阅的 npm 公告，分别报告开发工具存量和生产依赖风险。 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** npm 报告的直接公告集合。忽略仅通过其他包传播的计数，保留严重度和安装位置。 */
export function findings(report, packages) {
  const entries = new Set();
  const vulnerabilities = report?.vulnerabilities;
  if (
    report?.auditReportVersion !== 2 ||
    !vulnerabilities ||
    typeof vulnerabilities !== "object" ||
    Array.isArray(vulnerabilities) ||
    report.metadata?.vulnerabilities?.total !==
      Object.keys(vulnerabilities).length
  )
    throw new Error("Incomplete npm audit report.");
  for (const [name, item] of Object.entries(vulnerabilities)) {
    if (
      !Array.isArray(item?.via) ||
      !Array.isArray(item.nodes) ||
      !item.nodes.length
    )
      throw new Error("Invalid npm audit dependency.");
    for (const advisory of item.via) {
      if (typeof advisory === "string") continue;
      const id = advisory?.url?.match(
        /^https:\/\/github\.com\/advisories\/(GHSA-[a-z0-9-]+)$/,
      )?.[1];
      if (
        !id ||
        !["info", "low", "moderate", "high", "critical"].includes(
          advisory.severity,
        )
      )
        throw new Error("Unrecognized npm advisory.");
      for (const path of item.nodes) {
        const version = packages[path]?.version;
        if (
          typeof version !== "string" ||
          !path.endsWith("node_modules/" + name)
        )
          throw new Error("Audit dependency missing from lockfile.");
        entries.add([id, advisory.severity, path + "@" + version].join(" "));
      }
    }
  }
  if (Object.keys(vulnerabilities).length && !entries.size)
    throw new Error("No direct advisory found in a nonempty audit.");
  return entries;
}

/** 运行锁文件审计。npm 用退出码 1 同时表示命中公告和请求失败，因此还要检查报告结构。 */
function audit(options, packages) {
  const args = [
    "audit",
    "--package-lock-only",
    "--ignore-scripts",
    "--json",
    ...options,
  ];
  let output;
  try {
    output = execFileSync("npm", args, {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
  } catch (error) {
    if (error?.status !== 1 || typeof error.stdout !== "string")
      throw new Error("Could not run npm audit.");
    output = error.stdout;
  }
  return findings(JSON.parse(output), packages);
}

/** 列出已知、新增和消失的命中。生产依赖单独比较，避免开发工具进入生产树时被豁免。 */
export function compare(current, baseline) {
  return {
    known: [...current].filter((entry) => baseline.has(entry)),
    added: [...current].filter((entry) => !baseline.has(entry)),
    removed: [...baseline].filter((entry) => !current.has(entry)),
  };
}

/** CI 入口。只打印公告标识与依赖信息，两个范围都报告后再决定是否失败。 */
function main() {
  const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const baseline = new Set(
    JSON.parse(readFileSync(".github/audit-baseline.json", "utf8")),
  );
  for (const [scope, options, accepted] of [
    ["all", [], baseline],
    ["production", ["--omit=dev"], new Set()],
  ]) {
    const result = compare(audit(options, packages), accepted);
    console.log(scope, JSON.stringify(result, null, 2));
    // 已消失的公告只提醒人工清理。注解只写数量，具体条目见上面的 removed 列表。
    if (result.removed.length && process.env.GITHUB_ACTIONS === "true") {
      console.warn(
        `::warning file=.github/audit-baseline.json::${result.removed.length} baseline entries no longer match. Review the removed list and delete obsolete entries.`,
      );
    }
    if (result.added.length) process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    main();
  } catch {
    console.error(
      "Dependency audit failed. Check registry access, npm report and lockfile.",
    );
    process.exitCode = 1;
  }
}
