/** 使用 Fluent Nav 的 resource 主导航，选中状态由外壳统一控制。 */
import * as React from "react";
import {
  Button,
  Nav,
  NavItem,
  Text,
  Tooltip,
  mergeClasses,
} from "@fluentui/react-components";
import {
  AppsRegular,
  HomeRegular,
  PanelLeftTextRegular,
  type FluentIcon,
} from "@fluentui/react-icons";
import type { CatalogResourceSummary } from "@graph/contracts";
import { getResourcePresentation } from "../../components/resourcePresentation.js";
import { useNavigationStyles } from "./ResourceNavigation.styles.js";

/** 主导航的选中 resource、目录概览、容器布局与侧栏底部内容。 */
interface ResourceNavigationProps {
  resourceId?: string;
  resources: CatalogResourceSummary[];
  narrow: boolean;
  collapsed: boolean;
  animate: boolean;
  mountNode: HTMLElement | null;
  viewportLayout: boolean;
  onToggle: () => void;
  onNavigate: (resourceId?: string) => void;
  permissionsOutputName?: string;
  snapshotRefresh?: React.ReactElement;
}

/** 单个导航入口的目标、可访问名称、装饰图标与当前布局。 */
interface ResourceDestinationProps {
  value: string;
  label: string;
  Icon: FluentIcon;
  narrow: boolean;
  iconOnly: boolean;
  animate: boolean;
  mountNode: HTMLElement | null;
}

/** 桌面和窄屏共用同一个 NavItem，避免切换布局时替换焦点所在的按键。 */
function ResourceDestination({
  value,
  label,
  Icon,
  narrow,
  iconOnly,
  animate,
  mountNode,
}: ResourceDestinationProps): React.ReactElement {
  const styles = useNavigationStyles();
  const labelRef = React.useRef<HTMLSpanElement>(null);
  const [tooltipOpen, setTooltipOpen] = React.useState(false);
  React.useEffect(() => {
    if (!iconOnly) setTooltipOpen(false);
  }, [iconOnly]);

  return (
    <Tooltip
      // 将提示挂在当前外壳内，避免 Fluent 在页面上复制占满视口的外壳样式。
      mountNode={mountNode}
      content={label}
      relationship="inaccessible"
      positioning={narrow ? "below" : "after"}
      visible={tooltipOpen}
      onVisibleChange={(_, data) => {
        // 展开时只为实际被截断的名称显示提示，便于区分前缀相同的 resource。
        const text = labelRef.current;
        const clipped = text !== null && text.scrollWidth > text.clientWidth;
        setTooltipOpen(data.visible && (iconOnly || clipped));
      }}
    >
      <NavItem
        value={value}
        aria-label={label}
        data-testid="resource-destination"
        className={mergeClasses(
          styles.destination,
          iconOnly && styles.iconDestination,
          narrow && styles.narrowDestination,
        )}
      >
        {/* Fluent 仅处理来自 HTML 元素的点击。装饰图标让点击落到入口按钮。 */}
        <Icon
          aria-hidden="true"
          className={mergeClasses(
            styles.destinationIcon,
            !iconOnly && styles.hiddenLayer,
            animate && (iconOnly ? styles.fadeIn : styles.fadeOut),
          )}
        />
        <span
          ref={labelRef}
          aria-hidden="true"
          className={mergeClasses(
            styles.destinationLabel,
            iconOnly && styles.hiddenLayer,
            animate && (iconOnly ? styles.fadeOut : styles.fadeIn),
          )}
        >
          {label}
        </span>
      </NavItem>
    </Tooltip>
  );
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
  collapsed,
  animate,
  mountNode,
  viewportLayout,
  onToggle,
  onNavigate,
  permissionsOutputName,
  snapshotRefresh,
}: ResourceNavigationProps): React.ReactElement {
  const styles = useNavigationStyles();
  const nav = React.useRef<HTMLDivElement>(null);
  const header = React.useRef<HTMLDivElement>(null);
  const footer = React.useRef<HTMLDivElement>(null);
  const iconOnly = narrow || collapsed;
  const animateDesktop = animate && !narrow;
  const toggleLabel = collapsed ? "Expand navigation" : "Collapse navigation";
  const lastUpdated = latestCatalogTimestamp(resources);
  const cloud = permissionsOutputName?.trim();

  React.useLayoutEffect(() => {
    const element = nav.current;
    if (!element) return;
    const active = element.ownerDocument.activeElement;
    // 仅在焦点所在的导航区域被隐藏时，把焦点交给本实例的当前入口。
    if (
      (narrow && header.current?.contains(active)) ||
      (iconOnly && footer.current?.contains(active))
    ) {
      const current = element.querySelector<HTMLButtonElement>(
        'button[aria-current="page"]',
      );
      current?.focus();
    }
  }, [narrow, iconOnly]);

  return (
    <Nav
      ref={nav}
      role="navigation"
      aria-label="Resources"
      selectedValue={resourceId ?? "home"}
      onNavItemSelect={(_, data) => {
        onNavigate(data.value === "home" ? undefined : data.value);
      }}
      className={mergeClasses(
        styles.nav,
        viewportLayout && styles.viewportNav,
        collapsed && styles.collapsedNav,
        narrow && styles.narrowNav,
        animateDesktop && styles.animateNav,
      )}
    >
      <div
        ref={header}
        className={mergeClasses(styles.header, narrow && styles.hidden)}
      >
        <Text
          as="strong"
          size={500}
          weight="semibold"
          aria-hidden={iconOnly}
          className={mergeClasses(
            styles.navTitle,
            iconOnly && styles.hiddenLayer,
            animateDesktop && (iconOnly ? styles.fadeOut : styles.fadeIn),
          )}
        >
          Permissions Explorer
        </Text>
        <Button
          appearance="subtle"
          type="button"
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          icon={<PanelLeftTextRegular aria-hidden="true" />}
          onClick={onToggle}
          className={mergeClasses(
            styles.toggle,
            collapsed && styles.centerToggle,
            animateDesktop && styles.animateToggle,
          )}
        />
      </div>
      <ResourceDestination
        value="home"
        label="Home"
        Icon={HomeRegular}
        narrow={narrow}
        iconOnly={iconOnly}
        animate={animateDesktop}
        mountNode={mountNode}
      />
      {resources.map((resource) => (
        <ResourceDestination
          key={resource.resourceId}
          value={resource.resourceId}
          label={resource.displayName}
          Icon={
            getResourcePresentation(resource.resourceId)?.Icon ?? AppsRegular
          }
          narrow={narrow}
          iconOnly={iconOnly}
          animate={animateDesktop}
          mountNode={mountNode}
        />
      ))}
      {(snapshotRefresh || lastUpdated || cloud) && (
        // 保留刷新组件的挂载状态，切换布局时正在进行的刷新可继续。
        <div
          ref={footer}
          className={mergeClasses(styles.footer, iconOnly && styles.hidden)}
        >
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
