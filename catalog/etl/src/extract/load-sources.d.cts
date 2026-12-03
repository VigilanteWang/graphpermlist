/** 本地 permission 源的类型声明，供 TypeScript 调用加载、校验和脱敏函数。 */

import type {
  CatalogClassification,
  SourceAppRoleFields,
  SourceScopeFields,
} from "@graph/contracts";

/** 输入文件中一条 RSC definition 的字段。目录模型会单独统计这组 definition。 */
interface RawRscPermission {
  id: string;
  value: string;
  isEnabled: boolean;
  displayName: string;
  description: string;
}
/** 输入 JSON 的顶层结构，包含一个 resource 的名称、App ID 和三组 permission definition。 */
export interface PermissionsSource {
  appId: string;
  displayName: string;
  appDisplayName: string;
  appRoles: SourceAppRoleFields[];
  oauth2PermissionScopes: SourceScopeFields[];
  resourceSpecificApplicationPermissions: RawRscPermission[];
}
/** 单个 permission 集合的总数与禁用条目数。 */
interface CollectionCounts {
  total: number;
  disabled: number;
}

/** 源文件的三个集合统计及其中可分配给 Application 的 appRole 数量。 */
export interface PermissionsSourceCounts {
  appRoles: CollectionCounts;
  oauth2PermissionScopes: CollectionCounts;
  resourceSpecificApplicationPermissions: CollectionCounts;
  applicationPermissions: number;
}
/** 一个已校验的输入及其来源。sourcePath 仅供本地调用方使用，公开结果使用 fileName。 */
export interface LoadedPermissionsSource {
  data: PermissionsSource;
  sourcePath: string;
  fileName: string;
  sha256: string;
  counts: PermissionsSourceCounts;
}

/** resource 清单的路径配置，未指定路径时使用默认清单。 */
interface SourceOptions {
  configPath?: string;
}

/** 清单中的单个 resource，提供可选显示名称与分类配置。 */
export interface ConfiguredPermissionsSource extends LoadedPermissionsSource {
  displayName?: string;
  classification?: CatalogClassification;
}

/** 异步批次加载函数，返回清单中全部已校验的源。 */
export function loadPermissionsSources(
  options?: SourceOptions,
): Promise<ConfiguredPermissionsSource[]>;

/** permission 源的脱敏函数，保留公开字段并按预期 Resource App ID 校验结果。 */
export function sanitizePermissionsData(
  data: unknown,
  appId: string,
): PermissionsSource;
