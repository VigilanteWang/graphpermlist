/** 本地目录输入模块，提供源 JSON 脱敏、加载及审批 CSV 读取。 */
const { createHash } = require("node:crypto");
const { ApprovalCsvError, loadApprovalCsv } = require("./approval-csv.cjs");
const {
  UUID,
  isLabel,
  isRecord,
  requireCondition,
  readJsonInput,
  loadResourceConfig,
} = require("./extract-tools.cjs");

const COLLECTIONS = /** @type {const} */ ([
  "appRoles",
  "oauth2PermissionScopes",
  "resourceSpecificApplicationPermissions",
]);
const ROOT_KEYS = ["appId", "appDisplayName", "displayName", ...COLLECTIONS];
const FIELDS = {
  appRoles: [
    "allowedMemberTypes",
    "description",
    "displayName",
    "id",
    "isEnabled",
    "origin",
    "value",
  ],
  oauth2PermissionScopes: [
    "adminConsentDescription",
    "adminConsentDisplayName",
    "id",
    "isEnabled",
    "type",
    "userConsentDescription",
    "userConsentDisplayName",
    "value",
  ],
  resourceSpecificApplicationPermissions: [
    "description",
    "displayName",
    "id",
    "isEnabled",
    "value",
  ],
};

/**
 * permission 文件的结构断言。检查三种集合，并要求至少有一条普通 definition。
 * @param {unknown} data 从 JSON 解析得到、尚未校验的数据。
 * @param {string} appId 预期的 Resource App ID。
 * @returns {asserts data is import("@graph/contracts").PermissionsSource}
 */
function assertPermissionsSource(data, appId) {
  requireCondition(isRecord(data), "Permissions input must be a JSON object.");
  requireCondition(
    typeof appId === "string" &&
      UUID.test(appId) &&
      typeof data.appId === "string" &&
      UUID.test(data.appId) &&
      data.appId.toLowerCase() === appId.toLowerCase(),
    "Permissions input does not match the expected Resource App ID.",
  );
  // 资源信息只接受允许列表中的字段，遇到额外字段就要求先清理源文件。
  requireCondition(
    Object.keys(data).every((key) => ROOT_KEYS.includes(key)),
    "Unsupported source field; sanitize tenant metadata and credentials before importing.",
  );
  for (const key of ["appDisplayName", "displayName"]) {
    requireCondition(isLabel(data[key]), `Missing resource field: ${key}.`);
  }
  let hasOrdinaryDefinition = false;
  for (const collection of COLLECTIONS) {
    // 三个集合都要明确提供。某个类型可以没有 definition，但不能把字段缺失当成空集合。
    const items = data[collection];
    requireCondition(
      Array.isArray(items),
      `Missing permission collection: ${collection}; refusing a partial import.`,
    );
    /** @type {Set<string>} */
    const ids = new Set();
    if (collection === "oauth2PermissionScopes" && items.length > 0) {
      hasOrdinaryDefinition = true;
    }
    /** @type {readonly unknown[]} */
    const definitions = items;
    for (const [index, item] of definitions.entries()) {
      const errorLabel = `${collection}[${index}]`;
      requireCondition(isRecord(item), `${errorLabel} must be an object.`);
      requireCondition(
        Object.keys(item).every((key) => FIELDS[collection].includes(key)),
        `${errorLabel} has an unsupported field; review the schema before importing.`,
      );
      let permissionId = "";
      for (const field of FIELDS[collection]) {
        const value = item[field];
        if (field === "allowedMemberTypes") {
          // 至少要有一种可分配的成员类型，每一项都必须是已知类型。
          requireCondition(
            Array.isArray(value) &&
              value.length > 0 &&
              value.every(
                (/** @type {unknown} */ member) =>
                  member === "Application" || member === "User",
              ),
            `${errorLabel}.allowedMemberTypes must contain valid member types.`,
          );
          hasOrdinaryDefinition ||= value.includes("Application");
        } else if (field === "isEnabled") {
          requireCondition(
            typeof value === "boolean",
            `${errorLabel}.isEnabled must be a boolean.`,
          );
        } else {
          requireCondition(
            typeof value === "string" && value.length <= 8192,
            `${errorLabel}.${field} must be a bounded string.`,
          );
          if (field === "id") permissionId = value;
        }
      }
      // permission ID 必须有效；同一集合内按忽略大小写的方式检查重复。
      requireCondition(
        UUID.test(permissionId),
        `${errorLabel}.id must be a UUID.`,
      );
      requireCondition(
        isLabel(item.value) && isLabel(item.value.split(".")[0]),
        `${errorLabel}.value must be a valid permission name.`,
      );
      const normalizedId = permissionId.toLowerCase();
      requireCondition(
        !ids.has(normalizedId),
        `${collection} has a duplicate permission ID.`,
      );
      if (collection === "appRoles")
        requireCondition(
          item.origin === "Application" || item.origin === "ServicePrincipal",
          `${errorLabel}.origin is invalid.`,
        );
      if (collection === "oauth2PermissionScopes")
        requireCondition(
          item.type === "Admin" || item.type === "User",
          `${errorLabel}.type is invalid.`,
        );
      ids.add(normalizedId);
    }
  }
  requireCondition(
    hasOrdinaryDefinition,
    "Permissions input must contain at least one ordinary definition; refusing a partial import.",
  );
}

