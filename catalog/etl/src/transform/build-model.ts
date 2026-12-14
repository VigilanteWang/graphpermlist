/** 将已校验的 resource 输入整理为带源文件引用的目录模型，供 SQLite 导入和离线 JSON 发布共用。 */
import type {
  CatalogApprovalCsvRow,
  CatalogEntryWithRawFields,
  CatalogFamily,
  CatalogModel,
  CatalogModelOptions,
  CatalogSourceFileReference,
  PermissionsSource,
  RawAppRoleFields,
  RawScopeFields,
} from "@graph/contracts";
import { resolveResourceNavigation } from "./resource-classification.js";
import {
  applyPermissionApprovals,
  UNKNOWN_APPROVALS,
} from "./permission-approvals.js";

/** 将 permission value 映射到一个 category 和 family 的分类函数。 */
type Classify = (value: string) => CatalogFamily;

/** 把 appRole 转成 Application definition，保留原始字段并将 admin consent 标为必需。 */
function applicationEntry(
  raw: RawAppRoleFields,
  classify: Classify,
): CatalogEntryWithRawFields {
  return {
    value: raw.value,
    ...classify(raw.value),
    definition: {
      id: raw.id.toLowerCase(),
      isEnabled: raw.isEnabled,
      title: raw.displayName,
      description: raw.description,
      permissionType: "Application",
      adminConsentRequired: true,
      ...UNKNOWN_APPROVALS,
    },
    rawDefinition: { ...raw, allowedMemberTypes: [...raw.allowedMemberTypes] },
  };
}

/** 把 scope 转成 Delegated definition，按 Admin 或 User 设置 admin consent，并保留两套 consent 文案。 */
function delegatedEntry(
  raw: RawScopeFields,
  classify: Classify,
): CatalogEntryWithRawFields {
  return {
    value: raw.value,
    ...classify(raw.value),
    definition: {
      id: raw.id.toLowerCase(),
      isEnabled: raw.isEnabled,
      title: raw.adminConsentDisplayName,
      description: raw.adminConsentDescription,
      permissionType: "Delegated",
      adminConsentRequired: raw.type === "Admin",
      consentType: raw.type,
      userConsentTitle: raw.userConsentDisplayName,
      userConsentDescription: raw.userConsentDescription,
      ...UNKNOWN_APPROVALS,
    },
    rawDefinition: { ...raw },
  };
}

/** 单个 resource 的已校验数据、源文件引用和可选建模配置。 */
interface CatalogModelInput
  extends CatalogModelOptions, CatalogSourceFileReference {
  data: PermissionsSource;
}

/** 数据准备和发布共用的批次入口。先收齐目录模型，再匹配 approval，才能发现跨 resource 的歧义。 */
export function buildCatalogBatch(
  inputs: readonly CatalogModelInput[],
  approvalRows?: readonly CatalogApprovalCsvRow[],
): CatalogModel[] {
  const models = inputs.map(buildCatalogModel);
  if (approvalRows) {
    applyPermissionApprovals(models, approvalRows, (message) =>
      console.warn(message),
    );
  }
  return models;
}

/** 整理单个 resource 的 definitions 和导航，保留原有顺序与禁用项，并绑定该 resource 的已校验源文件。 */
export function buildCatalogModel({
  data,
  classification,
  displayName = data.displayName,
  fileName,
  sha256,
}: CatalogModelInput): CatalogModel {
  const { browseMode, categories, version, classify } =
    resolveResourceNavigation(classification);
  const definitions: CatalogEntryWithRawFields[] = [];
  const classifications: Pick<
    CatalogEntryWithRawFields,
    "value" | "category" | "family"
  >[] = [];
  const usedCategories = new Set<string>();
  const families = new Map<string, CatalogFamily>();

  /** 将新建的 definition 同时加入目录、分类摘要输入和导航分组。 */
  function addDefinition(entry: CatalogEntryWithRawFields): void {
    const { value, category, family } = entry;
    definitions.push(entry);
    classifications.push({ value, category, family });
    usedCategories.add(category);
    // 同名 family 可以位于不同 category，因此用两者组合去重。
    families.set(JSON.stringify([category, family]), { category, family });
  }

  // 先处理 Application，再处理 Delegated，各自保留源顺序。
  for (const raw of data.appRoles) {
    if (raw.allowedMemberTypes.includes("Application"))
      addDefinition(applicationEntry(raw, classify));
  }
  for (const raw of data.oauth2PermissionScopes) {
    addDefinition(delegatedEntry(raw, classify));
  }
  return {
    resource: {
      resourceId: data.appId,
      displayName,
      categories: categories
        .filter((item) => usedCategories.has(item.category))
        .map((item) => ({ ...item })),
      families: [...families.values()],
      definitions,
    },
    source: { fileName, sha256 },
    excludedRscCount: data.resourceSpecificApplicationPermissions.length,
    browseMode,
    classificationVersion: version,
    // 使用原 SQLite 导入的摘要输入顺序，历史活动版本可继续复用。
    classificationInput: JSON.stringify({
      version,
      categories,
      classifications,
    }),
  };
}
