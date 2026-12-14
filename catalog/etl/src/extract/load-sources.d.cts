/** 本地 permission 源的类型声明，供 TypeScript 调用加载、校验和脱敏函数。 */

import type {
  CatalogApprovalCsvRow,
  CatalogResourceSource,
  PermissionsSource,
} from "@graph/contracts";

/** 可显示给 CLI 操作者的审批 CSV 读取或格式错误。 */
export class ApprovalCsvError extends Error {}

/** 审批 CSV 的可选输入。未提供路径时读取环境变量，未配置则返回 undefined。 */
export function loadApprovalCsv(
  path?: string,
  rawMap?: string,
): Promise<CatalogApprovalCsvRow[] | undefined>;

/**
 * 异步批次加载函数，返回清单中全部已校验的源。
 * @param options 可选的清单路径设置。省略路径时先读 PERMISSIONS_CONFIG，再回退到默认清单。
 */
export function loadPermissionsSources(options?: {
  configPath?: string;
}): Promise<CatalogResourceSource[]>;

/** permission 源的脱敏函数，保留公开字段并按预期 Resource App ID 校验结果。 */
export function sanitizePermissionsData(
  data: unknown,
  appId: string,
): PermissionsSource;
