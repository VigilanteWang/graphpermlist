/** 离线目录发布命令。解析参数、显示校验结果并设置退出码。 */
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  JsonCatalogError,
  isIsoUtcTimestamp,
} from "@graph/catalog-json/validation";
import { generate, verify } from "./publish-catalog.mjs";

const SHAREPOINT_RELEASE_DIRECTORY = fileURLToPath(
  new URL("../../../../release/permissions/", import.meta.url),
);
const USAGE =
  "Usage: catalog-json export [--output <directory>] [--generated-at <ISO UTC>] | verify --output <directory>";

/** 命令行主函数。无参数导出生成 SharePoint 发布目录，显式 --output 直接指定快照目录。 */
async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: { output: { type: "string" }, "generated-at": { type: "string" } },
  });
  const specifiedTime = values["generated-at"];
  const output =
    values.output ??
    (command === "export"
      ? join(SHAREPOINT_RELEASE_DIRECTORY, "catalog")
      : undefined);
  if (
    !output?.trim() ||
    (command !== "export" && command !== "verify") ||
    (specifiedTime !== undefined &&
      (command !== "export" || !isIsoUtcTimestamp(specifiedTime)))
  ) {
    throw new JsonCatalogError("invalid-snapshot", USAGE);
  }
  const directory = resolve(output);
  const result =
    command === "verify"
      ? await verify(directory)
      : await generate(
          directory,
          specifiedTime === undefined
            ? new Date().toISOString()
            : new Date(specifiedTime).toISOString(),
          values.output === undefined
            ? join(SHAREPOINT_RELEASE_DIRECTORY, "source.json")
            : undefined,
        );
  const { manifest, snapshot, byteLength } = result;
  const definitions = snapshot.resources.flatMap(
    (resource) => resource.definitions,
  );
  const disabled = definitions.filter(
    (entry) => !entry.definition.isEnabled,
  ).length;
  console.log(
    `${command === "verify" ? "Verified" : "Published"} ${manifest.snapshot} (${byteLength} bytes)`,
  );
  console.log(`SHA256: ${manifest.artifactSha256}`);
  const excludedRscCount = snapshot.resources.reduce(
    (sum, resource) => sum + resource.source.excludedRscCount,
    0,
  );
  console.log(
    `Definitions: ${definitions.length} total, ${disabled} disabled, ${excludedRscCount} RSC excluded`,
  );
}

main().catch((error) => {
  let message = "Could not read or write the catalog publication directory.";
  if (error instanceof JsonCatalogError) message = error.message;
  if (error.code?.startsWith("ERR_PARSE_ARGS_")) message = USAGE;
  if (error.code === "ENOENT")
    message = "The catalog publication file or directory was not found.";
  console.error(message);
  process.exitCode = 1;
});
