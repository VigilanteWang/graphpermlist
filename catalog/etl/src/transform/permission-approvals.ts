/** 在整批普通 definitions 中匹配本地审批 CSV，保留源目录的条目和启用状态。 */
import type {
  CatalogApprovalCsvRow,
  CatalogModel,
  PermissionApprovals,
  PermissionDefinition,
} from "@graph/contracts";

/** 审批值的默认状态，供缺少可信匹配的 definitions 使用。 */
export const UNKNOWN_APPROVALS: Readonly<PermissionApprovals> = {
  dpApprovalRequired: null,
  securityApprovalRequired: null,
  ownerApprovalRequired: null,
};

/** 一条可纳入匹配的 definition 及其公开 resource App ID。 */
interface DefinitionMatch {
  resourceId: string;
  definition: PermissionDefinition;
}

/** CLI 的英文 warning 输出函数。 */
type Warn = (message: string) => void;

/** 按 permission 名称和类型对 CSV 记录分组，供后续匹配和检查重复。 */
function indexRows(
  records: readonly CatalogApprovalCsvRow[],
  warn: Warn,
): Map<string, Readonly<PermissionApprovals>[]> {
  const rows = new Map<string, Readonly<PermissionApprovals>[]>();
  for (const { fields } of records) {
    // Extract 已按标准表头排好六列，这里去掉字段首尾的空白。
    const [permValue, permLevel, dp, security, owner, deprecated] = fields.map(
      (field) => field.trim(),
    );
    // 匹配时保留大小写，用 JSON 编码转义 warning 中的控制字符。
    const key = JSON.stringify([permValue, permLevel]);
    if (
      !permValue ||
      (permLevel !== "Application" && permLevel !== "Delegated")
    ) {
      warn(
        `Warning: Invalid approval key ${key}. Expected a non-blank permValue and permLevel of Application or Delegated.`,
      );
      continue;
    }
    // 审批值无效或 deprecated 为 TRUE 时，三项审批都保留为 null。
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
      // Owner 的 DEPRECATED 只让 Owner 审批为 null。
      approvals = {
        dpApprovalRequired: dp === "YES",
        securityApprovalRequired: security === "YES",
        ownerApprovalRequired: owner === "DEPRECATED" ? null : owner === "YES",
      };
    }
    // 组合键有效的记录都保留，后续按数组长度判断是否重复。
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
  for (const [key, csvApprovals] of rows) {
    if (csvApprovals.length > 1) {
      warn(
        `Warning: Duplicate approval CSV key ${key} (${csvApprovals.length} records).`,
      );
    }
  }

  const updatedDefinitions = new Map<string, DefinitionMatch[]>();
  for (const {
    resource: { resourceId, definitions },
  } of models) {
    // 使用与目录相同的定义集合，包含未启用项及所有选中的 resource。
    for (const { value, definition } of definitions) {
      const key = JSON.stringify([value, definition.permissionType]);
      // 保留 resourceId 供 warning 显示来源，definition 引用供写回审批。
      const newMatchEntry = { resourceId, definition };

      // 如果一个permValue+level组合，在不同resource里，就会有多个Entry
      // 如果已经存了一个key，又找到同名的，push 把当前条目加进去，若该键对应多条 definition，后续就跳过审批写入。
      const existingEntries = updatedDefinitions.get(key);
      if (existingEntries) existingEntries.push(newMatchEntry);
      else updatedDefinitions.set(key, [newMatchEntry]);
    }
  }

  for (const [key, newMatchEntries] of updatedDefinitions) {
    if (newMatchEntries.length > 1) {
      // Set 只给 warning 中的 resourceId 去重，definition 数量仍按原数组计算。
      const resources = [
        ...new Set(newMatchEntries.map(({ resourceId }) => resourceId)),
      ];
      warn(
        `Warning: Ambiguous permission definition key ${key} (${newMatchEntries.length} definitions in resources ${resources.join(", ")}).`,
      );
      continue;
    }
    const candidates = rows.get(key);
    if (candidates?.length === 1) {
      // 同一个键在目录和 CSV 中各有一条记录时，通过引用更新原模型中 definition 的三项审批值。
      Object.assign(newMatchEntries[0].definition, candidates[0]);
    }
  }
}
