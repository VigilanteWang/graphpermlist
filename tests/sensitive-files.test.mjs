import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const root = new URL("../", import.meta.url);
const localPaths = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.prepare-probe",
  "apps/web/.env.production.local",
  "apps/spfx/.env.development",
  "apps/api/.env.example",
  ".envrc",
  "certs/probe.key",
  "certs/probe.pem",
  "certs/probe.crt",
  "certs/probe.cer",
  "certs/probe.der",
  "certs/probe.pfx",
  "certs/probe.p12",
  "certs/probe.jks",
  "certs/id_rsa",
  "certs/id_ecdsa",
  "certs/id_ed25519",
  "certs/id_dsa",
  "var/catalog.sqlite",
  "var/catalog.sqlite3-wal",
  "var/catalog.db",
  "var/catalog.db-journal",
  "var/catalog.db-wal",
  "var/catalog.db-shm",
  "temp/permission-approvals.csv",
  "data/private/approval-export.csv",
  "data/approvals/monthly-export.csv",
  "permission-approvals.csv",
  "data/commercial/permission-approvals-operator.CSV",
];
const publicPaths = [
  ".env.example",
  "apps/web/.env.example",
  "data/commercial/permission-approvals.example.csv",
  "data/commercial/catalog-resources.json",
  "data/commercial/commercial-graph-permlist.json",
  "data/commercial/commercial-powerbi-permlist.json",
  "data/commercial/commercial-spo-permlist.json",
  "tests/fixtures/add-verification-resource.mjs",
  "tests/fixtures/catalog.ts",
  "tests/fixtures/graph-manifest.mjs",
  "tests/fixtures/snapshot.ts",
  "tests/fixtures/writable-api.mjs",
];

function git(args, input) {
  const result = spawnSync("git", ["-c", "core.excludesFile=", ...args], {
    cwd: root,
    encoding: "utf8",
    input,
  });
  assert.ifError(result.error);
  return result;
}

test("Git ignores local inputs and keeps public samples and fixtures visible", () => {
  const paths = [
    ...localPaths,
    ...publicPaths,
    "tests/fixtures/catalog-probe.csv",
  ];
  const ignored = git(
    ["check-ignore", "--no-index", "--stdin", "-z"],
    `${paths.join("\0")}\0`,
  );
  assert.equal(ignored.status, 0, "git check-ignore should find local paths");
  assert.deepEqual(ignored.stdout.split("\0").filter(Boolean), localPaths);
});

test("Git tracks the public samples and fixtures and no paths covered by root ignore rules", () => {
  const tracked = git(["ls-files", "-z", "--", ...publicPaths]);
  assert.equal(tracked.status, 0, "git ls-files should find tracked paths");
  assert.deepEqual(
    tracked.stdout.split("\0").filter(Boolean),
    [...publicPaths].sort(),
  );

  const trackedIgnored = git([
    "ls-files",
    "--cached",
    "--ignored",
    "--exclude-from=.gitignore",
    "-z",
  ]);
  assert.equal(
    trackedIgnored.status,
    0,
    "git ls-files should check ignored index entries",
  );
  assert.equal(
    trackedIgnored.stdout.length,
    0,
    "a tracked path matches the root ignore rules",
  );
});
