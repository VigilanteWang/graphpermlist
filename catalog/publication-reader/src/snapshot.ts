/** 读取版本化目录快照，核对文件字节、resource 和导航引用。 */
import {
  ALL_PERMISSIONS_CATEGORY,
  type CatalogJsonManifest,
  type CatalogJsonSnapshot,
} from "@graph/contracts";
import { validateDefinition } from "./permission-definition.js";
import {
  CATEGORY,
  SHA256,
  UUID,
  array,
  decode,
  expect,
  label,
  officialText,
  parseDocument,
  pattern,
  record,
} from "./validation-common.js";

/** 目录快照的读取上限，单位为字节。 */
export const JSON_SNAPSHOT_MAX_BYTES = 16 * 1024 * 1024;

const MAX_RESOURCES = 32;
const MAX_CATEGORIES_PER_RESOURCE = 256;
const MAX_FAMILIES_PER_RESOURCE = 2048;
const MAX_DEFINITIONS = 20_000;
const LOGICAL_FILENAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,122}\.json$/;
const CLASSIFICATION_VERSION = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;

/** 检查 ISO UTC 时间格式和日期。例如 2 月 30 日可能被 Date 转成 3 月，校验会拒绝这种输入。 */
export function isIsoUtcTimestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
  )
    return false;
  const instant = new Date(value);
  return (
    Number.isFinite(instant.valueOf()) &&
    instant.toISOString() ===
      (value.length === 20 ? value.replace("Z", ".000Z") : value)
  );
}

/** resource 来源的校验函数，核对原始文件名、摘要、分类版本和排除数量。 */
function validateSource(value: unknown): void {
  const source = record(value, [
    "fileName",
    "sha256",
    "classificationVersion",
    "excludedRscCount",
  ]);
  pattern(source.fileName, LOGICAL_FILENAME);
  pattern(source.sha256, SHA256);
  pattern(source.classificationVersion, CLASSIFICATION_VERSION);
  expect(
    typeof source.excludedRscCount === "number" &&
      Number.isSafeInteger(source.excludedRscCount) &&
      source.excludedRscCount >= 0,
    "Invalid excluded RSC count.",
  );
}

/** 单个 resource 的结构断言，对定义应用快照剩余的记录预算。 */
function validateResource(
  value: unknown,
  resourceIds: Set<string>,
  remainingDefinitions: number,
): asserts value is CatalogJsonSnapshot["resources"][number] {
  const resource = record(value, [
    "resourceId",
    "displayName",
    "categories",
    "families",
    "definitions",
    "browseMode",
    "source",
    "classificationHash",
  ]);
  const id = pattern(resource.resourceId, UUID);
  expect(!resourceIds.has(id), "Duplicate resource App ID.");
  resourceIds.add(id);
  label(resource.displayName);
  expect(
    resource.browseMode === "category" || resource.browseMode === "family",
    "Invalid resource browse mode.",
  );
  pattern(resource.classificationHash, SHA256);
  validateSource(resource.source);

  const families = new Map<string, Set<string>>();
  for (const value of array(resource.categories, MAX_CATEGORIES_PER_RESOURCE)) {
    const category = record(value, ["category", "displayName", "description"]);
    const key = pattern(category.category, CATEGORY);
    expect(!families.has(key), "Duplicate category identifier.");
    label(category.displayName);
    officialText(category.description);
    families.set(key, new Set());
  }
  // family 浏览复用内部 category；category 浏览的配置不能占用这个保留标识。
  expect(
    resource.browseMode === "family"
      ? families.size === 1 && families.has(ALL_PERMISSIONS_CATEGORY)
      : !families.has(ALL_PERMISSIONS_CATEGORY),
    "Categories do not match the resource browse mode.",
  );
  for (const value of array(resource.families, MAX_FAMILIES_PER_RESOURCE)) {
    const family = record(value, ["category", "family"]);
    const names = families.get(pattern(family.category, CATEGORY));
    const name = label(family.family);
    expect(
      names && !names.has(name),
      "Duplicate family or unknown category reference.",
    );
    names.add(name);
  }

  const identities = new Set<string>();
  const locations = new Map<string, string>();
  // 同名可以有多条定义。用类型和 GUID 识别重复定义，用 value 核对它们是否出现在同一个位置。
  const definitions = array(resource.definitions, remainingDefinitions);
  expect(
    definitions.length > 0,
    "A resource must contain an ordinary permission definition.",
  );
  for (const definition of definitions)
    validateDefinition(definition, families, identities, locations);
}

/** 读取清单指定的快照。先按文件字节核对 SHA-256，再检查版本、字段和引用，全部通过才返回目录数据。 */
export async function readJsonSnapshot(
  bytes: Uint8Array,
  manifest: CatalogJsonManifest,
): Promise<CatalogJsonSnapshot> {
  const text = decode(bytes, JSON_SNAPSHOT_MAX_BYTES);
  // 解码只用于识别 UTF-8 和 HTML；摘要始终对应传入的原始字节。
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  expect(
    sha256 === manifest.artifactSha256,
    "Catalog snapshot SHA-256 does not match the manifest.",
  );
  const snapshot = parseDocument(text, [
    "schemaVersion",
    "version",
    "generatedAt",
    "resources",
  ]);
  expect(
    snapshot.schemaVersion === manifest.schemaVersion,
    "Catalog snapshot schema does not match the manifest.",
  );
  const { version, generatedAt } = snapshot;
  expect(
    version === manifest.version,
    "Catalog snapshot version does not match the manifest.",
  );
  expect(
    isIsoUtcTimestamp(generatedAt),
    "Catalog generation timestamp must be ISO UTC.",
  );

  const resourceIds = new Set<string>();
  let remaining = MAX_DEFINITIONS;
  // 上限约束的是整个文件。校验完一个 resource 后，扣掉它已使用的条数。
  const resources = array(snapshot.resources, MAX_RESOURCES);
  expect(
    resources.length > 0,
    "The catalog must contain at least one resource.",
  );
  // 每个 resource 完整校验后才进入有类型的结果，保留原字段和排列顺序。
  const validatedResources = resources.map((resource) => {
    validateResource(resource, resourceIds, remaining);
    remaining -= resource.definitions.length;
    return resource;
  });
  return {
    schemaVersion: snapshot.schemaVersion,
    version,
    generatedAt,
    resources: validatedResources,
  };
}
