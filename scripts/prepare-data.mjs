/** 将本地原始 permission 导出清洗为资源清单和源文件，并更新本地选源配置。 */
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { buildCatalogBatch } from "@graph/catalog-ingest";
import {
  loadApprovalCsv,
  loadPermissionsSources,
  sanitizePermissionsData,
} from "@graph/catalog-source";
import commercialCatalog from "../data/commercial/catalog-resources.json" with { type: "json" };

const MANIFEST = "catalog-resources.json";
// 按公开 App ID 复用 Commercial 清单的分类和显示名称。文件名和摘要始终从本次输入生成。
const resourceMetadata = new Map(
  commercialCatalog.resources.map(({ appId, classification, displayName }) => [
    appId.toLowerCase(),
    { classification, displayName },
  ]),
);

/** 将 JSON 序列化成实际写入磁盘和计算 SHA-256 的 UTF-8 字节。 */
function jsonBytes(value) {
  return Buffer.from(JSON.stringify(value, null, 2) + "\n");
}

/** 从专用输入目录读取并清洗 permission 导出，保留每份文件的校验摘要。 */
async function prepareSources(inputDirectory, staging) {
  const entries = await readdir(inputDirectory, { withFileTypes: true });
  const inputs = entries.filter(
    (entry) =>
      !entry.isDirectory() &&
      !entry.name.startsWith(".") &&
      /\.json$/i.test(entry.name),
  );
  if (
    inputs.length < 1 ||
    inputs.length > 32 ||
    inputs.some((entry) => !entry.isFile())
  ) {
    throw new Error(
      "Input directory must contain 1–32 top-level regular JSON files without symbolic links.",
    );
  }
  inputs.sort((first, second) => first.name.localeCompare(second.name, "en"));
  const resources = new Map();
  for (const [index, { name }] of inputs.entries()) {
    const label = `Raw input #${index + 1}`;
    const bytes = await readFile(join(inputDirectory, name));
    let raw;
    try {
      raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      // JSON 解析错误可能带有原文片段，日志只标记文件顺序。
      throw new Error(`${label}: invalid JSON or UTF-8.`);
    }
    let source;
    try {
      source = sanitizePermissionsData(raw, raw?.appId);
    } catch (error) {
      throw new Error(`${label}: ${error.message}`);
    }
    const appId = source.appId.toLowerCase();
    if (resources.has(appId)) {
      throw new Error(`${label}: duplicate Resource App ID.`);
    }
    const fileName = `permissions-${appId}.json`;
    const output = jsonBytes(source);
    await writeFile(join(staging, fileName), output);
    const sha256 = createHash("sha256").update(output).digest("hex");
    resources.set(appId, {
      appId,
      fileName,
      sha256,
      ...resourceMetadata.get(appId),
    });
  }
  return [...resources.keys()].sort().map((appId) => resources.get(appId));
}

/** 用 mkdir 占用第一个可用目录名，避免覆盖旧目录或并发生成的产物。 */
async function reserveDestination(dataDirectory, name) {
  for (let sequence = 1; ; sequence++) {
    const folder = sequence === 1 ? name : `${name}-${sequence}`;
    try {
      await mkdir(join(dataDirectory, folder));
      return folder;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}

/** 更新 .env 中的清单路径，先确认原有配置的解析值，再原子替换文件。 */
async function setPermissionsConfig(path) {
  let original = "";
  try {
    original = await readFile(".env", "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  const assignment = `PERMISSIONS_CONFIG=${path}`;
  const existing =
    /^[ \t]*(?:export[ \t]+)?PERMISSIONS_CONFIG[ \t]*=[^\r\n]*/gm;
  const updated = existing.test(original)
    ? original.replace(existing, assignment)
    : original +
      (original && !original.endsWith("\n") ? newline : "") +
      assignment +
      newline;

  // 若同名行实际位于另一个变量的多行值中，停止更新，避免改写该变量。
  const expected = { ...parseEnv(original), PERMISSIONS_CONFIG: path };
  const actual = parseEnv(updated);
  if (
    Object.keys(actual).length !== Object.keys(expected).length ||
    Object.entries(expected).some(([key, value]) => actual[key] !== value)
  ) {
    throw new Error(
      "Could not change PERMISSIONS_CONFIG without changing other .env values.",
    );
  }

  const temporary = await mkdtemp(".env.prepare-");
  try {
    const replacement = join(temporary, ".env");
    await writeFile(replacement, updated, { mode: 0o600 });
    await rename(replacement, ".env");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** 生成并校验完整清单，发布全套文件后再切换选源。 */
async function main() {
  const input = resolve(process.env.PERMISSIONS_RAW_DIR || "./temp");
  const name = process.env.PERMISSIONS_OUTPUT_NAME ?? "";
  if (!name || /[^a-zA-Z0-9_-]/.test(name)) {
    throw new Error(
      "Set PERMISSIONS_OUTPUT_NAME to a folder name using letters, digits, hyphens, or underscores.",
    );
  }

  const dataDirectory = resolve("data");
  await mkdir(dataDirectory, { recursive: true });
  const staging = await mkdtemp(join(dataDirectory, ".prepare-data-"));
  try {
    const resources = await prepareSources(input, staging);
    const stagedManifest = join(staging, MANIFEST);
    await writeFile(stagedManifest, jsonBytes({ resources }));
    const inputs = await loadPermissionsSources({ configPath: stagedManifest });
    buildCatalogBatch(inputs, await loadApprovalCsv());

    const folder = await reserveDestination(dataDirectory, name);
    const destination = join(dataDirectory, folder);
    try {
      for (const { fileName } of resources) {
        await rename(join(staging, fileName), join(destination, fileName));
      }
      // 最后发布清单，让读方只能通过清单发现完整的源文件组。
      await rename(stagedManifest, join(destination, MANIFEST));
    } catch (error) {
      await rm(destination, { recursive: true, force: true });
      throw error;
    }

    const path = `./data/${folder}/${MANIFEST}`;
    try {
      await setPermissionsConfig(path);
    } catch {
      throw new Error(
        `Prepared ${path}, but could not update PERMISSIONS_CONFIG in .env.`,
      );
    }
    console.log(
      `Prepared ${resources.length} resource(s). Updated .env: PERMISSIONS_CONFIG=${path}`,
    );
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

main().catch((error) => {
  // 文件系统异常可能带有个人路径，命令只显示操作类型和错误码。
  console.error(
    error.code
      ? `Could not prepare catalog sources (${error.code}). Check input, output, and file access.`
      : error.message,
  );
  process.exitCode = 1;
});
