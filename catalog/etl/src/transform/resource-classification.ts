/** 将 resource 的内置、清单和默认规则整理为统一的分类导航。 */
import {
  ALL_PERMISSIONS_CATEGORY,
  UNCATEGORIZED_CATEGORY,
  type CatalogBrowseMode,
  type CatalogCategoryMetadata,
  type CatalogClassification,
  type CatalogExactMatch,
  type CatalogFamily,
} from "@graph/contracts";
import { GRAPH_RULES } from "./graph-classification.js";

const ALL_PERMISSIONS: CatalogCategoryMetadata = {
  category: ALL_PERMISSIONS_CATEGORY,
  displayName: "All permissions",
  description: "Browse permissions by family.",
};
const UNCATEGORIZED: CatalogCategoryMetadata = {
  category: UNCATEGORIZED_CATEGORY,
  displayName: "Uncategorized",
  description: "Permissions without a configured category.",
};

/** 三种策略共用的分类规则，兜底 category 已包含在元数据中。 */
interface NavigationRules {
  browseMode: CatalogBrowseMode;
  version: string;
  categories: readonly (CatalogCategoryMetadata & {
    families?: readonly string[];
  })[];
  fallbackCategory: string;
  exactMatches?: readonly CatalogExactMatch[];
}

/** 单个 resource 的导航，含浏览方式、分类元数据和定位单个 value 的函数。 */
interface ResourceNavigation {
  browseMode: CatalogBrowseMode;
  version: string;
  categories: CatalogCategoryMetadata[];
  /** permission value 对应的 category 和 family 定位函数。 */
  classify(value: string): CatalogFamily;
}

/** 将已选规则编成两张查找表，供同一 resource 的所有 permission 使用。 */
function createNavigation({
  browseMode,
  version,
  categories,
  fallbackCategory,
  exactMatches = [],
}: NavigationRules): ResourceNavigation {
  const familyCategories = new Map(
    categories.flatMap(({ category, families = [] }) =>
      families.map((family) => [family, category] as const),
    ),
  );
  const matchesByValue = new Map(
    exactMatches.map((rule) => [rule.value, rule]),
  );
  return {
    browseMode,
    version,
    categories: categories.map(({ category, displayName, description }) => ({
      category,
      displayName,
      description,
    })),
    /** 完整 value 优先，可同时指定 family，其余按首段和兜底 category 分类。 */
    classify(value) {
      const defaultFamily = value.split(".")[0];
      const exact = matchesByValue.get(value);
      return {
        category:
          exact?.category ??
          familyCategories.get(defaultFamily) ??
          fallbackCategory,
        family: exact?.family ?? defaultFamily,
      };
    },
  };
}

const graphNavigation = createNavigation(GRAPH_RULES);
const familyNavigation = createNavigation({
  browseMode: "family",
  version: "family-prefix-v1",
  categories: [ALL_PERMISSIONS],
  fallbackCategory: ALL_PERMISSIONS.category,
});

/** 按已校验的清单选择导航。省略分类时直接浏览 family。 */
export function resolveResourceNavigation(
  classification: CatalogClassification | undefined,
): ResourceNavigation {
  if (!classification) return familyNavigation;
  if (classification.mode === "graph") return graphNavigation;
  return createNavigation({
    browseMode: "category",
    version: classification.version,
    categories: [...classification.categories, UNCATEGORIZED],
    fallbackCategory: UNCATEGORIZED.category,
    exactMatches: classification.exactMatches,
  });
}
