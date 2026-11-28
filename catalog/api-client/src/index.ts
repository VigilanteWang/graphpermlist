/** 把网站和 SPFx 的目录查询转换成 HTTP GET 请求，并把 API 响应交给共享界面。 */
import type {
  CatalogApiCategoryListResponse,
  CatalogApiErrorBody,
  CatalogApiFamilyListResponse,
  CatalogApiPermissionDetailResponse,
  CatalogApiPermissionListResponse,
  CatalogApiResourceListResponse,
  CatalogClient,
  PermissionQueryOptions
} from '@graph/contracts';

/** 目录 API 请求失败时抛出的错误，保留 HTTP 状态码和服务端给出的错误正文。 */
export class CatalogApiError extends Error {
  /** 用 API 的错误正文创建 Error。多个校验错误合并成一条可显示的消息。 */
  constructor(public readonly status: number, public readonly body: CatalogApiErrorBody) {
    super(Array.isArray(body.message) ? body.message.join('; ') : body.message);
    this.name = 'CatalogApiError';
  }
}

// 保留旧入口的类型导出，已有前端无需同步修改调用方式。
export type { CatalogClient } from '@graph/contracts';

/**
 * 创建只读目录客户端。所有查询使用同一个 API 基址，发送请求时省略浏览器凭据。
 * @param baseUrl - 包含 /api/v1 的 API 基址。
 * @param fetcher - 发起请求的函数，默认是浏览器的 fetch。
 * @returns 可取消请求的只读客户端。
 */
export function createApiCatalogClient(baseUrl: string, fetcher: typeof fetch = globalThis.fetch): CatalogClient {
  // 去掉末尾斜杠，避免拼接路径时出现重复分隔符。
  const base = baseUrl.replace(/\/+$/, '');
  /** 将查询路径与筛选条件组装成请求 URL，保留显式的空字符串和 false。 */
  function requestUrl(path: string, query?: PermissionQueryOptions): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      // 例如 adminConsentRequired=false 表示只查无需 admin consent 的定义，必须随请求发送。
      if (value !== undefined) params.set(key, String(value));
    }
    return `${base}${path}${params.size ? `?${params}` : ''}`;
  }
  /** 执行一次 GET 查询。成功时读 JSON，HTTP 失败时保留原状态和消息。 */
  async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
    const response = await fetcher(url, { signal, credentials: 'omit' });
    if (!response.ok) {
      // 错误正文可能不是 JSON；解析失败时仍构造可显示的错误。
      let raw: unknown;
      try { raw = await response.json(); } catch { raw = undefined; }
      const candidate = raw && typeof raw === 'object' ? raw as Partial<CatalogApiErrorBody> : undefined;
      const message = candidate?.message;
      const validMessage = typeof message === 'string' && message.length > 0 ||
        Array.isArray(message) && message.length > 0 && message.every(item => typeof item === 'string');
      const body: CatalogApiErrorBody = { statusCode: response.status,
        message: validMessage ? message as string | string[] : response.statusText || 'Catalog request failed' };
      if (typeof candidate?.error === 'string') body.error = candidate.error;
      throw new CatalogApiError(response.status, body);
    }
    return response.json() as Promise<T>;
  }
  /** resource URL 路径的构造函数，对标识编码以避免特殊字符改变路径结构。 */
  const resourcePath = (id: string): string => `/resources/${encodeURIComponent(id)}`;
  /** 读取 family 配对。旧 Nest API 明确报告该路由缺失时，才从包括禁用项的列表补读。 */
  async function families(id: string, category?: string, signal?: AbortSignal): Promise<CatalogApiFamilyListResponse> {
    const path = resourcePath(id);
    const url = requestUrl(`${path}/families`, { category });
    try {
      return await get<CatalogApiFamilyListResponse>(url, signal);
    } catch (error) {
      if (!(error instanceof CatalogApiError) || error.status !== 404 || error.body.error !== 'Not Found') throw error;
      const { pathname, search } = new URL(url, globalThis.location?.href ?? 'http://localhost/');
      // 旧服务的 Nest 路由错误包含原请求路径。Resource not found 等其他 404 继续向调用方返回。
      if (error.body.message !== `Cannot GET ${pathname}${search}`) throw error;
      signal?.throwIfAborted();
      const { dataState, source, items } = await get<CatalogApiPermissionListResponse>(
        requestUrl(`${path}/permissions`, { category, showDisabled: true }), signal
      );
      signal?.throwIfAborted();
      const pairs = new Map(items.map(({ category, family }) => [JSON.stringify([category, family]), { category, family }]));
      return { dataState, source, items: [...pairs.values()] };
    }
  }
  return {
    resources: signal => get<CatalogApiResourceListResponse>(requestUrl('/resources'), signal),
    categories: (id, query, signal) =>
      get<CatalogApiCategoryListResponse>(requestUrl(`${resourcePath(id)}/categories`, query), signal),
    families,
    permissions: (id, query, signal) =>
      get<CatalogApiPermissionListResponse>(requestUrl(`${resourcePath(id)}/permissions`, query), signal),
    detail: (id, value, query, signal) =>
      get<CatalogApiPermissionDetailResponse>(
        requestUrl(`${resourcePath(id)}/permissions/${encodeURIComponent(value)}`, query), signal
      )
  };
}

/** HTTP client 工厂的兼容别名，供使用原名称的调用方继续使用。 */
export const createCatalogClient = createApiCatalogClient;
