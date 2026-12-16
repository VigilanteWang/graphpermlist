/** 将 TypeORM 中已发布的目录版本转换成查询服务使用的普通目录数据。 */
import { Injectable, UnprocessableEntityException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, type SelectQueryBuilder } from "typeorm";
import type { CategoryCounts } from "@graph/catalog-core";
import type {
  CatalogCategoryMetadata,
  CatalogEntry,
  CatalogFamily as FamilyMetadata,
  PermissionApprovals,
  PermissionCounts,
  PermissionDefinition,
  PermissionQueryOptions,
} from "@graph/contracts";
import {
  CatalogCategory,
  CatalogDefinition,
  CatalogFamily,
  CatalogImport,
} from "../catalog.entities";
import type {
  ActiveCatalogVersion,
  CatalogReader,
  VersionCounts,
} from "./catalog-reader";

/** SQLite 窄投影返回的普通 definition。simple-json 列在 raw 查询中仍是 JSON 文本。 */
type StoredDefinition = Omit<CatalogEntry, "definition"> & {
  definition: string;
} & Record<keyof PermissionApprovals, unknown>;

/** SQLite raw 查询中的审批列，布尔值保存为 0 或 1，迁移前的记录读取为 NULL。 */
function parseStoredApproval(value: unknown): boolean | null {
  if (value === null) return null;
  if (value === 0 || value === 1) return value === 1;
  throw new Error("Invalid stored permission approval.");
}

/** SQLite JSON 列中的普通 definition。只恢复查询需要的规范化字段，并拒绝损坏的已存数据。 */
function parseStoredDefinition(row: StoredDefinition): PermissionDefinition {
  let value: unknown;
  try {
    value = JSON.parse(row.definition);
  } catch {
    throw new Error("Invalid stored permission definition.");
  }
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    !("isEnabled" in value) ||
    typeof value.isEnabled !== "boolean" ||
    !("title" in value) ||
    typeof value.title !== "string" ||
    !("description" in value) ||
    typeof value.description !== "string" ||
    !("adminConsentRequired" in value) ||
    typeof value.adminConsentRequired !== "boolean"
  ) {
    throw new Error("Invalid stored permission definition.");
  }
  const base = {
    id: value.id,
    isEnabled: value.isEnabled,
    title: value.title,
    description: value.description,
    adminConsentRequired: value.adminConsentRequired,
    dpApprovalRequired: parseStoredApproval(row.dpApprovalRequired),
    securityApprovalRequired: parseStoredApproval(row.securityApprovalRequired),
    ownerApprovalRequired: parseStoredApproval(row.ownerApprovalRequired),
  };
  if (
    "permissionType" in value &&
    value.permissionType === "Application" &&
    value.adminConsentRequired
  ) {
    return {
      ...base,
      permissionType: value.permissionType,
    };
  }
  if (
    "permissionType" in value &&
    value.permissionType === "Delegated" &&
    "consentType" in value &&
    (value.consentType === "Admin" || value.consentType === "User") &&
    value.adminConsentRequired === (value.consentType === "Admin") &&
    "userConsentTitle" in value &&
    typeof value.userConsentTitle === "string" &&
    "userConsentDescription" in value &&
    typeof value.userConsentDescription === "string"
  ) {
    return {
      ...base,
      permissionType: value.permissionType,
      consentType: value.consentType,
      userConsentTitle: value.userConsentTitle,
      userConsentDescription: value.userConsentDescription,
    };
  }
  throw new Error("Invalid stored permission definition.");
}

/** category 聚合的一行。没有命中时返回一行，category 和分类计数均为 null。 */
interface CategoryCountRow {
  category: string | null;
  permissionCount: number | null;
  definitionCount: number | null;
  totalPermissionCount: number;
  totalDefinitionCount: number;
}

/** 活动版本的字段投影。分类摘要等写侧信息无需随每次请求读取。 */
const versionProjection = {
  id: true,
  resourceId: true,
  displayName: true,
  browseMode: true,
  source: true,
} as const;

/** TypeORM 导入记录的中立版本表示。 */
function toVersion({
  id,
  resourceId,
  displayName,
  browseMode,
  source,
}: CatalogImport): ActiveCatalogVersion {
  return { versionId: id, resourceId, displayName, browseMode, source };
}

/** 启用 definition 的 SQLite 条件。json_extract 将已规范化的 JSON 布尔值读为 1 或 0。 */
const enabledDefinition = "json_extract(entry.definition, '$.isEnabled') = 1";

/** 列表和 category 文本搜索共享的单次 definition 候选上限。 */
const candidateDefinitionLimit = 2_000;

