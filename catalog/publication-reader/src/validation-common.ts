/** 发布物读取共用的解码、JSON 结构校验和错误类型。 */
import type { CatalogJsonError, CatalogJsonErrorCode } from "@graph/contracts";

/** JSON 发布工具及读取端唯一支持的 schema 版本。 */
export const JSON_SCHEMA_VERSION = 6;

const MAX_IDENTIFIER = 256;
const MAX_OFFICIAL_TEXT = 8192;
/** 标准化 GUID 使用的小写十六进制格式。 */
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** 发布物摘要使用的小写 SHA-256 十六进制格式。 */
export const SHA256 = /^[0-9a-f]{64}$/;

/** category 标识的格式，供导航和 permission definition 共用。 */
export const CATEGORY = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** JSON 目录的可识别错误；code 区分读取、校验和查询失败，消息不回显文件内容。 */
export class JsonCatalogError extends Error implements CatalogJsonError {
  /** JSON 错误的构造函数，接收稳定分类和可展示的英文说明。 */
  constructor(
    readonly code: CatalogJsonErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "JsonCatalogError";
  }
}

/** JSON schema 的断言函数；条件不成立时报告固定说明，避免输出未经校验的值。 */
export function expect(
  condition: unknown,
  description: string,
): asserts condition {
  if (!condition) throw new JsonCatalogError("invalid-snapshot", description);
}

/** 发布文件的 UTF-8 解码函数，拒绝过大文件、无效编码和伪装为成功响应的 HTML。 */
export function decode(bytes: Uint8Array, maxBytes: number): string {
  expect(bytes.byteLength <= maxBytes, "Catalog file exceeds the byte limit.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new JsonCatalogError(
      "invalid-snapshot",
      "Catalog file is not valid UTF-8.",
    );
  }
  if (text.trimStart().startsWith("<")) {
    throw new JsonCatalogError(
      "load-failed",
      "Catalog file returned HTML instead of JSON.",
    );
  }
  return text;
}

/** 发布文件的顶层解析函数，只接受当前 schema 和对应的字段。 */
export function parseDocument(
  text: string,
  fields: readonly string[],
): Record<string, unknown> & { schemaVersion: typeof JSON_SCHEMA_VERSION } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new JsonCatalogError(
      "invalid-snapshot",
      "Catalog file is not valid JSON.",
    );
  }
  const schema =
    value && typeof value === "object" && "schemaVersion" in value
      ? value.schemaVersion
      : undefined;
  if (Number.isInteger(schema) && schema !== JSON_SCHEMA_VERSION) {
    throw new JsonCatalogError(
      "unsupported-schema",
      "Catalog schema version is not supported.",
    );
  }
  const document = record(value, fields);
  expect(schema === JSON_SCHEMA_VERSION, "Invalid catalog schema version.");
  return { ...document, schemaVersion: schema };
}

/** JSON 对象的字段校验函数；每一层只允许契约列出的自有字段。 */
export function record(
  value: unknown,
  fields: readonly string[],
): Record<string, unknown> {
  expect(
    value !== null && typeof value === "object" && !Array.isArray(value),
    "Expected a catalog object.",
  );
  expect(
    Object.keys(value).length === fields.length &&
      fields.every((field) =>
        Object.prototype.hasOwnProperty.call(value, field),
      ),
    "Catalog object has missing or unsupported fields.",
  );
  return value as Record<string, unknown>;
}

/** JSON 数组的校验函数，在继续访问元素前限制集合大小。 */
export function array(value: unknown, maxLength: number): unknown[] {
  expect(
    Array.isArray(value) && value.length <= maxLength,
    "Invalid catalog collection or record limit exceeded.",
  );
  return value;
}

/** 官方文案的校验函数，允许空文案与换行，限制单个字段长度。 */
export function officialText(value: unknown): string {
  expect(
    typeof value === "string" && value.length <= MAX_OFFICIAL_TEXT,
    "Invalid official text field.",
  );
  return value;
}

/** value、family 等名称的校验函数，允许英文标签中的空格，拒绝空名称或控制字符。 */
export function label(value: unknown): string {
  expect(
    typeof value === "string" &&
      value.length <= MAX_IDENTIFIER &&
      value.trim() &&
      !/[\u0000-\u001f\u007f]/.test(value),
    "Invalid catalog name.",
  );
  return value;
}

/** 版本、GUID 和摘要等字段的校验函数，要求值符合相应的完整格式。 */
export function pattern(value: unknown, regex: RegExp): string {
  expect(
    typeof value === "string" && regex.test(value),
    "Invalid catalog identifier or digest.",
  );
  return value;
}
