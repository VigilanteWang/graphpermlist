/** SharePoint 宿主的选源配置与路径校验；配置只在同源解析，发布物只在配置授权目录内解析。 */

/** 宿主支持的两种配置；API 地址和 JSON manifest 路径不能混用。 */
export type CatalogConfiguration =
  | { source: "api"; apiBaseUrl: string }
  | { source: "json"; manifestPath: string };

/** URL 解析前的控制字符检查，防止浏览器静默去除 tab 或换行后改变授权路径。 */
function hasControlCharacters(value: string): boolean {
  return Array.from(value).some(
    (character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );
}

/** 相对文件路径的校验函数，禁止路径跳转、URL 参数和经编码隐藏的路径分隔符。 */
function relativePath(value: unknown): string {
  if (typeof value !== "string" || !value || value !== value.trim())
    throw new Error("A non-empty relative catalog file path is required.");
  if (
    hasControlCharacters(value) ||
    /[\\?#:%]/.test(value) ||
    value.startsWith("/")
  )
    throw new Error(
      "Catalog file paths must be relative and cannot contain URL parameters or encoded characters.",
    );
  const segments = value.split("/");
  if (
    segments.some((segment) => !segment || segment === "." || segment === "..")
  )
    throw new Error(
      "Catalog file paths cannot leave their configured directory.",
    );
  return value;
}

/** API 基址的校验函数。部署必须 HTTPS；旧本地实例仍可使用 HTTP loopback。 */
export function validateApiBaseUrl(
  value: unknown,
  allowLoopback = false,
): string {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    !value ||
    hasControlCharacters(value) ||
    value.indexOf(" ") !== -1
  )
    throw new Error("An absolute HTTPS API base URL is required.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("An absolute HTTPS API base URL is required.");
  }
  const loopback =
    allowLoopback &&
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].indexOf(url.hostname) !== -1;
  if (
    (url.protocol !== "https:" && !loopback) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      "The API base URL must use HTTPS without credentials, query parameters or fragments.",
    );
  return url.href.replace(/\/+$/, "");
}

/** 配置文件的地址构造函数，接受 web-relative 或同源 server-relative 路径；真实读取仍受用户权限约束。 */
export function resolveConfigUrl(webUrl: string, path: string): URL {
  const web = new URL(webUrl);
  if (web.protocol !== "https:" && web.protocol !== "http:")
    throw new Error("Invalid SharePoint web URL.");
  const checked = path.startsWith("/")
    ? `/${relativePath(path.slice(1))}`
    : relativePath(path);
  const result = new URL(checked, `${web.href.replace(/\/+$/, "")}/`);
  if (
    result.origin !== web.origin ||
    (!path.startsWith("/") &&
      !result.pathname.startsWith(`${web.pathname.replace(/\/+$/, "")}/`))
  )
    throw new Error(
      "Catalog configuration must remain in its authorized SharePoint origin and directory.",
    );
  return result;
}

/** 配置正文的分支校验函数，拒绝缺失字段、未知字段和混用两组地址。 */
export function parseCatalogConfiguration(raw: unknown): CatalogConfiguration {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Invalid catalog configuration.");
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record).sort().join(",");
  if (record.source === "api" && keys === "apiBaseUrl,source")
    return { source: "api", apiBaseUrl: validateApiBaseUrl(record.apiBaseUrl) };
  if (record.source === "json" && keys === "manifestPath,source")
    return { source: "json", manifestPath: relativePath(record.manifestPath) };
  throw new Error(
    "Catalog configuration must specify either source/apiBaseUrl or source/manifestPath.",
  );
}

/** 已授权目录内的文件地址构造函数。manifest 相对配置目录，快照相对 manifest 目录。 */
export function resolveCatalogFile(parent: URL, path: string): URL {
  const result = new URL(relativePath(path), new URL(".", parent));
  if (
    result.origin !== parent.origin ||
    !result.pathname.startsWith(new URL(".", parent).pathname)
  )
    throw new Error("Catalog file must remain in its configured directory.");
  return result;
}
