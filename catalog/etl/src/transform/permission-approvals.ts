/** 在整批普通 definitions 中匹配本地审批 CSV，保留源目录的条目和启用状态。 */
import type {
  CatalogApprovalCsvRow,
  CatalogModel,
  PermissionApprovals,
  PermissionDefinition,
} from "@graph/contracts";

/** 审批值的默认状态，供缺少可信匹配的 definitions 使用。 */
export const UNKNOWN_APPROVALS: Readonly<PermissionApprovals> = {
  DPApprovalRequired: null,
  securityApprovalRequired: null,
  OwnerApprovalRequired: null,
};

/** 审批输入按组合键分组。一行即使含无效审批值也参与重复检查。 */
interface ApprovalRow {
  line: number;
  approvals: Readonly<PermissionApprovals>;
}

/** 一条可纳入匹配的 definition 及其公开 resource App ID。 */
interface DefinitionMatch {
  resourceId: string;
  definition: PermissionDefinition;
}

/** CLI 的英文 warning 输出函数。 */
type Warn = (message: string) => void;

/** 组合键的编码，保留大小写和类型，并转义 warning 中的控制字符。 */
function approvalKey(value: string, type: string): string {
  return JSON.stringify([value, type]);
}

/** 归整 CSV 的各行。depreciated 控制整行审批是否可用，Owner 的 DEPRECATED 只影响 Owner 审批。 */
function indexRows(
  records: readonly CatalogApprovalCsvRow[],
  warn: Warn,
): Map<string, ApprovalRow[]> {
  const rows = new Map<string, ApprovalRow[]>();
  for (const { fields, line } of records) {
    const [value, type, dp, security, owner, depreciated] = fields.map(
      (field) => field.trim(),
    );
    const key = approvalKey(value, type);
    if (!value || (type !== "Application" && type !== "Delegated")) {
      warn(`Warning: Invalid approval key ${key} at CSV line ${line}.`);
      continue;
    }
    let approvals = UNKNOWN_APPROVALS;
    const valid =
      (dp === "YES" || dp === "") &&
      (security === "YES" || security === "") &&
      (owner === "YES" || owner === "PRE-APPROVED" || owner === "DEPRECATED");
    if (!valid) {
      warn(`Warning: Invalid approval values for ${key} at CSV line ${line}.`);
    } else if (depreciated !== "TRUE") {
      approvals = {
        DPApprovalRequired: dp === "YES",
        securityApprovalRequired: security === "YES",
        OwnerApprovalRequired: owner === "DEPRECATED" ? null : owner === "YES",
      };
    }
    const match = { line, approvals };
    const group = rows.get(key);
    if (group) group.push(match);
    else rows.set(key, [match]);
  }
  return rows;
}

/** 用清单内全部普通 definitions 匹配审批，将可用结果写入刚生成的模型。 */
export function applyPermissionApprovals(
  models: readonly CatalogModel[],
  csvRows: readonly CatalogApprovalCsvRow[],
  warn: Warn,
): void {
  const rows = indexRows(csvRows, warn);
  for (const [key, matches] of rows) {
    if (matches.length > 1) {
      warn(
        `Warning: Duplicate approval CSV key ${key} at CSV lines ${matches.map(({ line }) => line).join(", ")}.`,
      );
    }
  }

  const definitions = new Map<string, DefinitionMatch[]>();
  for (const {
    resource: { resourceId, definitions: entries },
  } of models) {
    // 使用与目录相同的定义集合，包含未启用项及所有选中的 resource。
    for (const { value, definition } of entries) {
      const key = approvalKey(value, definition.permissionType);
      const match = { resourceId, definition };
      const group = definitions.get(key);
      if (group) group.push(match);
      else definitions.set(key, [match]);
    }
  }

  for (const [key, matches] of definitions) {
    if (matches.length > 1) {
      const resources = [
        ...new Set(matches.map(({ resourceId }) => resourceId)),
      ];
      warn(
        `Warning: Ambiguous permission definition key ${key} (${matches.length} definitions in resources ${resources.join(", ")}).`,
      );
      continue;
    }
    const candidates = rows.get(key);
    if (candidates?.length === 1) {
      Object.assign(matches[0].definition, candidates[0].approvals);
    }
  }
}
