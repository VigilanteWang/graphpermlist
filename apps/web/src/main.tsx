/** 启动独立网站。宿主按构建配置创建 client，把它交给共享界面并挂到页面上。 */
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ExplorerShell } from "@graph/ui";
import { createWebsiteCatalogClient } from "./catalog-client";

const root = document.getElementById("root");
// 页面必须提供 React 挂载容器，否则明确报告启动错误。
if (!root) throw new Error("Missing root element");
const reactRoot = createRoot(root);
try {
  const client = createWebsiteCatalogClient(
    {
      VITE_CATALOG_SOURCE: import.meta.env.VITE_CATALOG_SOURCE,
      VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
      VITE_CATALOG_MANIFEST_PATH: import.meta.env.VITE_CATALOG_MANIFEST_PATH,
    },
    window.location.href,
  );
  // 两种来源复用同一 ExplorerShell，网站只负责配置和文件传输。
  reactRoot.render(
    <ExplorerShell
      client={client}
      hostLabel="Standalone website"
      permissionsOutputName={import.meta.env.PERMISSIONS_OUTPUT_NAME}
      viewportLayout
    />,
  );
} catch (error) {
  // 配置错误必须在页面可见，禁止静默回退到另一个数据源。
  reactRoot.render(
    <div role="alert">
      Catalog configuration error:{" "}
      {error instanceof Error
        ? error.message
        : "Invalid website catalog configuration."}
    </div>,
  );
}
// Vite 热更新替换入口时卸载 React，让组件取消请求并断开 ResizeObserver。
if (import.meta.hot) import.meta.hot.dispose(() => reactRoot.unmount());
