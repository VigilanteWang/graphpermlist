/** 使用 Fluent Nav 的 resource 主导航，选中状态由外壳统一控制。 */
import * as React from "react";
import { Nav, NavItem, Text, mergeClasses } from "@fluentui/react-components";
import type { CatalogResourceSummary } from "@graph/contracts";
import { useNavigationStyles } from "./ResourceNavigation.styles.js";

/** 主导航的选中 resource、目录概览、容器布局与侧栏底部内容。 */
interface ResourceNavigationProps {
  resourceId?: string;
  resources: CatalogResourceSummary[];
  narrow: boolean;
  viewportLayout: boolean;
  onNavigate: (resourceId?: string) => void;
  permissionsOutputName?: string;
  snapshotRefresh?: React.ReactElement;
}

/** 当前目录的更新时间。JSON 的生成时间对整批 resource 一致，API 取活动版本中最晚的有效导入时间。 */
function latestCatalogTimestamp(
  resources: CatalogResourceSummary[],
): Date | undefined {
  let latest = -Infinity;
  for (const { source } of resources) {
    const timestamp = Date.parse(
      "importedAt" in source ? source.importedAt : source.generatedAt,
    );
    if (Number.isFinite(timestamp)) latest = Math.max(latest, timestamp);
  }
  return Number.isFinite(latest) ? new Date(latest) : undefined;
}

/** 按浏览器本地时区格式化更新时间，统一采用年月日和 24 小时制。 */
function formatLocalTimestamp(date: Date): string {
  const day = [date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  const time = [date.getHours(), date.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return `${String(date.getFullYear()).padStart(4, "0")}-${day} ${time}`;
}

/** 页面左侧或顶部的主导航，始终提供 Home，并为目录返回的每个 resource 提供入口。 */
export function ResourceNavigation({
  resourceId,
  resources,
  narrow,
  viewportLayout,
  onNavigate,
  permissionsOutputName,
  snapshotRefresh,
}: ResourceNavigationProps): React.ReactElement {
  const styles = useNavigationStyles();
  const lastUpdated = latestCatalogTimestamp(resources);
  const cloud = permissionsOutputName?.trim();
  return (
    <Nav
      role="navigation"
      aria-label="Resources"
      selectedValue={resourceId ?? "home"}
      onNavItemSelect={(_, data) => {
        onNavigate(data.value === "home" ? undefined : data.value);
      }}
      className={mergeClasses(
        styles.nav,
        viewportLayout && styles.viewportNav,
        narrow && styles.narrowNav,
      )}
    >
      <Text
        as="strong"
        size={500}
        weight="semibold"
        className={styles.navTitle}
      >
        Permissions Explorer
      </Text>
      <NavItem value="home">Home</NavItem>
      {resources.map((resource) => (
        <NavItem value={resource.resourceId} key={resource.resourceId}>
          {resource.displayName}
        </NavItem>
      ))}
      {(snapshotRefresh || lastUpdated || cloud) && (
        <div className={styles.footer}>
          {snapshotRefresh}
          {lastUpdated && (
            <Text size={200}>
              Updated:{" "}
              <time dateTime={lastUpdated.toISOString()}>
                {formatLocalTimestamp(lastUpdated)}
              </time>
            </Text>
          )}
          {cloud && <Text size={200}>Current cloud: {cloud}</Text>}
        </div>
      )}
    </Nav>
  );
}
