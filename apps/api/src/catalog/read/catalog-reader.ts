/** 目录查询服务使用的读取契约。适配器读取已发布的普通目录数据，再交给查询核心。 */
import type { CategoryCounts } from "@graph/catalog-core";
import type {
  CatalogBrowseMode,
  CatalogCategoryMetadata,
  CatalogDefinitionEntry,
  CatalogFamily,
  CatalogImportSource,
  PermissionCounts,
  PermissionQueryOptions,
} from "@graph/contracts";

/** Nest 读取 provider 的标识，用于把 CatalogReader 接口接入查询服务。 */
export const CATALOG_READER = Symbol("CatalogReader");

/** 一次查询固定使用的活动版本及其来源，用 versionId 读取该版内容。 */
export interface ActiveCatalogVersion {
  versionId: string;
  resourceId: string;
  displayName: string;
  browseMode: CatalogBrowseMode;
  source: CatalogImportSource;
}

/** 单个已固定版本的首页统计，包含默认可见计数和含禁用项的普通 definitions 总数。 */
export interface VersionCounts extends PermissionCounts {
  versionId: string;
  totalDefinitionCount: number;
}

/** 活动目录的读取接口，供查询服务固定版本后按需读取内容。 */
export interface CatalogReader {
  /** 一次列出所有已发布 resource 的活动版本及来源；尚未导入时返回空列表。 */
  activeVersions(): Promise<ActiveCatalogVersion[]>;
  /** 返回指定 resource 的活动版本和来源；未找到时返回 undefined。 */
  activeVersion(resourceId: string): Promise<ActiveCatalogVersion | undefined>;
  /** 按已捕获的版本 ID 批量统计首页所需的 definition 和 permission 数量。 */
  resourceCounts(versionIds: readonly string[]): Promise<VersionCounts[]>;
  /** 指定版本的 category 名称与描述，用于组装筛选后的卡片。 */
  categories(versionId: string): Promise<CatalogCategoryMetadata[]>;
  /** 指定版本下可供导航的 category/family 配对；指定 category 时仅返回该分类下的配对。 */
  families(versionId: string, category?: string): Promise<CatalogFamily[]>;
  /** 指定版本下精确 value 的全部普通 definitions，保留被当前筛选隐藏的项。 */
  definitionsByValue(
    versionId: string,
    value: string,
  ): Promise<CatalogDefinitionEntry[]>;
  /** 指定版本下满足 category 和 family 范围的列表候选，保留导入顺序。 */
  listCandidates(
    versionId: string,
    scope: Pick<PermissionQueryOptions, "category" | "family">,
  ): Promise<CatalogDefinitionEntry[]>;
  /** 不含关键词的 category 统计，用同一条 definition 应用精确筛选。 */
  categoryCounts(
    versionId: string,
    filters: Omit<PermissionQueryOptions, "q">,
  ): Promise<CategoryCounts>;
  /** category 文本搜索的候选，先按精确条件缩小范围，再由查询核心匹配文案。 */
  categoryCandidates(
    versionId: string,
    filters: Omit<PermissionQueryOptions, "q">,
  ): Promise<CatalogDefinitionEntry[]>;
}
