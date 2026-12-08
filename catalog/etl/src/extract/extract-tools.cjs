/** 读取本地 resource 清单，校验源文件标识、摘要和可选的 category 分类规则。 */
const { resolve, dirname } = require("node:path");
const { readFile } = require("node:fs/promises");

const DEFAULT_CONFIG = resolve(
  __dirname,
  "../../../../data/commercial/catalog-resources.json",
);
const GRAPH_APP_ID = "00000003-0000-0000-c000-000000000000";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGEST = /^[a-f0-9]{64}$/i;
const FILE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,122}\.json$/;

/**
 * 校验数据和配置的断言。消息只包含字段名称和固定说明。
 * @param {unknown} condition 要检查的条件。
 * @param {string} message 校验失败时的说明。
 * @returns {asserts condition}
 */
function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

/**
 * 可显示的目录名称或标识。限制长度，并拒绝控制字符和空值。
 * @param {unknown} value 待校验的值。
 * @returns {value is string}
 */
function isLabel(value) {
  return (
    typeof value === "string" &&
    value.length <= 256 &&
    value.trim().length > 0 &&
    !/[\x00-\x1f\x7f]/.test(value)
  );
}

/**
 * JSON 对象的形状检查。字段类型仍需由调用方校验。
 * @param {unknown} value 待检查的值。
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * 配置对象校验。已提供的字段必须在允许列表中，必填字段由调用方检查。
 * @param {unknown} value 待校验的配置。
 * @param {readonly string[]} fields 允许出现的字段。
 * @param {string} message 校验失败时的说明。
 * @returns {asserts value is Record<string, unknown>}
 */
function allowedFields(value, fields, message) {
  requireCondition(
    isRecord(value) && Object.keys(value).every((key) => fields.includes(key)),
    message,
  );
}

/**
 * 可选分类规则的校验函数。每个 family 或完整 value 在各自的查找表中只能出现一次。
 * @param {unknown} classification 待校验的分类配置。
 * @param {string} appId resource 的小写 App ID。
 * @returns {asserts classification is import("@graph/contracts").CatalogClassification | undefined}
 */
function validateClassification(classification, appId) {
  if (classification === undefined) return;
  allowedFields(
    classification,
    ["mode", "version", "categories", "exactMatches"],
    "Invalid resource classification.",
  );
  const { mode, version, categories, exactMatches = [] } = classification;
  if (mode === "graph") {
    requireCondition(
      appId === GRAPH_APP_ID && Object.keys(classification).length === 1,
      "Built-in Graph classification requires the Microsoft Graph resource App ID.",
    );
    return;
  }
  requireCondition(
    mode === "custom-categories" &&
      typeof version === "string" &&
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(version) &&
      Array.isArray(categories) &&
      categories.length > 0 &&
      categories.length < 256 &&
      Array.isArray(exactMatches),
    "Invalid category classification rules.",
  );
  const usedCategories = new Set(["uncategorized", "all-permissions"]);
  // 没有 family 规则的 category，需要至少一条完整 value 特例指向它。
  const categoriesNeedingExactMatch = new Set();
  /** @type {Set<string>} */
  const usedFamilies = new Set();
  /** @type {readonly unknown[]} */
  const categoryEntries = categories;
  for (const entry of categoryEntries) {
    allowedFields(
      entry,
      ["category", "displayName", "description", "families"],
      "Invalid category configuration.",
    );
    const { category, displayName, description, families } = entry;
    requireCondition(
      typeof category === "string" &&
        /^[a-z0-9][a-z0-9-]{0,79}$/.test(category) &&
        !usedCategories.has(category) &&
        isLabel(displayName) &&
        typeof description === "string" &&
        description.length <= 8192 &&
        (families === undefined || Array.isArray(families)),
      "Invalid or duplicate category configuration.",
    );
    usedCategories.add(category);
    /** @type {readonly unknown[]} */
    const familyNames = families ?? [];
    if (!familyNames.length) categoriesNeedingExactMatch.add(category);
    for (const family of familyNames) {
      requireCondition(
        isLabel(family) && !usedFamilies.has(family),
        "Invalid or duplicate family classification.",
      );
      usedFamilies.add(family);
    }
  }
  /** @type {Set<string>} */
  const matchedValues = new Set();
  /** @type {readonly unknown[]} */
  const matches = exactMatches;
  for (const match of matches) {
    allowedFields(
      match,
      ["value", "category", "family"],
      "Invalid exact permission classification.",
    );
    const { value, category, family } = match;
    requireCondition(
      isLabel(value) &&
        !matchedValues.has(value) &&
        typeof category === "string" &&
        category !== "all-permissions" &&
        usedCategories.has(category) &&
        (family === undefined || isLabel(family)),
      "Invalid or duplicate exact permission classification.",
    );
    matchedValues.add(value);
    categoriesNeedingExactMatch.delete(category);
  }
  // 仍在集合里的 category 没有任何规则可将 permission 归入其中。
  requireCondition(
    !categoriesNeedingExactMatch.size,
    "Category configuration requires a family or an exact permission match.",
  );
}

