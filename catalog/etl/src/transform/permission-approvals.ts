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

/** 归整 CSV 的各行。deprecated 控制整行审批是否可用，Owner 的 DEPRECATED 只影响 Owner 审批。 */
function indexRows(
  records: readonly CatalogApprovalCsvRow[],
  warn: Warn,
): Map<string, Readonly<PermissionApprovals>[]> {
  const rows = new Map<string, Readonly<PermissionApprovals>[]>();
  for (const { fields } of records) {
    const [value, type, dp, security, owner, deprecated] = fields.map((field) =>
      field.trim(),
    );
    const key = approvalKey(value, type);
    if (!value || (type !== "Application" && type !== "Delegated")) {
      warn(
        `Warning: Invalid approval key ${key}. Expected a non-blank permValue and permLevel of Application or Delegated.`,
      );
      continue;
    }
    let approvals = UNKNOWN_APPROVALS;
    const invalidFields: string[] = [];
    if (dp !== "YES" && dp !== "") invalidFields.push("dpApproval");
    if (security !== "YES" && security !== "") {
      invalidFields.push("securityApproval");
    }
    if (owner !== "YES" && owner !== "PRE-APPROVED" && owner !== "DEPRECATED") {
      invalidFields.push("ownerApproval");
    }
    if (invalidFields.length > 0) {
      warn(
        `Warning: Invalid approval values for ${key}: ${invalidFields.join(", ")}.`,
      );
    } else if (deprecated !== "TRUE") {
      approvals = {
        DPApprovalRequired: dp === "YES",
        securityApprovalRequired: security === "YES",
        OwnerApprovalRequired: owner === "DEPRECATED" ? null : owner === "YES",
      };
    }
    // 组合键有效时，即使审批值无效，这条记录也计入重复次数。
    const group = rows.get(key);
    if (group) group.push(approvals);
    else rows.set(key, [approvals]);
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
        `Warning: Duplicate approval CSV key ${key} (${matches.length} records).`,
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
      Object.assign(matches[0].definition, candidates[0]);
    }
  }
}
