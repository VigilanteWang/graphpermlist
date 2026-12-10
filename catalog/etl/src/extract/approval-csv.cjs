/** 读取本地审批 CSV 并校验文件结构，供目录 Transform 匹配。 */
const { readFile } = require("node:fs/promises");
const { parse } = require("csv-parse/sync");
const { isRecord } = require("./extract-tools.cjs");

const HEADER = [
  "permValue",
  "permLevel",
  "dpApproval",
  "securityApproval",
  "ownerApproval",
  "depreciated",
];

/** 审批文件的读取或结构错误。消息可以直接显示给 CLI 使用者。 */
class ApprovalCsvError extends Error {}

/**
 * 校验 parser 在 info 模式下返回的列和行号，将单元格转换为建模输入。
 * @param {unknown} value parser 返回的一行。
 * @returns {import("@graph/contracts").CatalogApprovalCsvRow}
 */
function readRecord(value) {
  if (
    !isRecord(value) ||
    !Array.isArray(value.record) ||
    value.record.length !== HEADER.length ||
    !value.record.every(
      (/** @type {unknown} */ field) => typeof field === "string",
    ) ||
    !isRecord(value.info) ||
    typeof value.info.lines !== "number"
  ) {
    throw new ApprovalCsvError("Invalid approval CSV record.");
  }
  return { fields: value.record, line: value.info.lines };
}

/**
 * 读取完整审批文件。路径、单元格内容和 parser 异常细节留在本地。
 * @param {string} [path] 可选的本地审批 CSV 路径。
 * @returns {Promise<import("@graph/contracts").CatalogApprovalCsvRow[] | undefined>}
 */
async function loadApprovalCsv(path = process.env.PERMISSIONS_APPROVALS_CSV) {
  if (!path) return undefined;
  let bytes;
  try {
    bytes = await readFile(path);
  } catch {
    throw new ApprovalCsvError(
      "Cannot read the approval CSV. Check PERMISSIONS_APPROVALS_CSV and file access.",
    );
  }
  /** @type {readonly unknown[]} */
  let parsed;
  try {
    // UTF-8 解码器剥去 BOM，parser 处理 CRLF、引号及字段内换行。
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    parsed = parse(text, { info: true, skip_empty_lines: true, trim: true });
  } catch {
    throw new ApprovalCsvError(
      "Invalid approval CSV. Use UTF-8 CSV with six columns per record.",
    );
  }
  const [header, ...rows] = parsed.map(readRecord);
  if (
    !header ||
    !HEADER.every((field, index) => header.fields[index] === field)
  ) {
    throw new ApprovalCsvError(
      `Invalid approval CSV header. Expected ${HEADER.join(",")}.`,
    );
  }
  return rows;
}

module.exports = { ApprovalCsvError, loadApprovalCsv };
