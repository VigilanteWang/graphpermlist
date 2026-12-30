/** 独立网站和 SharePoint 共用的目录外壳，组合 Fluent 主题、主导航、页面内容和详情面板。 */
import * as React from "react";
import {
  Body1,
  Button,
  FluentProvider,
  Spinner,
  Title2,
  mergeClasses,
  webDarkTheme,
  webLightTheme,
  type Theme,
} from "@fluentui/react-components";
import type { CatalogClient } from "@graph/contracts";
import { RequestError } from "../../components/RequestError.js";
import { DetailsPanel } from "../../permissions/DetailsPanel/DetailsPanel.js";
import { HomePage } from "../HomePage/HomePage.js";
import { CatalogToolbar } from "../components/CatalogToolbar.js";
import { SnapshotRefresh } from "./components/SnapshotRefresh.js";
import { ResourceNavigation } from "./components/ResourceNavigation.js";
import { CatalogContent } from "./components/CatalogContent.js";
import { useExplorerController } from "./hooks/useExplorerController.js";
import { useExplorerStyles } from "./ExplorerShell.styles.js";

/** 共享外壳接收的前端配置，包括目录客户端、构建时的云标签、主题、布局与可选的桌面导航偏好。 */
export interface ExplorerShellProps {
  client: CatalogClient;
  permissionsOutputName?: string;
  theme?: Theme;
  themeMode?: "light" | "dark";
  viewportLayout?: boolean;
  /** 宿主在挂载前恢复的桌面选择，未提供时展开。 */
  initialNavCollapsed?: boolean;
  /** 仅在用户主动收放桌面导航时通知宿主。 */
  onNavCollapsedChange?: (collapsed: boolean) => void;
}

/** 目录页面的入口。外壳记住当前页面、筛选条件和打开的详情，再把数据和点击操作传给各个区块。 */
export function ExplorerShell({
  client,
  permissionsOutputName,
  theme,
  themeMode = "light",
  viewportLayout = false,
  initialNavCollapsed,
  onNavCollapsedChange,
}: ExplorerShellProps): React.ReactElement {
  const styles = useExplorerStyles();
  // 目录外壳保留筛选和展开记录，切换子页面时可以继续用同一份状态。
  const model = useExplorerController(client, viewportLayout);
  const { resources, resource } = model.catalog;
  // 手机布局只改变呈现方式，返回桌面时仍使用本实例最近一次选择。
  const [desktopCollapsed, setDesktopCollapsed] = React.useState(
    () => initialNavCollapsed ?? false,
  );
  // 首载和从手机返回桌面均直接定位，只有主动操作才开启桌面过渡。
  const [animate, setAnimate] = React.useState(false);
  React.useLayoutEffect(() => {
    if (model.narrow) setAnimate(false);
  }, [model.narrow]);
  const rail = !model.narrow && desktopCollapsed;

  /** 桌面开关的统一事件处理器。鼠标与键盘激活都只通知宿主一次。 */
  function toggleNavigation(): void {
    if (model.narrow) return;
    const next = !desktopCollapsed;
    setAnimate(true);
    setDesktopCollapsed(next);
    onNavCollapsedChange?.(next);
  }

  return (
    <FluentProvider
      ref={model.root}
      theme={theme ?? (themeMode === "dark" ? webDarkTheme : webLightTheme)}
      className={mergeClasses(
        styles.root,
        viewportLayout && styles.viewportRoot,
      )}
      data-testid="explorer-root"
    >
      <div
        className={mergeClasses(
          styles.layout,
          rail && styles.rail,
          animate && !model.narrow && styles.animate,
          viewportLayout && styles.viewportLayout,
          model.narrow && styles.narrowLayout,
          model.narrow && viewportLayout && styles.narrowViewportLayout,
        )}
      >
        <ResourceNavigation
          mountNode={model.root.current}
          resourceId={model.resourceId}
          resources={resources.data?.items ?? []}
          narrow={model.narrow}
          collapsed={rail}
          animate={animate && !model.narrow}
          onToggle={toggleNavigation}
          viewportLayout={viewportLayout}
          onNavigate={model.navigate}
          permissionsOutputName={permissionsOutputName}
          snapshotRefresh={
            resources.data?.dataState === "ready" &&
            model.resourceId === undefined &&
            client.refresh ? (
              <SnapshotRefresh client={client} onRefreshed={resources.retry} />
            ) : undefined
          }
        />
        <main
          ref={model.main}
          className={mergeClasses(
            styles.main,
            viewportLayout && styles.viewportMain,
            model.narrow && styles.narrowMain,
          )}
        >
          {resources.loading && <Spinner label="Loading catalog" />}
          {resources.error && (
            <RequestError error={resources.error} retry={resources.retry} />
          )}
          {resources.data?.dataState === "not-imported" && (
            <div role="status">
              <Title2 as="h1">No catalog imported yet.</Title2>
              <Body1 as="p">
                Prepare a catalog in the configured data source, then retry.
              </Body1>
              <Button onClick={resources.retry}>Retry</Button>
            </div>
          )}
          {resources.data?.dataState === "ready" &&
            model.resourceId === undefined && (
              <HomePage
                resources={resources.data.items}
                onBrowse={(resourceId) => model.navigate(resourceId, true)}
              />
            )}
          {resources.data?.dataState === "ready" &&
            model.resourceId !== undefined &&
            !resource && (
              <Body1 as="p" role="status">
                This API resource is not available in the catalog.
              </Body1>
            )}
          {resource && (
            <>
              <CatalogToolbar
                criteria={model.criteria}
                updateSearch={model.updateSearch}
                startComposition={model.startComposition}
                updateCriteria={model.updateCriteria}
              />
              <CatalogContent
                key={model.browseKey}
                resourceId={resource.resourceId}
                resourceName={resource.displayName}
                category={model.category}
                catalog={model.catalog}
                browse={model.browse}
                headingRef={model.heading}
                onBack={model.backToCategories}
                onOpenCategory={model.openCategory}
                onOpenPermission={model.openDetail}
              />
              <DetailsPanel
                key={resource.resourceId}
                client={client}
                resourceId={resource.resourceId}
                value={model.detail}
                query={model.query}
                onClose={model.closeDetail}
                mountNode={model.root.current}
              />
            </>
          )}
        </main>
      </div>
    </FluentProvider>
  );
}
