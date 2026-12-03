/** 通过读取接口固定活动目录版本，按需读取数据，再用共享查询规则构造 HTTP 结果。 */
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  categorySummaries,
  countCategoryDefinitions,
  countPermissions,
  queryDetail,
  queryPermissions,
} from "@graph/catalog-core";
import type {
  CatalogApiCategoryListResponse,
  CatalogApiFamilyListResponse,
  CatalogApiPermissionDetailResponse,
  CatalogApiPermissionListResponse,
  CatalogApiResourceListResponse,
  PermissionQueryOptions,
} from "@graph/contracts";
import {
  CATALOG_READER,
  type ActiveCatalogVersion,
  type CatalogReader,
} from "./read/catalog-reader";

/** 目录查询服务。每个请求用固定版本读取明细或统计，该版本提供响应的来源信息。 */
@Injectable()
export class CatalogService {
  /** 查询服务的构造函数，接收 Nest 注入的活动目录读取接口。 */
  constructor(@Inject(CATALOG_READER) private readonly reader: CatalogReader) {}

  /** 已导入的 resource 列表及各自的 permission 数量。还没导入任何快照时，返回 not-imported 和空列表。 */
  async resources(): Promise<CatalogApiResourceListResponse> {
    const versions = await this.reader.activeVersions();
    if (!versions.length)
      return { dataState: "not-imported", source: null, items: [] };
    const counts = await this.reader.resourceCounts(
      versions.map((version) => version.versionId),
    );
    const byVersion = new Map(counts.map((count) => [count.versionId, count]));
    const items = versions.map(({ versionId, ...resource }) => {
      const {
        totalDefinitionCount = 0,
        definitionCount = 0,
        permissionCount = 0,
      } = byVersion.get(versionId) ?? {};
      return {
        ...resource,
        totalDefinitionCount,
        definitionCount,
        permissionCount,
      };
    });
    return {
      dataState: "ready",
      source: versions.length === 1 ? versions[0].source : null,
      items,
    };
  }

  /** 当前筛选条件下的 permission 列表。相同 value 的命中项合并成一行，例如 User.Read.All 的两种类型。 */
  async permissions(
    resourceId: string,
    query: PermissionQueryOptions,
  ): Promise<CatalogApiPermissionListResponse> {
    const version = await this.activeVersion(resourceId);
    const candidates = await this.reader.listCandidates(
      version.versionId,
      query,
    );
    const items = queryPermissions(version.resourceId, candidates, query);
    return {
      dataState: "ready",
      source: version.source,
      ...countPermissions(items),
      items,
    };
  }

  /** 一个 resource 的 family 导航元数据，支持限定 category，包括只含禁用定义的 family。 */
  async families(
    resourceId: string,
    category?: string,
  ): Promise<CatalogApiFamilyListResponse> {
    const version = await this.activeVersion(resourceId);
    const items = await this.reader.families(version.versionId, category);
    return { dataState: "ready", source: version.source, items };
  }

  /** 各 category 的筛选计数。无关键词时直接读聚合，有关键词时由共享查询规则匹配正文。 */
  async categories(
    resourceId: string,
    query: PermissionQueryOptions,
  ): Promise<CatalogApiCategoryListResponse> {
    const { versionId, source } = await this.activeVersion(resourceId);
    const [categories, { byCategory, ...counts }] = await Promise.all([
      this.reader.categories(versionId),
      query.q?.trim()
        ? this.reader
            .categoryCandidates(versionId, query)
            .then((entries) => countCategoryDefinitions(entries, query))
        : this.reader.categoryCounts(versionId, query),
    ]);
    return {
      dataState: "ready",
      source,
      ...counts,
      items: categorySummaries(categories, byCategory),
    };
  }

  /** 单个 permission 的详情。item 只含命中的 definition，allDefinitions 还包含同名但被筛掉的 definition。 */
  async detail(
    resourceId: string,
    value: string,
    query: PermissionQueryOptions,
  ): Promise<CatalogApiPermissionDetailResponse> {
    const version = await this.activeVersion(resourceId);
    const definitions = await this.reader.definitionsByValue(
      version.versionId,
      value,
    );
    const detail = queryDetail(version.resourceId, definitions, value, query);
    // 查不到这个 value 或它的 definition 全被筛掉时，HTTP 返回 404。
    if (!detail) throw new NotFoundException("Permission not found");
    return { dataState: "ready", source: version.source, ...detail };
  }

  /** 指定 resource 当前使用的版本。未导入该 resource 时返回 HTTP 404。 */
  private async activeVersion(
    resourceId: string,
  ): Promise<ActiveCatalogVersion> {
    const version = await this.reader.activeVersion(resourceId);
    if (!version) throw new NotFoundException("Resource not found");
    return version;
  }
}
