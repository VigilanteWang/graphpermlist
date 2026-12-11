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
 * 配置后的 CSV 表头，按六个规定字段的顺序排列。
 * @param {string | undefined} rawMap 可选的 JSON 映射，键为规定列名。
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
 * 从实际表头定位六个必需字段。只检查所选表头的唯一性。
 * @param {readonly string[]} header CSV 的完整表头。
 * @param {readonly string[]} columnNames 按规定顺序排列的源列名。
 * @returns {number[]}
 */
function selectColumns(header, columnNames) {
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
  const indexes = selectColumns(readRecord(header), columnNames);
  return rows.map((row) => {
    const fields = readRecord(row);
    return { fields: indexes.map((index) => fields[index]) };
  });
}

module.exports = { ApprovalCsvError, loadApprovalCsv };
