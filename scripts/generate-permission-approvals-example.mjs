/** 根据商业云目录生成可重复的模拟审批 CSV，供本地验证审批输入。 */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildCatalogModel } from "@graph/catalog-ingest";
import { loadPermissionsSources } from "@graph/catalog-source";

const manifestUrl = new URL(
  "../data/commercial/catalog-resources.json",
  import.meta.url,
);
const outputUrl = new URL(
  "../data/commercial/permission-approvals.example.csv",
  import.meta.url,
);
const headers = [
  "permValue",
  "permLevel",
  "dpApproval",
  "securityApproval",
  "ownerApproval",
  "deprecated",
];

/** 字符串比较函数。按字符编码排序，保证不同地区设置下输出一致。 */
function compare(first, second) {
  if (first === second) return 0;
  return first < second ? -1 : 1;
}

/** 示例行的抽样顺序。用固定种子和组合键生成稳定的伪随机排序值。 */
function sampleOrder(key) {
  return createHash("sha256")
    .update("commercial-approval-example-v1\n")
    .update(key)
    .digest("hex");
}

/**
 * 模拟审批推导函数。用官方文案中的数据及操作关键词和 permission 的访问范围生成示例值。
 * @param {string} value permission value。
 * @param {import("@graph/contracts").PermissionDefinition} definition 普通 Application 或 Delegated definition。
 */
function simulateApprovals(value, definition) {
  const consentText = [definition.title, definition.description].join(" ");
  const directoryWide =
    /\.all(?:\.|$)/i.test(value) ||
    /\b(?:all users|all groups|all sites|across the organization|without a signed-in user)\b/i.test(
      consentText,
    );
  const accessesSensitiveData =
    /\b(?:calendar|contacts?|content|files?|mail|messages?|personal|profiles?|records?|reports?)\b/i.test(
      consentText,
    );
  const controlsSensitiveOperations =
    /\b(?:audit|credentials?|permissions?|polic(?:y|ies)|roles?|security|settings)\b/i.test(
      consentText,
    );
  const changesData =
    /readwrite/i.test(value) ||
    /\b(?:create|delete|grant|manage|modify|read and write|send|update|write)\b/i.test(
      consentText,
    );

  const dpApproval = accessesSensitiveData && (directoryWide || changesData);
  const securityApproval =
    controlsSensitiveOperations ||
    (definition.adminConsentRequired &&
      (definition.permissionType === "Application" || changesData));
  const ownerApproval = directoryWide || changesData || securityApproval;
  return [
    dpApproval ? "YES" : "",
    securityApproval ? "YES" : "",
    ownerApproval ? "YES" : "PRE-APPROVED",
  ];
}

/** 将单元格转为 CSV 文本，有分隔符、换行或双引号时按 CSV 规则转义。 */
function csvCell(cell) {
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

const sources = await loadPermissionsSources({
  configPath: fileURLToPath(manifestUrl),
});
const entries = new Map();
for (const { data, classification, displayName } of sources) {
  const { resource } = buildCatalogModel(data, { classification, displayName });
  for (const { value, definition } of resource.definitions) {
    const key = JSON.stringify([value, definition.permissionType]);
    // 同一个 CSV 键可能出现在多个 resource。保留冲突标记，避免添加无法唯一匹配的行。
    entries.set(key, entries.has(key) ? null : { value, definition });
  }
}

const unique = [...entries].filter(([, entry]) => entry !== null);
const sampleKeys = unique
  .filter(([, { definition }]) => definition.isEnabled)
  .map(([key]) => ({ key, order: sampleOrder(key) }))
  .sort(
    (first, second) =>
      compare(first.order, second.order) || compare(first.key, second.key),
  )
  .slice(0, 9)
  .map(({ key }) => key);
if (sampleKeys.length !== 9) {
  throw new Error(
    "Expected at least nine unique enabled commercial permissions.",
  );
}
// 前八条仅将 Owner 审批标为不可用。第九条保留正常 Owner 值，用 deprecated 停用整行审批。
const deprecatedKey = sampleKeys.pop();
const ownerDeprecatedKeys = new Set(sampleKeys);
const rows = unique
  .sort(
    ([, first], [, second]) =>
      compare(first.value, second.value) ||
      compare(
        first.definition.permissionType,
        second.definition.permissionType,
      ),
  )
  .map(([key, { value, definition }]) => {
    const [dp, security, owner] = simulateApprovals(value, definition);
    return [
      value,
      definition.permissionType,
      dp,
      security,
      ownerDeprecatedKeys.has(key) ? "DEPRECATED" : owner,
      deprecatedKey === key ? "TRUE" : "",
    ];
  });
const csv = [headers, ...rows]
  .map((row) => row.map(csvCell).join(","))
  .join("\n");
await writeFile(outputUrl, `${csv}\n`, "utf8");