/**
 * 已通过结构校验的源数据统计。这里只计数，脱敏时无需调用。
 * @param {import("@graph/contracts").PermissionsSource} data 已校验的源数据。
 * @returns {import("./load-sources.cjs").PermissionsSourceCounts} 校验后的集合统计。
 */
function countPermissions(data) {
  /**
   * 统计一组 definition，包括全部条目和其中禁用的条目。
   * @param {readonly { isEnabled: boolean }[]} items 已校验的集合。
   */
  function count(items) {
    return {
      total: items.length,
      disabled: items.filter((item) => !item.isEnabled).length,
    };
  }
  // appRoles 可以允许 User、Application 或两者。这里只统计 allowedMemberTypes 包含 Application 的项。
  return {
    appRoles: count(data.appRoles),
    oauth2PermissionScopes: count(data.oauth2PermissionScopes),
    resourceSpecificApplicationPermissions: count(
      data.resourceSpecificApplicationPermissions,
    ),
    applicationPermissions: data.appRoles.filter((item) =>
      item.allowedMemberTypes.includes("Application"),
    ).length,
  };
}

/**
 * 配置所指定的单份脱敏源。先核对原始字节摘要，再解析和校验 App ID 及 permission 字段。
 * @param {string} sourcePath 本地源文件路径。
 * @param {string} appId 预期的 Resource App ID。
 * @param {string} expectedHash 清单登记的 SHA-256。
 * @param {string} fileName 清单登记的源文件名。
 */
async function loadFile(sourcePath, appId, expectedHash, fileName) {
  const { bytes, parse } = await readJsonInput(sourcePath, "permissions input");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  requireCondition(
    sha256 === expectedHash.toLowerCase(),
    "Permissions input SHA256 mismatch; check the approved source digest.",
  );
  const data = parse();
  assertPermissionsSource(data, appId);
  return {
    data: { ...data, appId: data.appId.toLowerCase() },
    sourcePath,
    fileName,
    sha256,
    counts: countPermissions(data),
  };
}

/**
 * 目录输入加载函数，返回清单中全部已校验的源。
 * @param {{ configPath?: string }} [options] 可选的清单路径设置。
 * @returns {Promise<import("./load-sources.cjs").ConfiguredPermissionsSource[]>} 按清单顺序返回的源。
 */
async function loadPermissionsSources({
  configPath = process.env.PERMISSIONS_CONFIG,
} = {}) {
  const entries = await loadResourceConfig(configPath || undefined);
  const inputs = [];
  for (const {
    appId,
    sourcePath,
    fileName,
    sha256,
    displayName,
    classification,
  } of entries) {
    const input = await loadFile(sourcePath, appId, sha256, fileName);
    inputs.push({ ...input, displayName, classification });
  }
  return inputs;
}

/**
 * permission 源的脱敏函数。将原始导出的 resource 和每条 definition 投影到公开字段白名单，再校验结果。
 * @param {unknown} data 从本地原始导出解析得到的对象。
 * @param {string} appId 预期的公开 Resource App ID。
 * @returns {import("@graph/contracts").PermissionsSource} 可保存为源文件的 permission 数据。允许字段中的文本需要人工确认。
 */
function sanitizePermissionsData(data, appId) {
  /**
   * 对象的字段投影函数，只复制白名单中的自有字段。
   * @param {unknown} value 原始对象。
   * @param {readonly string[]} fields 允许复制的字段。
   */
  function pick(value, fields) {
    requireCondition(
      isRecord(value),
      "Expected an object in the permissions export.",
    );
    return Object.fromEntries(
      fields
        .filter((key) => Object.hasOwn(value, key))
        .map((key) => [key, value[key]]),
    );
  }
  const output = pick(data, ROOT_KEYS);
  for (const collection of COLLECTIONS) {
    const items = output[collection];
    requireCondition(
      Array.isArray(items),
      "Permissions export must include all three collections.",
    );
    /** @type {readonly unknown[]} */
    const definitions = items;
    output[collection] = definitions.map((entry) =>
      pick(entry, FIELDS[collection]),
    );
  }
  assertPermissionsSource(output, appId);
  return output;
}

module.exports = {
  ApprovalCsvError,
  loadApprovalCsv,
  loadPermissionsSources,
  sanitizePermissionsData,
};
