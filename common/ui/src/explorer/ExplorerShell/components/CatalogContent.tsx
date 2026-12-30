/** 当前 resource 的浏览区，按目录配置显示 category 卡片或 family 列表。 */
import * as React from "react";
import {
  Body1,
  Button,
  Spinner,
  Text,
  mergeClasses,
} from "@fluentui/react-components";
import type { CatalogCategorySummary } from "@graph/contracts";
import { RequestError } from "../../../components/RequestError.js";
import type { useExplorerCatalog } from "../hooks/useExplorerCatalog.js";
import type { useFamilyBrowse } from "../hooks/useFamilyBrowse.js";
import { CategoryCards } from "./CategoryCards.js";
import { FamilyHeader } from "./FamilyHeader.js";
import { FamilyPermissions } from "./FamilyPermissions.js";
import { useContentStyles } from "./CatalogContent.styles.js";

/** 浏览区需要的数据和点击操作。headingRef 指向页面标题，外壳切换视图时可以把键盘焦点移到这里。 */
interface CatalogContentProps {
  resourceId: string;
  resourceName: string;
  category?: CatalogCategorySummary;
  catalog: ReturnType<typeof useExplorerCatalog>;
  browse: ReturnType<typeof useFamilyBrowse>;
  headingRef: React.RefObject<HTMLHeadingElement>;
  onBack: () => void;
  onOpenCategory: (category: CatalogCategorySummary) => void;
  onOpenPermission: (value: string) => void;
}

/** 目录浏览区。统计数字跟随当前视图，显示匹配筛选的 permission 和 definition 数量。 */
export function CatalogContent({
  resourceId,
  resourceName,
  category,
  catalog,
  browse,
  headingRef,
  onBack,
  onOpenCategory,
  onOpenPermission,
}: CatalogContentProps): React.ReactElement {
  const styles = useContentStyles();
  const { categories, rows, showFamilies } = catalog;
  const visibleRequest = showFamilies ? rows : categories;
  const error = visibleRequest.error;
  const count = visibleRequest.data;
  const description =
    category?.description ??
    (showFamilies
      ? undefined
      : "Browse categories and discover their permission families.");
  const heading = (
    <Text
      as="h1"
      size={600}
      weight="semibold"
      ref={headingRef}
      tabIndex={-1}
      className={styles.heading}
    >
      {category?.displayName ?? resourceName}
    </Text>
  );
  const counts = count && !error && (
    <Text role="status" data-testid="catalog-counts">
      {count.permissionCount} permissions · {count.definitionCount} definitions
    </Text>
  );
  // 批量操作和列表使用同一可见条件，零条结果也保留两个按钮。
  const showFamilyList = showFamilies && rows.data && !error;
  return (
    <div
      className={mergeClasses(
        styles.stack,
        styles.body,
        showFamilies && styles.familyBody,
      )}
      data-testid="catalog-body"
    >
      {showFamilies ? (
        <FamilyHeader
          heading={heading}
          description={description}
          onBack={category ? onBack : undefined}
          counts={counts}
          actions={
            showFamilyList && (
              <>
                <Button onClick={browse.expandAll}>Expand all</Button>
                <Button onClick={browse.collapseAll}>Collapse all</Button>
              </>
            )
          }
        />
      ) : (
        <>
          {heading}
          {description && <Body1>{description}</Body1>}
        </>
      )}
      {error && <RequestError error={error} retry={visibleRequest.retry} />}
      {!error && (catalog.searchPending || visibleRequest.loading) && (
        <Spinner label="Loading permissions" />
      )}
      {!showFamilies && counts}
      {count?.permissionCount === 0 && !error && (
        <Body1>No permissions match your search and filters.</Body1>
      )}
      {!showFamilies && !error && (
        <CategoryCards
          resourceId={resourceId}
          items={categories.data?.items ?? []}
          onOpen={onOpenCategory}
        />
      )}
      {showFamilyList && (
        <FamilyPermissions
          browse={browse}
          onOpenPermission={onOpenPermission}
        />
      )}
    </div>
  );
}