/** SQLite 的读取适配器。活动版本固定后，每条内容查询都使用该版本 ID。 */
@Injectable()
export class TypeOrmCatalogReader implements CatalogReader {
  /** 读取适配器的构造函数，接收导入版本、category、family 与 definition 的 Repository。 */
  constructor(
    @InjectRepository(CatalogImport)
    private readonly imports: Repository<CatalogImport>,
    @InjectRepository(CatalogCategory)
    private readonly categoriesRows: Repository<CatalogCategory>,
    @InjectRepository(CatalogFamily)
    private readonly familyRows: Repository<CatalogFamily>,
    @InjectRepository(CatalogDefinition)
    private readonly definitions: Repository<CatalogDefinition>,
  ) {}

  /** 一次读取所有活动版本及来源，按 App ID 排列。 */
  async activeVersions(): Promise<ActiveCatalogVersion[]> {
    const versions = await this.imports.find({
      where: { active: true },
      select: versionProjection,
      order: { resourceId: "ASC" },
    });
    return versions.map(toVersion);
  }

  /** 指定 resource 的活动版本及来源。App ID 按小写查找。 */
  async activeVersion(
    resourceId: string,
  ): Promise<ActiveCatalogVersion | undefined> {
    const version = await this.imports.findOne({
      where: { resourceId: resourceId.toLowerCase(), active: true },
      select: versionProjection,
    });
    return version ? toVersion(version) : undefined;
  }

