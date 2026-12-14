/**
 * 目录读写共用的领域类型，以及 ETL 的输入与建模结果。
 * 查询结果、HTTP API 响应和 JSON 发布结构分别定义在 catalog-query-model.ts、
 * catalog-api-model.ts 和 catalog-json-model.ts。
 */

// -----------------------------------------------------------------------------
// ETL、查询、API 与 JSON 共用的目录基础
// -----------------------------------------------------------------------------

/** 普通 permission 的类型，取值为 Delegated 或 Application；不包含 RSC。 */
export type PermissionType = "Delegated" | "Application";

/** resource 的浏览方式。category 先选分类，family 直接展示按 family 分组的 permission。 */
export type CatalogBrowseMode = "category" | "family";

/** 源 permission JSON 的文件名和原始文件字节的 SHA-256。 */
export interface CatalogSourceFileReference {
  fileName: string;
  sha256: string;
}

/** category 的固定标识、名称和简介，供快照及查询核心使用。 */
export interface CatalogCategoryMetadata {
  category: string; // 稳定的 category 标识，包含 uncategorized
  displayName: string;
  description: string;
}

/** family 的分类归属；同一 family 名称可以出现在不同 category。 */
export interface CatalogFamily {
  category: string;
  family: string;
}

/** 公司的三类审批要求。true 需要审批、false 无需审批、null 表示信息不可用。 */
export interface PermissionApprovals {
  dpApprovalRequired: boolean | null;
  securityApprovalRequired: boolean | null;
  ownerApprovalRequired: boolean | null;
}

/** 单条 permission 定义的公共字段结构，供 Application 和 Delegated 定义继承。 */
export interface PermissionDefinitionBase extends PermissionApprovals {
  id: string;
  isEnabled: boolean;
  title: string; // 官方显示标题，不生成额外摘要
  description: string; // 官方 admin consent 文案
  adminConsentRequired: boolean;
}

/** 一条 Application 定义。目录把这类定义的 admin consent 标为必需。 */
export interface ApplicationPermissionDefinition extends PermissionDefinitionBase {
  permissionType: "Application";
}

/** 一条 Delegated 定义。目录用 consent type 判断是否需要 admin consent，另保留 user consent 文案。 */
export interface DelegatedPermissionDefinition extends PermissionDefinitionBase {
  permissionType: "Delegated";
  consentType: "Admin" | "User";
  userConsentTitle: string;
  userConsentDescription: string;
}

/**
 * permission 定义的联合类型，一条定义可以是 ApplicationPermissionDefinition 或 DelegatedPermissionDefinition。
 * 根据 permissionType 判断具体类型后，即可读取该类型的专有字段。
 */
export type PermissionDefinition =
  ApplicationPermissionDefinition | DelegatedPermissionDefinition;

/** 一个 resource 内的目录条目，包含一条普通 permission definition 及其 value、category 和 family。 */
export interface CatalogEntry extends CatalogFamily {
  value: string;
  definition: PermissionDefinition;
}

// -----------------------------------------------------------------------------
// ETL 输入（审批 CSV、permission JSON 和 resource 清单）
// -----------------------------------------------------------------------------

/** ETL 中一条已解析的审批输入，按规定顺序保存六个字段。 */
export interface CatalogApprovalCsvRow {
  fields: readonly string[];
}

/** 三组 permission 源数据共用的 GUID、权限名称和启用状态。 */
interface RawPermissionFields {
  id: string;
  value: string;
  isEnabled: boolean;
}

/** 已校验的源文件中一条 RSC definition。目录建模只统计这组 definition 的排除数量。 */
interface RawRscPermission extends RawPermissionFields {
  displayName: string;
  description: string;
}

/** 校验后按原样保留的 appRole 字段，包括官方文案、成员类型和 origin。 */
export interface RawAppRoleFields extends RawPermissionFields {
  allowedMemberTypes: string[];
  origin: string;
  displayName: string;
  description: string;
}

/** 校验后按原样保留的 scope 字段，包括 consent type 及 admin 和 user 文案。 */
export interface RawScopeFields extends RawPermissionFields {
  type: "Admin" | "User";
  adminConsentDisplayName: string;
  adminConsentDescription: string;
  userConsentDisplayName: string;
  userConsentDescription: string;
}

/** 一个 resource 的已校验 permission 源数据，包含源文件中的名称、App ID 和三组 definition。 */
export interface PermissionsSource {
  appId: string;
  displayName: string;
  appDisplayName: string;
  appRoles: RawAppRoleFields[];
  oauth2PermissionScopes: RawScopeFields[];
  resourceSpecificApplicationPermissions: RawRscPermission[];
}

/** 完整 permission value 的分类特例。省略 family 时保留 value 的首段。 */
export interface CatalogExactMatch {
  value: string;
  category: string;
  family?: string;
}

/** 目录导入时使用的分类配置。自定义规则可按 family 或完整 value 分类。 */
export type CatalogClassification =
  | { mode: "graph" }
  | {
      mode: "custom-categories";
      version: string;
      categories: (CatalogCategoryMetadata & { families?: string[] })[];
      exactMatches?: CatalogExactMatch[];
    };

/** resource 的可选建模配置。省略 classification 时按 family 浏览，省略 displayName 时沿用源数据中的名称。 */
export interface CatalogModelOptions {
  classification?: CatalogClassification;
  displayName?: string;
}

/** Extract 交给 Transform 的单个 resource，包含已校验的权限数据、源文件引用及可选建模配置。 */
export interface CatalogResourceSource
  extends CatalogSourceFileReference, CatalogModelOptions {
  data: PermissionsSource;
}

// -----------------------------------------------------------------------------
// ETL 与 JSON 快照共用的目录内容
// -----------------------------------------------------------------------------

/** 带原始字段的目录条目。查询读取整理后的 definition，快照校验时与 rawDefinition 对照。 */
export interface CatalogEntryWithRawFields extends CatalogEntry {
  rawDefinition: RawAppRoleFields | RawScopeFields;
}

/** 一个 resource 的完整目录数据。每条 definition 引用这个 resource 内已列出的 category 和 family。 */
export interface CatalogResourceModel {
  resourceId: string;
  displayName: string;
  categories: CatalogCategoryMetadata[];
  families: CatalogFamily[];
  definitions: CatalogEntryWithRawFields[];
}

// -----------------------------------------------------------------------------
// ETL 建模结果（SQLite 导入和 JSON 发布共用）
// -----------------------------------------------------------------------------

/** 单个 resource 的建模结果，绑定已校验的脱敏源 JSON，供 SQLite 导入和离线 JSON 发布共用。 */
export interface CatalogModel {
  resource: CatalogResourceModel;
  source: CatalogSourceFileReference;
  browseMode: CatalogBrowseMode;
  excludedRscCount: number;
  classificationVersion: string;
  /** 分类规则和逐条归类结果的序列化文本，供调用方计算分类摘要。 */
  classificationInput: string;
}
