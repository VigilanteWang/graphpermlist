import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const apiRequire = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
);
const { ConfigService } = apiRequire("@nestjs/config");
const { Test } = apiRequire("@nestjs/testing");
const { DataSource } = apiRequire("typeorm");
const { AppModule } = apiRequire("./dist/app.module.js");
const { configureApp } = apiRequire("./dist/bootstrap.js");
const { validateEnvironment } = apiRequire("./dist/configuration.js");
const { CatalogImportService } = apiRequire(
  "./dist/catalog/load/catalog-import.service.js",
);

const manifest = fileURLToPath(
  new URL("../data/commercial/catalog-resources.json", import.meta.url),
);
const catalogCli = apiRequire.resolve("./dist/catalog-cli.js");
const run = promisify(execFile);
const origin = "https://catalog-ui.example";

async function temporaryDirectory(t) {
  const directory = await mkdtemp(join(tmpdir(), "catalog-api-security-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function runCatalogCommand(command, directory, databasePath) {
  const { stdout } = await run(process.execPath, [catalogCli, command], {
    // 隔离工作目录与环境，避免读取操作者的 .env 或本地审批表。
    cwd: directory,
    env: {
      SQLITE_PATH: databasePath,
      PERMISSIONS_CONFIG: manifest,
      PERMISSIONS_APPROVALS_CSV: "",
      PERMISSIONS_APPROVALS_COLUMN_MAP: "{}",
    },
    timeout: 15_000,
  });
  return JSON.parse(stdout);
}

function compileHttpModule(databasePath) {
  const config = validateEnvironment({
    SQLITE_PATH: databasePath,
    CORS_ORIGINS: origin,
  });
  return Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(config))
    .compile();
}

function assertSecurityHeaders(response) {
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-powered-by"), null);
}

test("CLI migrates and imports a catalog that the HTTP app opens read-only", async (t) => {
  const directory = await temporaryDirectory(t);
  const databasePath = join(directory, "uncreated", "catalog.sqlite");
  await assert.rejects(runCatalogCommand("import", directory, databasePath), {
    code: 1,
  });
  await assert.rejects(access(databasePath), { code: "ENOENT" });
  const migrated = await runCatalogCommand("migrate", directory, databasePath);
  assert.equal(migrated.status, "ok");
  assert.ok(
    migrated.migrations.some((name) => name.startsWith("CatalogSchema")),
  );
  const imported = await runCatalogCommand("import", directory, databasePath);
  assert.equal(imported.status, "ok");
  assert.ok(imported.definitionCount > 0);

  const module = await compileHttpModule(databasePath);
  const app = module.createNestApplication({ logger: false });
  try {
    configureApp(app);
    assert.throws(
      () => app.get(CatalogImportService),
      /this provider does not exist in the current context/,
    );
    const database = app.get(DataSource);
    await assert.rejects(
      database.query("CREATE TABLE api_security_probe (id INTEGER)"),
      { code: "SQLITE_READONLY" },
    );

    await app.listen(0, "127.0.0.1");
    const resourcesUrl = `${await app.getUrl()}/api/v1/resources`;
    const resources = await fetch(resourcesUrl, {
      headers: { Origin: origin },
    });
    assert.equal(resources.status, 200);
    assertSecurityHeaders(resources);
    const body = await resources.json();
    assert.equal(body.dataState, "ready");
    assert.deepEqual(
      body.items.map(({ resourceId }) => resourceId).sort(),
      imported.resources.map(({ resourceId }) => resourceId).sort(),
    );

    const invalid = await fetch(`${resourcesUrl}?unknown=true`);
    assert.equal(invalid.status, 400);
    assertSecurityHeaders(invalid);
    assert.equal((await invalid.json()).statusCode, 400);

    const oversized = await fetch(resourcesUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "x".repeat(100 * 1024) }),
    });
    assert.equal(oversized.status, 413);
    assertSecurityHeaders(oversized);
    assert.equal((await oversized.json()).statusCode, 413);

    const preflight = await fetch(resourcesUrl, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(preflight.status, 204);
    assertSecurityHeaders(preflight);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(preflight.headers.get("access-control-allow-methods"), "GET");
    assert.equal(
      preflight.headers.get("access-control-allow-credentials"),
      null,
    );
  } finally {
    await app.close();
  }
});

test("HTTP startup rejects a missing SQLite file without creating it or its parent", async (t) => {
  const directory = await temporaryDirectory(t);
  const missingParent = join(directory, "missing");
  for (const parent of [directory, missingParent]) {
    const databasePath = join(parent, "catalog.sqlite");
    await assert.rejects(compileHttpModule(databasePath), {
      message: "An existing catalog database is required.",
    });
    await assert.rejects(access(databasePath), { code: "ENOENT" });
  }
  await assert.rejects(access(missingParent), { code: "ENOENT" });
});

test("HTTP in-memory connections reject writes without file mode", async () => {
  const module = await compileHttpModule(":memory:");
  try {
    const database = module.get(DataSource);
    assert.equal(database.migrations.length, 0);
    await assert.rejects(database.query("CREATE TABLE probe (id INTEGER)"), {
      code: "SQLITE_READONLY",
    });
  } finally {
    await module.close();
  }
});
