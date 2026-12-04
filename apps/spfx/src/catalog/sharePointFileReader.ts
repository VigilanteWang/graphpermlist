/** SPHttpClient 的只读文件适配器，保留响应流供 JSON client 做逐段字节限制。 */
import { SPHttpClient } from "@microsoft/sp-http";
import type { SharePointFileReader } from "./SharePointCatalogHost";

/** 创建当前 Web Part 的读取入口，身份由 SharePoint 宿主提供，不允许重定向或跨源文件。 */
export function createSharePointFileReader(
  client: SPHttpClient,
  webUrl: string,
): SharePointFileReader {
  const origin = new URL(webUrl).origin;
  return async (url, signal) => {
    if (new URL(url).origin !== origin)
      throw new Error("Catalog files must use the SharePoint origin.");
    if (signal.aborted)
      throw new DOMException("Catalog request was aborted.", "AbortError");
    const response = await client.get(url, SPHttpClient.configurations.v1, {
      signal,
      webUrl,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "OData-Version": "" },
    });
    // SPFx 1.24.1 的运行时有 body getter，但公开类型将其标为 alpha。
    // 仅对真实流做能力检查；不访问 protected nativeResponse，也不缓冲无界正文。
    const body = "body" in response ? response.body : undefined;
    const stream =
      typeof ReadableStream !== "undefined" && body instanceof ReadableStream
        ? (body as ReadableStream<Uint8Array>)
        : undefined;
    if (signal.aborted || response.url !== url) {
      stream?.cancel().catch(() => undefined);
      if (signal.aborted)
        throw new DOMException("Catalog request was aborted.", "AbortError");
      throw new Error("Catalog file redirects are not allowed.");
    }
    // 错误状态无需正文，保留 401/403/404 分类；成功响应缺流时明确失败。
    if (response.status === 200 && !stream)
      throw new Error(
        "This SharePoint host does not support streaming catalog files.",
      );
    return new Response(stream ?? null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
