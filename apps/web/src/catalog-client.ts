/** 网站的选源入口：校验 Vite 构建配置，并通过公开工厂创建同一 CatalogClient 契约。 */
import { JSON_MANIFEST_FILE, type CatalogClient } from "@graph/contracts";
import { createApiCatalogClient } from "@graph/api-client";
import { JsonCatalogClient } from "@graph/json-client";

/** 网站构建时可提供的选源变量；保持 unknown，避免把外部配置误当成已校验字符串。 */
export interface WebsiteCatalogEnvironment {
  VITE_CATALOG_SOURCE?: unknown;
  VITE_API_BASE_URL?: unknown;
  VITE_CATALOG_MANIFEST_PATH?: unknown;
}

/** 读取可选构建变量。空值沿用缺省值，非字符串必须明确拒绝。 */
function setting(value: unknown, name: string): string {
  if (value === undefined) return "";
  if (typeof value !== "string") throw new Error(`${name} must be a string.`);
  return value.trim();
}

/** 网站静态 manifest 的位置。仅允许同源路径，各段不含编码、dot segment、查询或 fragment。 */
function manifestLocation(path: string, pageUrl: string): URL {
  const segments = path.replace(/^\//, "").split("/");
  if (
    !path ||
    !segments.every(
      (segment) =>
        segment.length > 0 &&
        !/[\\%:?#\u0000-\u001f\u007f]/.test(segment) &&
        segment !== "." &&
        segment !== "..",
    ) ||
    !path.endsWith(".json")
  )
    throw new Error(
      "VITE_CATALOG_MANIFEST_PATH must be a same-origin JSON file path without dot segments, encoding, query or fragment.",
    );
  const location = new URL(path, pageUrl);
  if (location.origin !== new URL(pageUrl).origin)
    throw new Error(
      "VITE_CATALOG_MANIFEST_PATH must stay on the website origin.",
    );
  return location;
}

/** 按构建配置创建网站 client。API 缺省保留本地开发地址，JSON 文件仅从 manifest 同目录读取。 */
export function createWebsiteCatalogClient(
  env: WebsiteCatalogEnvironment,
  pageUrl: string,
): CatalogClient {
  const source =
    setting(env.VITE_CATALOG_SOURCE, "VITE_CATALOG_SOURCE") || "api";
  const api = setting(env.VITE_API_BASE_URL, "VITE_API_BASE_URL");
  const manifest = setting(
    env.VITE_CATALOG_MANIFEST_PATH,
    "VITE_CATALOG_MANIFEST_PATH",
  );
  if (source === "api") {
    if (manifest)
      throw new Error("API mode cannot set VITE_CATALOG_MANIFEST_PATH.");
    let base: URL;
    try {
      // 同源反向代理可继续使用 /api/v1，解析后再校验最终地址。
      base = new URL(api || "http://localhost:3000/api/v1", pageUrl);
    } catch {
      throw new Error(
        "VITE_API_BASE_URL must be a valid HTTP(S) URL or website-relative path.",
      );
    }
    if (
      !/^https?:$/.test(base.protocol) ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    )
      throw new Error(
        "VITE_API_BASE_URL must be an HTTP(S) URL without credentials, query or fragment.",
      );
    return createApiCatalogClient(base.href);
  }
  if (source !== "json")
    throw new Error("VITE_CATALOG_SOURCE must be api or json.");
  if (api) throw new Error("JSON mode cannot set VITE_API_BASE_URL.");
  const manifestUrl = manifestLocation(manifest, pageUrl);
  const directory = new URL(".", manifestUrl);
  return new JsonCatalogClient((file, signal) => {
    // JSON client 已校验快照逻辑名；宿主再次限制为单个文件名，不能把请求带出授权目录。
    if (!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.json$/.test(file))
      throw new Error(
        "Catalog file must be a filename in the manifest directory.",
      );
    const url =
      file === JSON_MANIFEST_FILE ? manifestUrl : new URL(file, directory);
    return fetch(url, {
      signal,
      cache: "no-store",
      redirect: "error",
      credentials: "same-origin",
    });
  });
}