/**
 * 文件 JSON 读取函数。拒绝损坏的 UTF-8，错误说明不回显本机路径或文件片段。
 * @param {string} file 要读取的文件路径。
 * @param {string} label 错误消息中用于区分文件用途的名称。
 */
async function readJsonInput(file, label) {
  /** @type {Buffer} */
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    throw new Error(
      `Cannot read ${label}. Check the configured sanitized JSON file and file access.`,
      { cause: error },
    );
  }
  /**
   * 将已读取的原始字节解码为 JSON，供调用方先校验摘要再解析。
   * @returns {unknown} 解析完成但尚未校验结构的数据。
   */
  function parse() {
    try {
      return JSON.parse(
        new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
          bytes,
        ),
      );
    } catch {
      throw new Error(`Invalid JSON or UTF-8 in ${label}.`);
    }
  }
  return { bytes, parse };
}

/** resource 清单的加载函数。源文件名相对于清单目录，以 App ID 和文件名识别重复条目。 */
async function loadResourceConfig(path = DEFAULT_CONFIG) {
  const configPath = resolve(path);
  const { parse } = await readJsonInput(configPath, "resource configuration");
  const config = parse();
  allowedFields(config, ["resources"], "Invalid resource configuration.");
  const { resources } = config;
  requireCondition(
    Array.isArray(resources) && resources.length > 0 && resources.length <= 32,
    "Resource configuration requires 1-32 resources.",
  );
  /** @type {Set<string>} */
  const ids = new Set();
  /** @type {Set<string>} */
  const files = new Set();
  /** @type {readonly unknown[]} */
  const resourceEntries = resources;
  return resourceEntries.map((entry) => {
    allowedFields(
      entry,
      ["appId", "fileName", "sha256", "displayName", "classification"],
      "Invalid configured resource.",
    );
    const {
      appId,
      fileName,
      sha256,
      displayName,
      classification: rules,
    } = entry;
    // 旧清单的 categories 使用同一套 family 规则，统一模式后再校验和建模。
    const classification =
      isRecord(rules) && rules.mode === "categories"
        ? { ...rules, mode: "custom-categories" }
        : rules;
    requireCondition(
      typeof appId === "string" && UUID.test(appId),
      "Configured resource App ID must be a UUID.",
    );
    requireCondition(
      typeof fileName === "string" && FILE_NAME.test(fileName),
      "Configured source must be a local JSON filename.",
    );
    requireCondition(
      typeof sha256 === "string" && DIGEST.test(sha256),
      "Configured SHA256 must be a 64-character hex digest.",
    );
    requireCondition(
      displayName === undefined || isLabel(displayName),
      "Invalid configured resource display name.",
    );
    const id = appId.toLowerCase();
    requireCondition(
      !ids.has(id) && !files.has(fileName.toLowerCase()),
      "Duplicate resource App ID or source filename.",
    );
    ids.add(id);
    files.add(fileName.toLowerCase());
    validateClassification(classification, id);
    return {
      appId: id,
      fileName,
      sha256,
      ...(displayName === undefined ? {} : { displayName }),
      ...(classification === undefined ? {} : { classification }),
      sourcePath: resolve(dirname(configPath), fileName),
    };
  });
}

module.exports = {
  GRAPH_APP_ID,
  UUID,
  isLabel,
  isRecord,
  requireCondition,
  readJsonInput,
  loadResourceConfig,
};
