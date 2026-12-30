/** 把网站和 SPFx 的目录查询转换成 HTTP GET 请求，并把 API 响应交给共享界面。 */
import type {
  CatalogApiErrorBody,
  CatalogClient,
  CatalogQueryMetadata,
  PermissionQueryOptions,
} from "@graph/contracts";

import {
  readResources,
  readCategories,
  readFamilies,
  readPermissions,
  readDetail,
} from "./response-validation.js";

/** 目录 API 请求失败时抛出的错误，保留 HTTP 状态码和服务端给出的错误正文。 */
export class CatalogApiError extends Error {
  /** 用 API 的错误正文创建 Error。多个校验错误合并成一条可显示的消息。 */
  constructor(
    public readonly status: number,
    public readonly body: CatalogApiErrorBody,
  ) {
    super(Array.isArray(body.message) ? body.message.join("; ") : body.message);
    this.name = "CatalogApiError";
  }
}

/** 通过路由校验的独立副本。命中时按对应路由读取，保留成功时确定的过期时间。 */
interface CacheEntry {
  value: CatalogQueryMetadata;
  expiresAt: number;
}

/** 同键并发请求的顺序记录。即使新结果已被淘汰，也能辨别迟到的旧响应。 */
interface RequestOrder {
  active: number;
  issued: number;
  lastSuccess: number;
}

const ttlMs = 5 * 60 * 1000;
const capacity = 32;

/**
 * 创建只读目录客户端。所有查询使用同一个 API 基址，发送请求时省略浏览器凭据。
 * @param baseUrl - 包含 /api/v1 的 API 基址。
 * @param fetcher - 发起请求的函数，默认是浏览器的 fetch。
 * @returns 可取消请求的只读客户端。
 */
export function createApiCatalogClient(
  baseUrl: string,
  fetcher: typeof fetch = globalThis.fetch,
): CatalogClient {
  // 去掉末尾斜杠，避免拼接路径时出现重复分隔符。
  const base = baseUrl.replace(/\/+$/, "");
  // 只在这个 client 里复用已完成的查询。Map 从最久未访问排到最近访问。
  const cache = new Map<string, CacheEntry>();
  const pending = new Map<string, RequestOrder>();

  /** 目录读取入口。缓存键使用等价的默认值，实际 GET 仍发送调用方提供的参数。 */
  async function get<T extends CatalogQueryMetadata>(
    path: string,
    read: (value: unknown) => T,
    query?: PermissionQueryOptions,
    signal?: AbortSignal,
  ): Promise<T> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      // 例如 adminConsentRequired=false 表示只查无需 admin consent 的定义，必须随请求发送。
      if (value !== undefined) params.set(key, String(value));
    }
    const url = `${base}${path}${params.size ? `?${params}` : ""}`;
    signal?.throwIfAborted();
    // 仅归一化这两个默认值。显式的 adminConsentRequired=false 有独立含义。
    if (query?.q === "") params.delete("q");
    if (query?.showDisabled === false) params.delete("showDisabled");
    params.sort();
    const key = `${base}${path}?${params}`;
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      if (hit.expiresAt > Date.now()) {
        cache.set(key, hit);
        // 外部调用方可以修改任意嵌套字段，因此每次只交付独立副本。
        return read(structuredClone(hit.value));
      }
    }

    // 并发未命中各用自己的 signal 和请求，只共享顺序信息。
    const order = pending.get(key) ?? { active: 0, issued: 0, lastSuccess: 0 };
    pending.set(key, order);
    order.active++;
    const sequence = ++order.issued;
    try {
      const raw = await request(url, signal);
      // 即使传输层忽略取消，迟到的正文也不能参与校验和缓存。
      signal?.throwIfAborted();
      const result = read(raw);
      if (result.dataState === "ready" && sequence > order.lastSuccess) {
        order.lastSuccess = sequence;
        const now = Date.now();
        // 过期项先释放，避免它们挤掉仍然有效的查询。
        for (const [id, entry] of cache) {
          if (entry.expiresAt <= now) cache.delete(id);
        }
        cache.delete(key);
        cache.set(key, {
          value: structuredClone(result),
          expiresAt: now + ttlMs,
        });
        if (cache.size > capacity) {
          const oldest = cache.keys().next();
          if (!oldest.done) cache.delete(oldest.value);
        }
      }
      return result;
    } finally {
      if (--order.active === 0) pending.delete(key);
    }
  }

  /** 单次 HTTP 请求。保留服务端错误和取消原因，成功正文交给对应路由校验。 */
  async function request(url: string, signal?: AbortSignal): Promise<unknown> {
    const response = await fetcher(url, { signal, credentials: "omit" });
    if (!response.ok) {
      // 错误正文可能不是 JSON；解析失败时仍构造可显示的错误。
      let raw: unknown;
      try {
        raw = await response.json();
      } catch {
        raw = undefined;
      }
      const message =
        raw !== null && typeof raw === "object" && "message" in raw
          ? raw.message
          : undefined;
      let errorMessage: string | string[] =
        response.statusText || "Catalog request failed";
      if (typeof message === "string" && message.length > 0)
        errorMessage = message;
      else if (
        Array.isArray(message) &&
        message.length > 0 &&
        message.every((item: unknown) => typeof item === "string")
      )
        errorMessage = message;
      const body: CatalogApiErrorBody = {
        statusCode: response.status,
        message: errorMessage,
      };
      if (
        raw !== null &&
        typeof raw === "object" &&
        "error" in raw &&
        typeof raw.error === "string"
      )
        body.error = raw.error;
      throw new CatalogApiError(response.status, body);
    }
    let raw: unknown;
    try {
      raw = await response.json();
    } catch (error) {
      if (
        signal?.aborted ||
        (error instanceof Error && error.name === "AbortError")
      )
        throw error;
      throw new Error("Invalid catalog API response.");
    }
    return raw;
  }
  /** resource URL 路径的构造函数，对标识编码以避免特殊字符改变路径结构。 */
  const resourcePath = (id: string): string =>
    `/resources/${encodeURIComponent(id)}`;
  return {
    resources: (signal) => get("/resources", readResources, undefined, signal),
    categories: (id, query, signal) =>
      get(`${resourcePath(id)}/categories`, readCategories, query, signal),
    families: (id, category, signal) =>
      get(`${resourcePath(id)}/families`, readFamilies, { category }, signal),
    permissions: (id, query, signal) =>
      get(`${resourcePath(id)}/permissions`, readPermissions, query, signal),
    detail: (id, value, query, signal) =>
      get(
        `${resourcePath(id)}/permissions/${encodeURIComponent(value)}`,
        readDetail,
        query,
        signal,
      ),
  };
}
