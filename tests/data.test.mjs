import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPermissionsSources } from "@graph/catalog-source";
import { writeGraphManifest } from "./fixtures/graph-manifest.mjs";

test("versioned snapshot digest verifies all collections; partial and missing sources fail", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-data-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const configPath = await writeGraphManifest(dir);
  const [{ data, counts }] = await loadPermissionsSources({ configPath });
  assert.equal(counts.applicationPermissions, data.appRoles.length);
  assert.equal(
    counts.oauth2PermissionScopes.total,
    data.oauth2PermissionScopes.length,
  );
  await writeGraphManifest(
    dir,
    JSON.stringify({ ...data, oauth2PermissionScopes: [] }),
  );
  const [applicationOnly] = await loadPermissionsSources({ configPath });
  assert.equal(applicationOnly.counts.oauth2PermissionScopes.total, 0);
  for (const [input, expectedError] of [
    [{ ...data, oauth2PermissionScopes: undefined }, /partial import/],
    [
      { ...data, oauth2PermissionScopes: [], appRoles: [] },
      /ordinary definition/,
    ],
    [{ ...data, passwordCredentials: [] }, /sanitize/],
  ]) {
    await writeGraphManifest(dir, JSON.stringify(input));
    await assert.rejects(loadPermissionsSources({ configPath }), expectedError);
  }
  await writeGraphManifest(dir);
  const manifest = JSON.parse(await readFile(configPath));
  const [resource] = manifest.resources;
  resource.sha256 = "0".repeat(64);
  await writeFile(configPath, JSON.stringify(manifest));
  await assert.rejects(
    loadPermissionsSources({ configPath }),
    /SHA256 mismatch/,
  );
  resource.fileName = "missing-input.json";
  await writeFile(configPath, JSON.stringify(manifest));
  await assert.rejects(
    loadPermissionsSources({ configPath }),
    /Cannot read permissions input/,
  );
});

test("the source loader validates single-entry and default manifests", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "catalog-verify-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const configPath = await writeGraphManifest(dir);
  assert.equal((await loadPermissionsSources({ configPath })).length, 1);
  assert.equal((await loadPermissionsSources({ configPath: "" })).length, 3);
});
