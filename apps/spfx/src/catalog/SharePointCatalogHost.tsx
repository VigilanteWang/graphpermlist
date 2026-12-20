/** SharePoint 的目录宿主组件，管理实例私有 client、配置重试和桌面导航偏好的接入。 */
import * as React from "react";
import { ExplorerShell } from "@graph/ui";
import { createApiCatalogClient } from "@graph/api-client";
import { JsonCatalogClient } from "@graph/json-client";
import { JSON_MANIFEST_FILE, type CatalogClient } from "@graph/contracts";
import {
  parseCatalogConfiguration,
  resolveCatalogFile,
  resolveConfigUrl,
  validateApiBaseUrl,
} from "./config";
import { readNavCollapsed, writeNavCollapsed } from "./navPreference";

/** SPFx 构建时从根目录环境配置写入的目录输出名称。 */
declare const PERMISSIONS_OUTPUT_NAME: string;

/** 宿主的文件读取入口；SharePoint 身份只在 Web Part 的 SPHttpClient 适配器中处理。 */
export type SharePointFileReader = (
  url: string,
  signal: AbortSignal,
) => Promise<Response>;

/** 单个 Web Part 实例提供的配置、主题和导航偏好键，配置改变时由调用方重新挂载此组件。 */
export interface SharePointCatalogHostProps {
  webUrl: string;
  apiBaseUrl: string;
  catalogConfigPath?: string;
  themeMode: "light" | "dark";
  readFile: SharePointFileReader;
  navPreferenceKey?: string;
}

/** 目录 client 就绪后才能挂载的宿主参数，包含当前实例的主题和可用的偏好键。 */
interface ReadyCatalogProps {
  client: CatalogClient;
  themeMode: SharePointCatalogHostProps["themeMode"];
  navPreferenceKey?: string;
}

/** 当前目录的 UI 入口，每次挂载时读取导航初值，共享 UI 持有操作后的状态。 */
function ReadyCatalog({
  client,
  themeMode,
  navPreferenceKey,
}: ReadyCatalogProps): React.ReactElement {
  const [initialNavCollapsed] = React.useState(() =>
    readNavCollapsed(navPreferenceKey),
  );

  /** 桌面开关的保存回调，由共享 UI 在用户主动切换时调用。 */
  function saveNavPreference(collapsed: boolean): void {
    writeNavCollapsed(navPreferenceKey, collapsed);
  }

  return (
    <ExplorerShell
      client={client}
      themeMode={themeMode}
      permissionsOutputName={PERMISSIONS_OUTPUT_NAME}
      initialNavCollapsed={initialNavCollapsed}
      onNavCollapsedChange={saveNavPreference}
    />
  );
}

/** 配置正文读取函数，分段限制为 64 KiB，并区分权限、缺失文件和登录 HTML。 */
async function readConfiguration(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  if (response.status !== 200) {
    response.body?.cancel().catch(() => undefined);
    throw new Error(
      response.status === 401 || response.status === 403
        ? "Access to the catalog configuration was denied."
        : response.status === 404
          ? "Catalog configuration file was not found."
          : "Could not read the catalog configuration.",
    );
  }
  const body = response.body;
  if (!body) throw new Error("Catalog configuration streaming is unavailable.");
  const reader = body.getReader();
  /** 取消配置流，防止卸载后继续接收正文。 */
  const cancel = (): void => {
    reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (
      /text\/html|application\/xhtml\+xml/i.test(
        response.headers.get("content-type") ?? "",
      )
    )
      throw new Error("Catalog configuration returned HTML instead of JSON.");
    const bytes = new Uint8Array(65536);
    let size = 0;
    for (;;) {
      if (signal.aborted)
        throw new DOMException(
          "Configuration request was aborted.",
          "AbortError",
        );
      const { done, value } = await reader.read();
      if (signal.aborted)
        throw new DOMException(
          "Configuration request was aborted.",
          "AbortError",
        );
      if (done) break;
      if (size + value.byteLength > bytes.byteLength)
        throw new Error("Catalog configuration exceeds the byte limit.");
      bytes.set(value, size);
      size += value.byteLength;
    }
    try {
      return JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          bytes.subarray(0, size),
        ),
      );
    } catch {
      throw new Error("Catalog configuration is not valid JSON.");
    }
  } finally {
    cancel();
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

/** 当前实例使用的目录 client。只在配置读取成功后选源，发布文件由同一读取入口传给 JSON client。 */
async function loadClient(
  webUrl: string,
  configPath: string,
  directApiBaseUrl: string,
  readFile: SharePointFileReader,
  signal: AbortSignal,
): Promise<CatalogClient> {
  if (!configPath)
    return createApiCatalogClient(validateApiBaseUrl(directApiBaseUrl, true));
  const configUrl = resolveConfigUrl(webUrl, configPath);
  const response = await readFile(configUrl.href, signal);
  const config = parseCatalogConfiguration(
    await readConfiguration(response, signal),
  );
  if (config.source === "api") return createApiCatalogClient(config.apiBaseUrl);
  const manifest = resolveCatalogFile(configUrl, config.manifestPath);
  return new JsonCatalogClient((file, abort) =>
    readFile(
      file === JSON_MANIFEST_FILE
        ? manifest.href
        : resolveCatalogFile(manifest, file).href,
      abort,
    ),
  );
}

/** 实例内的目录入口。配置失败只重读配置，快照加载与刷新交给 JSON client 和共享 UI。 */
export function SharePointCatalogHost(
  props: SharePointCatalogHostProps,
): React.ReactElement {
  const { webUrl, readFile } = props;
  const configPath = props.catalogConfigPath?.trim()
    ? props.catalogConfigPath
    : "";
  const directApiBaseUrl = configPath ? "" : props.apiBaseUrl;
  const [client, setClient] = React.useState<CatalogClient>();
  const [error, setError] = React.useState<string>();
  const [attempt, retry] = React.useReducer((value: number) => value + 1, 0);
  React.useEffect(() => {
    const controller = new AbortController();
    setClient(undefined);
    setError(undefined);
    // 属性变化或卸载可能先于传输完成，迟到的结果不能覆盖当前实例。
    loadClient(
      webUrl,
      configPath,
      directApiBaseUrl,
      readFile,
      controller.signal,
    ).then(
      (next) => {
        if (!controller.signal.aborted) setClient(next);
      },
      (cause: unknown) => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not initialize the catalog.",
          );
      },
    );
    return () => {
      controller.abort();
    };
  }, [webUrl, configPath, directApiBaseUrl, readFile, attempt]);

  if (error)
    return (
      <div role="alert">
        <p>{error}</p>
        <button type="button" onClick={retry}>
          Retry configuration
        </button>
      </div>
    );
  if (!client) return <p role="status">Loading catalog configuration</p>;
  return (
    <ReadyCatalog
      client={client}
      themeMode={props.themeMode}
      navPreferenceKey={props.navPreferenceKey}
    />
  );
}
