/** 读取本地审批 CSV 并校验文件结构，供目录 Transform 匹配。 */
const { isUtf8 } = require("node:buffer");
const { readFile } = require("node:fs/promises");
const { CsvError, parse } = require("csv-parse/sync");
const { isRecord } = require("./extract-tools.cjs");

const HEADER = [
  "permValue",
  "permLevel",
  "dpApproval",
  "securityApproval",
  "ownerApproval",
  "deprecated",
];

const COLUMN_MAP = "PERMISSIONS_APPROVALS_COLUMN_MAP";

/** 审批文件的读取或结构错误。消息可以直接显示给 CLI 使用者。 */
class ApprovalCsvError extends Error {}

/**
 * 校验 parser 返回的一条记录，确保其中的单元格都是字符串。
 * @param {unknown} value parser 返回的一行。
 * @returns {string[]}
 */
function readRecord(value) {
  if (
    !Array.isArray(value) ||
    !value.every((/** @type {unknown} */ field) => typeof field === "string")
  ) {
    throw new ApprovalCsvError("Invalid approval CSV record.");
  }
  return value;
}

/**
 * 解析列名映射，按六个标准字段的顺序返回要匹配的 CSV 表头。
 * @param {string | undefined} rawMap 可选的 JSON 映射，键为标准字段名，值为 CSV 表头名。
 * `loadApprovalCsv()` 默认从环境变量 `PERMISSIONS_APPROVALS_COLUMN_MAP` 读取并传入此参数。
 * @returns {string[]}
 */
function readColumnNames(rawMap) {
  if (rawMap === undefined) return HEADER;

  /** @type {unknown} */
  let aliases;
  try {
    aliases = JSON.parse(rawMap);
  } catch {
    throw new ApprovalCsvError(`Invalid ${COLUMN_MAP}. Use valid JSON.`);
  }
  if (!isRecord(aliases)) {
    throw new ApprovalCsvError(
      `Invalid ${COLUMN_MAP}. Use a JSON object mapping standard column names to CSV headers.`,
    );
  }

  const names = new Map(HEADER.map((field) => [field, field]));
  // 例如 aliases 为 { permValue: "Permission", permLevel: "Type" }。
  // Object.entries(aliases) 得到 [["permValue", "Permission"], ["permLevel", "Type"]]。
  // 数组的 .entries() 依次提供 [0, ["permValue", "Permission"]] 和 [1, ["permLevel", "Type"]]。
  // 循环拆出索引、标准列名和 CSV 表头，报错用 index + 1 标出第几项。
  for (const [index, [field, source]] of Object.entries(aliases).entries()) {
    if (!names.has(field)) {
      throw new ApprovalCsvError(
        `Unknown field in ${COLUMN_MAP} entry ${index + 1}. Use one of: ${HEADER.join(", ")}.`,
      );
    }
    if (typeof source !== "string" || source.trim() === "") {
      throw new ApprovalCsvError(
        `Invalid ${COLUMN_MAP} value for "${field}". Use a non-blank CSV header string.`,
      );
    }
    // 匹配时保留引号内的空白。只有用来判断空字符串时才移除两端空白。
    names.set(field, source);
  }

  // 应用所有列名映射后，检查是否有两个标准字段指向同一个 CSV 表头。
  /** @type {Map<string, string>} */
  const fieldsBySource = new Map();
  for (const [field, source] of names) {
    const previous = fieldsBySource.get(source);
    if (previous !== undefined) {
      throw new ApprovalCsvError(
        `Fields "${previous}" and "${field}" select the same CSV header. Check ${COLUMN_MAP}.`,
      );
    }
    fieldsBySource.set(source, field);
  }
  return [...names.values()];
}

/**
 * 按标准字段顺序，返回每个字段在 CSV 里的列索引。
 * 例如 CSV 前两列是 `permLevel,permValue`，按 `permValue,permLevel` 查找时，前两个索引是 `[1, 0]`。
 * @param {readonly string[]} header CSV 的完整表头。
 * @param {readonly string[]} columnNames 按规定顺序排列的源列名。
 * @returns {number[]}
 */
function getColumnIndexes(header, columnNames) {
  return columnNames.map((source, fieldIndex) => {
    const field = HEADER[fieldIndex];
    const index = header.indexOf(source);
    if (index === -1) {
      throw new ApprovalCsvError(
        `Missing approval CSV header for "${field}". Check the CSV header and ${COLUMN_MAP}.`,
      );
    }
    if (index !== header.lastIndexOf(source)) {
      throw new ApprovalCsvError(
        `Duplicate approval CSV header for "${field}". Give the selected source column a unique header.`,
      );
    }
    return index;
  });
}

/**
 * 读取审批 CSV，按规定顺序将六个字段交给 Transform。
 * @param {string} [path] 可选的本地审批 CSV 路径。
 * @param {string} [rawMap] 可选的规定列名到实际表头的 JSON 映射。
 * @returns {Promise<import("@graph/contracts").CatalogApprovalCsvRow[] | undefined>}
 */
async function loadApprovalCsv(
  path = process.env.PERMISSIONS_APPROVALS_CSV,
  rawMap = process.env.PERMISSIONS_APPROVALS_COLUMN_MAP,
) {
  const columnNames = readColumnNames(rawMap);
  if (!path) return undefined;
  let bytes;
  try {
    bytes = await readFile(path);
  } catch {
    throw new ApprovalCsvError(
      "Cannot read the approval CSV. Check PERMISSIONS_APPROVALS_CSV and file access.",
    );
  }
  if (!isUtf8(bytes)) {
    throw new ApprovalCsvError("Invalid approval CSV encoding. Use UTF-8.");
  }
  /** @type {readonly unknown[]} */
  let parsed;
  try {
    // parser 去掉 BOM，并以首条记录的完整列数检查每条数据行。
    parsed = parse(bytes, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch (error) {
    if (
      error instanceof CsvError &&
      error.code === "CSV_RECORD_INCONSISTENT_FIELDS_LENGTH"
    ) {
      throw new ApprovalCsvError(
        "Invalid approval CSV. Each data record must have the same number of fields as the CSV header.",
      );
    }
    // parser 的原始错误可能包含单元格内容。
    throw new ApprovalCsvError(
      "Invalid approval CSV. Check the quoting and delimiters.",
    );
  }
  const [header, ...rows] = parsed;
  if (header === undefined) {
    throw new ApprovalCsvError("Empty approval CSV. Include a header row.");
  }
  const indexes = getColumnIndexes(readRecord(header), columnNames);
  // 根据上面确定的列索引，从每条 CSV 数据行中按标准字段顺序取出对应的值。
  return rows.map((row) => {
    const fields = readRecord(row);
    return { fields: indexes.map((index) => fields[index]) };
  });
}

module.exports = { ApprovalCsvError, loadApprovalCsv };
