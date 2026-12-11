/** HTTP 成功响应的读取边界。逐层检查未知 JSON 后，构造共享界面使用的类型。 */
import type {
  CatalogQueryMetadata,
  CatalogSourceMetadata,
  CategoryListResult,
  FamilyListResult,
  MergedPermissionRow,
  PermissionDefinition,
  PermissionDetailResult,
  PermissionListResult,
  PermissionType,
  ResourceListResult,
} from "@graph/contracts";

/** 响应结构错误使用固定消息，避免把未经校验的正文放入界面。 */
function requireValue(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid catalog API response.");
}

/** JSON 对象的读取函数，字段继续以 unknown 接受检查。 */
function record(value: unknown): Record<string, unknown> {
  requireValue(
    value !== null && typeof value === "object" && !Array.isArray(value),
  );
  return value as Record<string, unknown>;
}

/** 字符串字段，可以包含空的官方文案。 */
function text(value: unknown): string {
  requireValue(typeof value === "string");
  return value;
}

/** 布尔字段保留 false 的含义。 */
function boolean(value: unknown): boolean {
  requireValue(typeof value === "boolean");
  return value;
}

/** 审批字段允许 null，使用 false 表示明确无需审批。 */
function approval(value: unknown): boolean | null {
  return value === null ? null : boolean(value);
}

/** 数量字段必须是非负安全整数。 */
function count(value: unknown): number {
  requireValue(
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
  );
  return value;
}

/** 数组先检查容器，再逐项读取，防止 any 从 Array.isArray 传播。 */
function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  requireValue(Array.isArray(value));
  return value.map(read);
}

/** 普通 permission 类型的两个取值。 */
function permissionType(value: unknown): PermissionType {
  requireValue(value === "Application" || value === "Delegated");
  return value;
}

/** 读取目录来源。导入时间和生成时间分别表示 SQLite 导入和离线快照。 */
function source(value: unknown): CatalogSourceMetadata {
  const item = record(value);
  const fields = {
    ...item,
    fileName: text(item.fileName),
    sha256: text(item.sha256),
    classificationVersion: text(item.classificationVersion),
    excludedRscCount: count(item.excludedRscCount),
  };
  return item.importedAt === undefined
    ? { ...fields, generatedAt: text(item.generatedAt) }
    : { ...fields, importedAt: text(item.importedAt) };
}

/** HTTP 目录状态和公共来源。多 resource 概览允许公共来源为空。 */
function metadata(item: Record<string, unknown>): CatalogQueryMetadata {
  const dataState = item.dataState;
  requireValue(dataState === "ready" || dataState === "not-imported");
  const result: CatalogQueryMetadata = {
    dataState,
    source: item.source === null ? null : source(item.source),
  };
  if (item.artifact !== undefined) {
    const artifact = record(item.artifact);
    requireValue(artifact.schemaVersion === 6);
    result.artifact = {
      schemaVersion: artifact.schemaVersion,
      version: text(artifact.version),
      sha256: text(artifact.sha256),
    };
  }
  return result;
}

/** 查询返回的两种数量。 */
function counts(item: Record<string, unknown>) {
  return {
    permissionCount: count(item.permissionCount),
    definitionCount: count(item.definitionCount),
  };
}

/** 单条 definition 根据 permissionType 读取各自的 consent 字段。 */
function definition(value: unknown): PermissionDefinition {
  const item = record(value);
  const base = {
    id: text(item.id),
    isEnabled: boolean(item.isEnabled),
    title: text(item.title),
    description: text(item.description),
    adminConsentRequired: boolean(item.adminConsentRequired),
    DPApprovalRequired: approval(item.DPApprovalRequired),
    securityApprovalRequired: approval(item.securityApprovalRequired),
    OwnerApprovalRequired: approval(item.OwnerApprovalRequired),
  };
  if (permissionType(item.permissionType) === "Application") {
    requireValue(base.adminConsentRequired);
    return {
      ...base,
      permissionType: "Application",
    };
  }
  const consentType = item.consentType;
  requireValue(consentType === "Admin" || consentType === "User");
  requireValue(base.adminConsentRequired === (consentType === "Admin"));
  return {
    ...base,
    permissionType: "Delegated",
    consentType,
    userConsentTitle: text(item.userConsentTitle),
    userConsentDescription: text(item.userConsentDescription),
  };
}

/** 合并行包含完整的可见类型和对应 definitions。 */
function row(value: unknown): MergedPermissionRow {
  const item = record(value);
  return {
    ...item,
    resourceId: text(item.resourceId),
    value: text(item.value),
    category: text(item.category),
    family: text(item.family),
    visibleTypes: list(item.visibleTypes, permissionType),
    definitions: list(item.definitions, definition),
  };
}

/** resource 概览响应，包括各 resource 自己的导入来源。 */
export function readResources(value: unknown): ResourceListResult {
  const item = record(value);
  return {
    ...item,
    ...metadata(item),
    items: list(item.items, (value) => {
      const resource = record(value);
      const browseMode = resource.browseMode;
      requireValue(browseMode === "category" || browseMode === "family");
      return {
        ...resource,
        ...counts(resource),
        resourceId: text(resource.resourceId),
        displayName: text(resource.displayName),
        browseMode,
        totalDefinitionCount: count(resource.totalDefinitionCount),
        source: source(resource.source),
      };
    }),
  };
}

/** category 响应包含分类标题、描述和当前筛选数量。 */
export function readCategories(value: unknown): CategoryListResult {
  const item = record(value);
  return {
    ...item,
    ...metadata(item),
    ...counts(item),
    items: list(item.items, (value) => {
      const category = record(value);
      return {
        ...category,
        ...counts(category),
        category: text(category.category),
        displayName: text(category.displayName),
        description: text(category.description),
      };
    }),
  };
}

/** family 响应逐项保留 category 与 family 的配对。 */
export function readFamilies(value: unknown): FamilyListResult {
  const item = record(value);
  return {
    ...item,
    ...metadata(item),
    items: list(item.items, (value) => {
      const family = record(value);
      return {
        ...family,
        category: text(family.category),
        family: text(family.family),
      };
    }),
  };
}

/** permission 列表响应的行和计数。 */
export function readPermissions(value: unknown): PermissionListResult {
  const item = record(value);
  return {
    ...item,
    ...metadata(item),
    ...counts(item),
    items: list(item.items, row),
  };
}

/** 详情响应同时读取命中行和全部 definitions。 */
export function readDetail(value: unknown): PermissionDetailResult {
  const item = record(value);
  return {
    ...item,
    ...metadata(item),
    item: row(item.item),
    allDefinitions: list(item.allDefinitions, definition),
  };
}
