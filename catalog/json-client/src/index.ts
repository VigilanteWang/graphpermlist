/** JSON CatalogClient 的包入口，从浏览器内存中的已校验快照查询目录。 */
import type {
  CatalogClient,
  CatalogJsonArtifactMetadata,
  CatalogJsonResource,
  CatalogJsonSnapshotSource,
  CategoryListResult,
  FamilyListResult,
  PermissionDetailResult,
  PermissionListResult,
  PermissionQueryOptions,
  ResourceListResult,
} from "@graph/contracts";
import {
  categorySummaries,
  countCategoryDefinitions,
  countEnabledDefinitions,
  countPermissions,
  queryDetail,
  queryPermissions,
} from "@graph/catalog-core";
import { JsonCatalogError } from "@graph/catalog-publication-reader";
import { checkAborted, PublicationLoader } from "./publication-loader.js";
import type {
  JsonCatalogLoader,
  JsonCatalogState,
  Publication,
} from "./publication-loader.js";

export type {
  JsonCatalogLoader,
  JsonCatalogState,
} from "./publication-loader.js";

/** 查询通用的 JSON 来源元数据，仅由有效发布物产生。 */
interface JsonQueryMetadata {
  dataState: "ready";
  source: CatalogJsonSnapshotSource | null;
  artifact: CatalogJsonArtifactMetadata;
}

/** 按 App ID 查 resource，和 HTTP API 一样忽略大小写，查不到时报告 not-found。 */
function findResource(
  publication: Publication,
  resourceId: string,
): CatalogJsonResource {
  const normalized = resourceId.toLowerCase();
  const resource = publication.snapshot.resources.find(
    (item) => item.resourceId === normalized,
  );
  if (!resource) throw new JsonCatalogError("not-found", "Resource not found.");
  return resource;
}

/** 离线快照的 resource 来源。快照生成时间对整批 resource 一致。 */
function resourceSource(
  resource: CatalogJsonResource,
  generatedAt: string,
): CatalogJsonSnapshotSource {
  return { ...resource.source, generatedAt };
}

/** 查询结果的来源构造函数，复制元数据以免调用方修改会话快照。 */
function queryMetadata(
  { snapshot, artifact }: Publication,
  resource?: CatalogJsonResource,
): JsonQueryMetadata {
  const source = resource
    ? resourceSource(resource, snapshot.generatedAt)
    : null;
  return { dataState: "ready", source, artifact: { ...artifact } };
}

/** 供界面使用的 JSON CatalogClient。前端负责文件位置和读取权限，客户端使用已校验的快照执行查询。 */
export class JsonCatalogClient implements CatalogClient {
  private readonly publicationLoader: PublicationLoader;

  /** JSON 客户端的构造函数，接收一个可取消、可读取两个发布文件的前端 loader。 */
  constructor(loader: JsonCatalogLoader) {
    this.publicationLoader = new PublicationLoader(loader);
  }

  /** 客户端的当前加载状态，用于前端区分首次加载、刷新与已有可用快照。 */
  get state(): JsonCatalogState {
    return this.publicationLoader.state;
  }

  /** 确保已有可查询快照。首次加载失败后可以重试，已有快照时直接复用。 */
  async load(signal?: AbortSignal): Promise<void> {
    await this.publicationLoader.getPublication(signal);
  }

  /** 主动读取 current.json 查看发布内容。并发调用共用一次加载，失败或取消时保留原有快照。 */
  refresh(signal?: AbortSignal): Promise<void> {
    return this.publicationLoader.refresh(signal);
  }

  /** resource 概览查询，按 App ID 排序并统计默认可见的 definitions。 */
  async resources(signal?: AbortSignal): Promise<ResourceListResult> {
    const publication = await this.publicationLoader.getPublication(signal);
    checkAborted(signal);
    const { snapshot } = publication;
    const items = snapshot.resources
      .map((resource) => {
        const { resourceId, displayName, definitions } = resource;
        const counts = countEnabledDefinitions(definitions);
        return {
          resourceId,
          displayName,
          ...counts,
          browseMode: resource.browseMode,
          totalDefinitionCount: definitions.length,
          source: resourceSource(resource, snapshot.generatedAt),
        };
      })
      .sort((a, b) => a.resourceId.localeCompare(b.resourceId));
    return {
      ...queryMetadata(
        publication,
        snapshot.resources.length === 1 ? snapshot.resources[0] : undefined,
      ),
      items,
    };
  }

  /** category 查询，使用同一批命中 definitions 计算分类和总数。 */
  async categories(
    resourceId: string,
    query?: PermissionQueryOptions,
    signal?: AbortSignal,
  ): Promise<CategoryListResult> {
    const publication = await this.publicationLoader.getPublication(signal);
    checkAborted(signal);
    const resource = findResource(publication, resourceId);
    const { byCategory, ...counts } = countCategoryDefinitions(
      resource.definitions,
      query,
    );
    return {
      ...queryMetadata(publication, resource),
      ...counts,
      items: categorySummaries(resource.categories, byCategory),
    };
  }

  /** family 导航查询，只返回被普通 definitions 引用的配对，禁用定义也算引用。 */
  async families(
    resourceId: string,
    category?: string,
    signal?: AbortSignal,
  ): Promise<FamilyListResult> {
    const publication = await this.publicationLoader.getPublication(signal);
    checkAborted(signal);
    const resource = findResource(publication, resourceId);
    const families =
      publication.referencedFamilies.get(resource.resourceId) ?? [];
    const items = families
      .filter((item) => category === undefined || item.category === category)
      .map((item) => ({ ...item }));
    return { ...queryMetadata(publication, resource), items };
  }

  /** permission 列表查询，返回合并行和筛选统计。复制行内 definitions，让调用方修改结果时保留快照原样。 */
  async permissions(
    resourceId: string,
    query?: PermissionQueryOptions,
    signal?: AbortSignal,
  ): Promise<PermissionListResult> {
    const publication = await this.publicationLoader.getPublication(signal);
    checkAborted(signal);
    const resource = findResource(publication, resourceId);
    const rows = queryPermissions(
      resource.resourceId,
      resource.definitions,
      query,
    );
    return {
      ...queryMetadata(publication, resource),
      ...countPermissions(rows),
      items: structuredClone(rows),
    };
  }

  /** permission 详情查询，按精确 value 获取命中行及该名称下的全部 definitions。 */
  async detail(
    resourceId: string,
    value: string,
    query?: PermissionQueryOptions,
    signal?: AbortSignal,
  ): Promise<PermissionDetailResult> {
    const publication = await this.publicationLoader.getPublication(signal);
    checkAborted(signal);
    const resource = findResource(publication, resourceId);
    const detail = queryDetail(
      resource.resourceId,
      resource.definitions,
      value,
      query,
    );
    if (!detail)
      throw new JsonCatalogError("not-found", "Permission not found.");
    return {
      ...queryMetadata(publication, resource),
      ...structuredClone(detail),
    };
  }
}