  /** 首页各版本的普通 definitions 总数、启用 definitions 数以及启用的不同 value 数。 */
  resourceCounts(versionIds: readonly string[]): Promise<VersionCounts[]> {
    if (versionIds.length === 0) return Promise.resolve([]);
    return this.definitions
      .createQueryBuilder("entry")
      .select("entry.versionId", "versionId")
      .addSelect("COUNT(*)", "totalDefinitionCount")
      .addSelect(
        `COUNT(CASE WHEN ${enabledDefinition} THEN 1 END)`,
        "definitionCount",
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ${enabledDefinition} THEN entry.value END)`,
        "permissionCount",
      )
      .where("entry.versionId IN (:...versionIds)", { versionIds })
      .groupBy("entry.versionId")
      .getRawMany<VersionCounts>();
  }

  /** 指定版本的 category 元数据，按 ID 排列以保留同显示名卡片的原顺序。 */
  categories(versionId: string): Promise<CatalogCategoryMetadata[]> {
    return this.categoriesRows
      .createQueryBuilder("category")
      .select("category.category", "category")
      .addSelect("category.displayName", "displayName")
      .addSelect("category.description", "description")
      .where("category.versionId = :versionId", { versionId })
      .orderBy("category.category", "ASC")
      .getRawMany<CatalogCategoryMetadata>();
  }

  /** 指定版本的 family 配对。导入只写普通 definitions 引用的配对，包含仅被禁用项引用的 family。 */
  families(versionId: string, category?: string): Promise<FamilyMetadata[]> {
    const query = this.familyRows
      .createQueryBuilder("family")
      .select("family.category", "category")
      .addSelect("family.family", "family")
      .where("family.versionId = :versionId", { versionId });
    if (category !== undefined)
      query.andWhere("family.category = :category", { category });
    return query
      .orderBy("family.category", "ASC")
      .addOrderBy("family.family", "ASC")
      .getRawMany<FamilyMetadata>();
  }

  /** 指定版本的同名 definitions。value 精确区分大小写，并可使用版本与 value 的联合索引。 */
  definitionsByValue(
    versionId: string,
    value: string,
  ): Promise<CatalogEntry[]> {
    return this.readDefinitions(
      this.scopedDefinitions(versionId)
        .andWhere("entry.value = :value", { value })
        .orderBy("entry.rowid", "ASC"),
    );
  }

  /** 在候选上限内完整读取列表。category 或 family 为空字符串时仍按该值匹配。 */
  listCandidates(
    versionId: string,
    scope: Pick<PermissionQueryOptions, "category" | "family">,
  ): Promise<CatalogEntry[]> {
    return this.readDefinitions(
      this.scopedDefinitions(versionId, scope).orderBy("entry.rowid", "ASC"),
      candidateDefinitionLimit,
    );
  }

  /** 在候选上限内读取 category 文本搜索的精确筛选候选，文本匹配留给查询核心。 */
  categoryCandidates(
    versionId: string,
    filters: Omit<PermissionQueryOptions, "q">,
  ): Promise<CatalogEntry[]> {
    return this.readDefinitions(
      this.filteredDefinitions(versionId, filters),
      candidateDefinitionLimit,
    );
  }

  /** 无搜索词时在 SQLite 中对同一批 definitions 聚合。整体和各 category 分别按精确 value 去重。 */
  async categoryCounts(
    versionId: string,
    filters: Omit<PermissionQueryOptions, "q">,
  ): Promise<CategoryCounts> {
    const [candidates, parameters] = this.filteredDefinitions(
      versionId,
      filters,
    )
      .select("entry.category", "category")
      .addSelect("entry.value", "value")
      .getQueryAndParameters();
    const rows: CategoryCountRow[] = await this.definitions.query(
      `WITH candidates AS (${candidates}),
       totals AS (
         SELECT COUNT(DISTINCT value) AS totalPermissionCount, COUNT(*) AS totalDefinitionCount FROM candidates
       ),
       category_counts AS (
         SELECT category, COUNT(DISTINCT value) AS permissionCount, COUNT(*) AS definitionCount
         FROM candidates GROUP BY category
       )
       SELECT category_counts.*, totals.* FROM totals LEFT JOIN category_counts ON 1 = 1`,
      parameters,
    );
    // totals 始终返回一行。左连接保留空结果，并让每个命中 category 只占一行。
    const { totalPermissionCount, totalDefinitionCount } = rows[0];
    const byCategory = new Map<string, PermissionCounts>();
    for (const { category, permissionCount, definitionCount } of rows) {
      if (
        category !== null &&
        permissionCount !== null &&
        definitionCount !== null
      ) {
        byCategory.set(category, { permissionCount, definitionCount });
      }
    }
    return {
      permissionCount: totalPermissionCount,
      definitionCount: totalDefinitionCount,
      byCategory,
    };
  }

  /** 固定版本与可选精确范围的 SQL 查询，供明细和列表读取共用。 */
  private scopedDefinitions(
    versionId: string,
    {
      category,
      family,
    }: Pick<PermissionQueryOptions, "category" | "family"> = {},
  ): SelectQueryBuilder<CatalogDefinition> {
    const query = this.definitions
      .createQueryBuilder("entry")
      .where("entry.versionId = :versionId", { versionId });
    if (category !== undefined)
      query.andWhere("entry.category = :category", { category });
    if (family !== undefined)
      query.andWhere("entry.family = :family", { family });
    return query;
  }

  /** category 查询可下推的精确条件。admin consent 传 false 时仍需匹配该布尔值。 */
  private filteredDefinitions(
    versionId: string,
    filters: Omit<PermissionQueryOptions, "q">,
  ): SelectQueryBuilder<CatalogDefinition> {
    const query = this.scopedDefinitions(versionId, filters);
    if (!filters.showDisabled) query.andWhere(enabledDefinition);
    if (filters.permissionType !== undefined)
      query.andWhere("entry.permissionType = :type", {
        type: filters.permissionType,
      });
    if (filters.adminConsentRequired !== undefined) {
      query.andWhere(
        "json_extract(entry.definition, '$.adminConsentRequired') = :consent",
        {
          consent: Number(filters.adminConsentRequired),
        },
      );
    }
    return query;
  }

  /** 读取查询核心所需的字段。集合查询可以指定候选上限，详情读取同名的全部 definitions。 */
  private async readDefinitions(
    query: SelectQueryBuilder<CatalogDefinition>,
    candidateLimit?: number,
  ): Promise<CatalogEntry[]> {
    // 多取一行用于识别超限。判断通过后才解析 definition，确保返回的是完整候选集合。
    if (candidateLimit !== undefined) query.limit(candidateLimit + 1);
    const rows = await query
      .select("entry.value", "value")
      .addSelect("entry.category", "category")
      .addSelect("entry.family", "family")
      .addSelect("entry.definition", "definition")
      .addSelect("entry.dpApprovalRequired", "dpApprovalRequired")
      .addSelect("entry.securityApprovalRequired", "securityApprovalRequired")
      .addSelect("entry.ownerApprovalRequired", "ownerApprovalRequired")
      .getRawMany<StoredDefinition>();
    if (candidateLimit !== undefined && rows.length > candidateLimit) {
      throw new UnprocessableEntityException(
        `This query requires reading more than ${candidateLimit.toLocaleString("en-US")} candidate definitions. Narrow the filters and try again.`,
      );
    }
    // 规范化字段与审批列合并为 API 模型。rawDefinition 只供源数据追溯。
    return rows.map((row) => ({
      value: row.value,
      category: row.category,
      family: row.family,
      definition: parseStoredDefinition(row),
    }));
  }
}
