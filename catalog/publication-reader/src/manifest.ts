/** 读取 current.json，校验它指向的快照文件名和文件摘要。 */
import type { CatalogJsonManifest } from "@graph/contracts";
import {
  SHA256,
  decode,
  expect,
  parseDocument,
  pattern,
} from "./validation-common.js";

/** current.json 的固定文件名，loader 从前端配置的同一目录读取此文件和它指向的快照。 */
export const JSON_MANIFEST_FILE = "current.json";

/** current.json 的读取上限，单位为字节。 */
export const JSON_MANIFEST_MAX_BYTES = 4096;

const VERSION = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

/** 从 current.json 取得快照文件名和摘要。文件名必须与 version 对应，并位于同一目录。 */
export function readJsonManifest(bytes: Uint8Array): CatalogJsonManifest {
  const manifest = parseDocument(decode(bytes, JSON_MANIFEST_MAX_BYTES), [
    "schemaVersion",
    "version",
    "snapshot",
    "artifactSha256",
  ]);
  const version = pattern(manifest.version, VERSION);
  const snapshot = `catalog-${version}.json`;
  expect(
    manifest.snapshot === snapshot,
    "Catalog manifest must reference its versioned filename.",
  );
  const artifactSha256 = pattern(manifest.artifactSha256, SHA256);
  return { ...manifest, version, snapshot, artifactSha256 };
}
