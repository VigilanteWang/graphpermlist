/** 从一个 resource 的 definitions 生成 permission 列表、category 计数和详情。HTTP API 和 JSON client 共用这些查询规则。 */
import type {
  CatalogCategoryMetadata,
  CatalogCategorySummary,
  CatalogDefinitionEntry,
  MergedPermissionRow,
  PermissionCounts,
  PermissionDetail,
  PermissionQueryOptions,
} from "@graph/contracts";

/** 按 JavaScript 字符串顺序比较两个名称，和原 HTTP API 一样区分大小写。 */
const orderText = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** 统计界面上的行数和行内定义数。例如同一行包含 Application 和 Delegated 时，分别记为 1 行、2 条定义。 */
export const countPermissions = (
  rows: readonly MergedPermissionRow[],
): PermissionCounts => ({
  permissionCount: rows.length,
  definitionCount: rows.reduce((sum, row) => sum + row.definitions.length, 0),
});

/** 一条 definition 的匹配规则。搜索词在开始一次查询时统一去空格并转成小写。 */
function matchesDefinition(
  entry: CatalogDefinitionEntry,
  query: PermissionQueryOptions,
  q: string,
): boolean {
  const definition = entry.definition;
  // 搜索和其他筛选必须命中同一条 definition。同名 Application 与 Delegated 不会共享 consent 或文案。
  if (
    (!query.showDisabled && !definition.isEnabled) ||
    (query.category !== undefined && query.category !== entry.category) ||
    (query.family !== undefined && query.family !== entry.family) ||
    (query.permissionType !== undefined &&
      definition.permissionType !== query.permissionType) ||
    (query.adminConsentRequired !== undefined &&
      definition.adminConsentRequired !== query.adminConsentRequired)
  )
    return false;
  if (!q) return true;
  const fields = [
    entry.value,
    definition.id,
    definition.title,
    definition.description,
  ];
  if (definition.permissionType === "Delegated")
    fields.push(definition.userConsentTitle, definition.userConsentDescription);
  return fields.some((text) => text.toLowerCase().includes(q));
}

/** resource 概览的计数，免去为整版 definitions 构造并排序列表。 */
export function countEnabledDefinitions(
  entries: readonly CatalogDefinitionEntry[],
): PermissionCounts {
  const values = new Set<string>();
  let definitionCount = 0;
  for (const entry of entries) {
    if (!entry.definition.isEnabled) continue;
    values.add(entry.value);
    definitionCount++;
  }
  return { permissionCount: values.size, definitionCount };
}

/** 同一次匹配所得的 resource 总数和各 category 的计数。 */
export interface CategoryCounts extends PermissionCounts {
  byCategory: ReadonlyMap<string, PermissionCounts>;
}

/** 直接统计命中 definitions。整体及各 category 分别按精确 value 去重，保持两种计数口径。 */
export function countCategoryDefinitions(
  entries: readonly CatalogDefinitionEntry[],
  query: PermissionQueryOptions = {},
): CategoryCounts {
  const q = query.q?.trim().toLowerCase() ?? "";
  const values = new Set<string>();
  const groups = new Map<
    string,
    { values: Set<string>; definitionCount: number }
  >();
  let definitionCount = 0;
  for (const entry of entries) {
    if (!matchesDefinition(entry, query, q)) continue;
    values.add(entry.value);
    definitionCount++;
    let group = groups.get(entry.category);
    if (!group) {
      group = { values: new Set(), definitionCount: 0 };
      groups.set(entry.category, group);
    }
    group.values.add(entry.value);
    group.definitionCount++;
  }
  const byCategory = new Map(
    [...groups].map(([category, group]) => [
      category,
      {
        permissionCount: group.values.size,
        definitionCount: group.definitionCount,
      },
    ]),
  );
  return { permissionCount: values.size, definitionCount, byCategory };
}

/**
 * 先筛选一个 resource 里的 definitions，再把同名 permission 放到同一行。
 * @param resourceId - 当前 resource 的 App ID。
 * @param entries - 已校验的普通 definitions。同 value 共用 category 和 family，同类型的不同 GUID 各自保留。
 * @param query - 搜索和筛选条件。默认隐藏 disabled definitions，搜索词去除首尾空格并忽略大小写。
 * @returns 按 value 排序的合并行，行内标签由当前可见的 definitions 计算。
 */
export function queryPermissions(
  resourceId: string,
  entries: readonly CatalogDefinitionEntry[],
  query: PermissionQueryOptions = {},
): MergedPermissionRow[] {
  const q = query.q?.trim().toLowerCase() ?? "";
  const merged = new Map<string, MergedPermissionRow>();
  for (const entry of entries) {
    if (!matchesDefinition(entry, query, q)) continue;
    let row = merged.get(entry.value);
    if (!row) {
      row = {
        resourceId,
        value: entry.value,
        category: entry.category,
        family: entry.family,
        visibleTypes: [],
        definitions: [],
      };
      merged.set(entry.value, row);
    }
    row.definitions.push(entry.definition);
  }
  return [...merged.values()]
    .sort((a, b) => orderText(a.value, b.value))
    .map((row) => {
      // 同一行先显示 Application 再显示 Delegated，同类型 definitions 按传入顺序显示。
      row.definitions.sort((a, b) =>
        orderText(a.permissionType, b.permissionType),
      );
      row.visibleTypes = [
        ...new Set(
          row.definitions.map((definition) => definition.permissionType),
        ),
      ];
      return row;
    });
}

/** 用已筛选的 permission 行计算各 category 的数量，供导航隐藏零结果的 category。 */
export function queryCategories(
  categories: readonly CatalogCategoryMetadata[],
  rows: readonly MergedPermissionRow[],
): CatalogCategorySummary[] {
  const counts = new Map(
    categories.map(({ category }) => [
      category,
      countPermissions(rows.filter((row) => row.category === category)),
    ]),
  );
  return categorySummaries(categories, counts);
}

/** 将 category 元数据与命中数合成卡片，沿用按显示名称排序和隐藏零结果的规则。 */
export function categorySummaries(
  categories: readonly CatalogCategoryMetadata[],
  counts: ReadonlyMap<string, PermissionCounts>,
): CatalogCategorySummary[] {
  const items: CatalogCategorySummary[] = [];
  for (const { category, displayName, description } of categories) {
    const count = counts.get(category);
    if (count?.permissionCount)
      items.push({ category, displayName, description, ...count });
  }
  return items.sort((a, b) => orderText(a.displayName, b.displayName));
}

/**
 * 按区分大小写的 value 找详情。item 是列表里的可见行，allDefinitions 还包含被当前筛选隐藏的定义。
 * 没有可见定义时返回 undefined，由具体客户端报告 not-found。
 */
export function queryDetail(
  resourceId: string,
  entries: readonly CatalogDefinitionEntry[],
  value: string,
  query: PermissionQueryOptions = {},
): PermissionDetail | undefined {
  const all = entries.filter((entry) => entry.value === value);
  const item = queryPermissions(resourceId, all, query)[0];
  if (!item) return undefined;
  return {
    item,
    allDefinitions: all
      .map((entry) => entry.definition)
      .sort((a, b) => orderText(a.permissionType, b.permissionType)),
  };
}
