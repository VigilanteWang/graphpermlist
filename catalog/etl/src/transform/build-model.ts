/** 把 resource 导出的 appRole 和 scope 整理为目录数据，供 SQLite 导入和离线 JSON 发布共用。 */
import type {
  CatalogClassification,
  CatalogEntryWithRawFields,
  CatalogFamily,
  CatalogModel,
  PermissionsSource,
  RawAppRoleFields,
  RawScopeFields,
} from "@graph/contracts";
import { resolveResourceNavigation } from "./resource-classification.js";

/** 将 permission value 映射到一个 category 和 family 的分类函数。 */
type Classify = (value: string) => { category: string; family: string };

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
    },
    rawDefinition: { ...raw },
  };
}

/** resource 的可选显示名称及分类。未设置 classification 的清单条目直接按 family 浏览。 */
interface CatalogModelOptions {
  classification?: CatalogClassification;
  displayName?: string;
}

/** 逐条整理一个 resource 的定义并收集导航，保留原始顺序、禁用项和同 value 不同 GUID 的定义。 */
export function buildCatalogModel(
  data: PermissionsSource,
  { classification, displayName = data.displayName }: CatalogModelOptions = {},
): CatalogModel {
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
