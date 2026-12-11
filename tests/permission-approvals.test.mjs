import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createApiCatalogClient } from "@graph/api-client";
import { JsonCatalogClient } from "@graph/json-client";
import { sourceDigest } from "./fixtures/add-verification-resource.mjs";

const require = createRequire(import.meta.url);
const { ConfigService } = require("@nestjs/config");
const { Test } = require("@nestjs/testing");
const { DataSource } = require("typeorm");
const { AppModule } = require("../apps/api/dist/app.module.js");
const { configureApp } = require("../apps/api/dist/bootstrap.js");
const { validateEnvironment } = require("../apps/api/dist/configuration.js");
const {
  CatalogSchema1794528000000,
} = require("../apps/api/dist/database/catalog.migration.js");
const {
  CatalogBrowseMode1795737600000,
} = require("../apps/api/dist/database/catalog-browse-mode.migration.js");
const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const generatedAt = "2026-12-10T00:00:00.000Z";
const fields = [
  "DPApprovalRequired",
  "securityApprovalRequired",
  "OwnerApprovalRequired",
];
const unknown = [null, null, null];
const header =
  "permValue,permLevel,dpApproval,securityApproval,ownerApproval,depreciated";
const firstResource = "aaaaaaaa-0000-4000-8000-000000000001";
const secondResource = "aaaaaaaa-0000-4000-8000-000000000002";

function role(value, index, isEnabled = true) {
  return {
    id: `bbbbbbbb-0000-4000-8000-${String(index).padStart(12, "0")}`,
    isEnabled,
    value,
    allowedMemberTypes: ["Application"],
    displayName: value,
    description: `Synthetic role for ${value}.`,
    origin: "Application",
  };
}

function scope(value, index) {
  return {
    id: `cccccccc-0000-4000-8000-${String(index).padStart(12, "0")}`,
    isEnabled: true,
    value,
    type: "User",
    adminConsentDisplayName: value,
    adminConsentDescription: `Synthetic admin description for ${value}.`,
    userConsentDisplayName: value,
    userConsentDescription: `Synthetic user description for ${value}.`,
  };
}

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), "catalog-approvals-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function command(args, env) {
  return exec(process.execPath, args, { cwd: root, env, timeout: 15_000 });
}

function catalogCommands(dir, { config = "", csv = "" } = {}) {
  const db = join(dir, "catalog.sqlite");
  const release = join(dir, "release");
  const env = {
    ...process.env,
    SQLITE_PATH: db,
    PERMISSIONS_CONFIG: config,
    PERMISSIONS_APPROVALS_CSV: csv,
  };
  return {
    db,
    release,
    migrate: () => command(["apps/api/dist/catalog-cli.js", "migrate"], env),
    import: () => command(["apps/api/dist/catalog-cli.js", "import"], env),
    export: () =>
      command(
        [
          "catalog/etl/src/export/run-publication.mjs",
          "export",
          "--output",
          release,
          "--generated-at",
          generatedAt,
        ],
        env,
      ),
    verify: () =>
      command(
        [
          "catalog/etl/src/export/run-publication.mjs",
          "verify",
          "--output",
          release,
        ],
        env,
      ),
  };
}

async function openApi(t, db) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(validateEnvironment({ SQLITE_PATH: db })))
    .compile();
  const app = module.createNestApplication({ logger: false });
  t.after(() => app.close());
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  return {
    database: app.get(DataSource),
    http: createApiCatalogClient(`${await app.getUrl()}/api/v1`),
  };
}

function jsonReader(release) {
  return new JsonCatalogClient(
    async (file, signal) =>
      new Response(await readFile(join(release, file), { signal })),
  );
}

function approvals(definition) {
  assert.ok(fields.every((field) => Object.hasOwn(definition, field)));
  return fields.map((field) => definition[field]);
}

function assertReaderParity(http, json) {
  const { artifact, source: jsonSource, ...jsonResult } = json;
  const { source: httpSource, ...httpResult } = http;
  const { importedAt, ...importedSource } = httpSource;
  assert.equal(new Date(importedAt).toISOString(), importedAt);
  assert.deepEqual(jsonSource, { ...importedSource, generatedAt });
  assert.equal(artifact.schemaVersion, 6);
  assert.deepEqual(jsonResult, httpResult);
}

async function approvalFixture(dir) {
  const sources = [
    {
      appId: firstResource,
      appRoles: [
        role("Typed.Read", 1),
        role("Gap.Read", 2),
        role("Retired.Read", 3),
        role("Repeat.Read", 4),
        role("Local.Read", 5),
        role("Local.Read", 6, false),
        role("Shared.Read", 7),
        role("Invalid.Read", 8),
        role("Disabled.Read", 9, false),
        role("Case.Read", 10),
        role("Unique.Read", 11),
      ],
      oauth2PermissionScopes: [scope("Typed.Read", 1)],
    },
    {
      appId: secondResource,
      appRoles: [role("Shared.Read", 1), role("Other.Read", 2)],
      oauth2PermissionScopes: [],
    },
  ];
  const resources = await Promise.all(
    sources.map(async (source, index) => {
      const fileName = `approvals-${index}.json`;
      const displayName = `Approval test resource ${index}`;
      const bytes = JSON.stringify({
        ...source,
        displayName,
        appDisplayName: displayName,
        resourceSpecificApplicationPermissions: [],
      });
      await writeFile(join(dir, fileName), bytes);
      return { appId: source.appId, fileName, sha256: sourceDigest(bytes) };
    }),
  );
  const config = join(dir, "catalog-resources.json");
  await writeFile(config, JSON.stringify({ resources }));
  const rows = [
    '"Typed.Read",Application,YES,,PRE-APPROVED,TRUE',
    "Typed.Read,Delegated,,YES,YES,FALSE",
    "Retired.Read,Application,YES,YES,DEPRECATED,FALSE",
    "Repeat.Read,Application,YES,YES,YES,FALSE",
    "Repeat.Read,Application,YES,YES,YES,TRUE",
    "Local.Read,Application,YES,YES,YES,FALSE",
    "Shared.Read,Application,YES,YES,YES,FALSE",
    "Invalid.Read,Application,MAYBE,,YES,FALSE",
    "Disabled.Read,Application,,YES,PRE-APPROVED,FALSE",
    "case.Read,Application,YES,YES,YES,FALSE",
    "Unique.Read,Application,,,YES,FALSE",
    "Other.Read,Application,YES,YES,PRE-APPROVED,FALSE",
  ];
  const csv = join(dir, "approvals.csv");
  const writeCsv = (content = rows) =>
    writeFile(csv, [header, ...content, ""].join("\r\n"));
  await writeCsv();
  return {
    commands: catalogCommands(dir, { config, csv }),
    rows,
    writeCsv,
    sources,
    resources,
  };
}

function assertWarnings(stderr) {
  const lines = stderr.split("\n");
  for (const [prefix, key, evidence] of [
    ["Duplicate approval CSV key", "Repeat.Read", ["5", "6"]],
    ["Ambiguous permission definition key", "Local.Read", [firstResource]],
    [
      "Ambiguous permission definition key",
      "Shared.Read",
      [firstResource, secondResource],
    ],
    ["Invalid approval values", "Invalid.Read", ["9"]],
  ]) {
    const warning = lines.find(
      (line) => line.includes(prefix) && line.includes(key),
    );
    assert.ok(warning, `${prefix}: ${key}\n${stderr}`);
    assert.match(warning, /Application/);
    for (const item of evidence)
      assert.match(warning, new RegExp(`\\b${item}\\b`));
  }
}

function byResource(batch) {
  return new Map(
    batch.resources.map(({ resourceId, ...version }) => [resourceId, version]),
  );
}

test("approval CSV matches exact typed keys and preserves definitions across persistent import and export", async (t) => {
  const dir = await workspace(t);
  const { commands, rows, writeCsv, sources, resources } =
    await approvalFixture(dir);
  await commands.migrate();
  const imported = await commands.import();
  const first = JSON.parse(imported.stdout);
  assert.equal(first.definitionCount, 14);
  assert.equal(first.reused, false);
  assertWarnings(imported.stderr);
  assertWarnings((await commands.export()).stderr);
  await commands.verify();
  const { http, database } = await openApi(t, commands.db);
  const json = jsonReader(commands.release);
  const expected = new Map([
    ["Delegated/Typed.Read", [false, true, true]],
    ["Application/Retired.Read", [true, true, null]],
    ["Application/Disabled.Read", [false, true, false]],
    ["Application/Unique.Read", [false, false, true]],
    ["Application/Other.Read", [true, true, false]],
  ]);
  for (const [index, source] of sources.entries()) {
    const { appId, appRoles, oauth2PermissionScopes } = source;
    const query = { showDisabled: true };
    const list = await http.permissions(appId, query);
    assertReaderParity(list, await json.permissions(appId, query));
    assert.equal(list.source.sha256, resources[index].sha256);
    assert.equal(
      list.definitionCount,
      appRoles.length + oauth2PermissionScopes.length,
    );
    const definitions = new Map(
      list.items.flatMap(({ value, definitions }) =>
        definitions.map((definition) => [
          `${definition.permissionType}/${definition.id}`,
          { ...definition, value },
        ]),
      ),
    );
    for (const [type, items] of [
      ["Application", appRoles],
      ["Delegated", oauth2PermissionScopes],
    ]) {
      for (const { id, value, isEnabled } of items) {
        const actual = definitions.get(`${type}/${id}`);
        assert.equal(actual.value, value);
        assert.equal(actual.isEnabled, isEnabled);
        assert.deepEqual(
          approvals(actual),
          expected.get(`${type}/${value}`) ?? unknown,
          `${appId}: ${type}/${value}`,
        );
      }
    }
  }
  const filtered = { permissionType: "Delegated" };
  const detail = await http.detail(firstResource, "Typed.Read", filtered);
  assertReaderParity(
    detail,
    await json.detail(firstResource, "Typed.Read", filtered),
  );
  assert.deepEqual(detail.item.definitions.map(approvals), [
    [false, true, true],
  ]);
  assert.deepEqual(
    new Map(detail.allDefinitions.map((d) => [d.permissionType, approvals(d)])),
    new Map([
      ["Application", unknown],
      ["Delegated", [false, true, true]],
    ]),
  );

  const firstPointer = await readFile(join(commands.release, "current.json"));
  const firstFiles = (await readdir(commands.release)).sort();
  const assertReuse = (batch) =>
    assert.deepEqual(batch, {
      ...first,
      reused: true,
      resources: first.resources.map((item) => ({ ...item, reused: true })),
    });
  assertReuse(JSON.parse((await commands.import()).stdout));
  await writeCsv(
    rows.map((row) => row.replace(/,DEPRECATED,FALSE$/, ",DEPRECATED,")),
  );
  assertReuse(JSON.parse((await commands.import()).stdout));
  await commands.export();
  assert.deepEqual(
    await readFile(join(commands.release, "current.json")),
    firstPointer,
  );
  assert.deepEqual((await readdir(commands.release)).sort(), firstFiles);

  const editedRows = rows.map((row) =>
    row.startsWith('"Typed.Read",Application,')
      ? `${row.slice(0, -4)}FALSE`
      : row,
  );
  await writeCsv([...editedRows, '"unterminated']);
  await assert.rejects(commands.import(), { code: 1 });
  await assert.rejects(commands.export(), { code: 1 });
  assert.deepEqual(
    await readFile(join(commands.release, "current.json")),
    firstPointer,
  );
  assert.deepEqual((await readdir(commands.release)).sort(), firstFiles);
  assert.equal(
    (await database.query("SELECT COUNT(*) AS total FROM catalog_import"))[0]
      .total,
    2,
  );
  const afterFailure = await http.detail(firstResource, "Typed.Read");
  assert.deepEqual(afterFailure.allDefinitions, detail.allDefinitions);

  await writeCsv(editedRows);
  const changed = JSON.parse((await commands.import()).stdout);
  const before = byResource(first);
  const after = byResource(changed);
  assert.notEqual(
    after.get(firstResource).versionId,
    before.get(firstResource).versionId,
  );
  assert.equal(after.get(firstResource).reused, false);
  assert.deepEqual(after.get(secondResource), {
    ...before.get(secondResource),
    reused: true,
  });
  const updated = await http.detail(firstResource, "Typed.Read");
  const application = updated.allDefinitions.find(
    (definition) => definition.permissionType === "Application",
  );
  assert.equal(application.isEnabled, true);
  assert.deepEqual(approvals(application), [true, false, false]);
  assert.equal(updated.source.sha256, resources[0].sha256);
  await commands.export();
  await commands.verify();
  await json.refresh();
  assertReaderParity(updated, await json.detail(firstResource, "Typed.Read"));
});

async function seedLegacyCatalog(path) {
  const database = await new DataSource({
    type: "better-sqlite3",
    database: path,
    migrations: [CatalogSchema1794528000000, CatalogBrowseMode1795737600000],
  }).initialize();
  const raw = role("Legacy.Read", 1);
  const definition = {
    id: raw.id,
    permissionType: "Application",
    isEnabled: true,
    title: raw.displayName,
    description: raw.description,
    adminConsentRequired: true,
  };
  const source = {
    fileName: "legacy-permissions.json",
    sha256: "1".repeat(64),
    classificationVersion: "legacy-test",
    importedAt: generatedAt,
    excludedRscCount: 0,
  };
  try {
    await database.runMigrations();
    await database.transaction(async (manager) => {
      await manager.query(
        "INSERT INTO catalog_resource (resourceId) VALUES (?)",
        [firstResource],
      );
      await manager.query(
        "INSERT INTO catalog_import (id, resourceId, displayName, active, classificationHash, source) VALUES (?, ?, ?, 1, ?, ?)",
        [
          "legacy",
          firstResource,
          "Legacy resource",
          "2".repeat(64),
          JSON.stringify(source),
        ],
      );
      await manager.query(
        "INSERT INTO catalog_category (versionId, category, displayName, description) VALUES ('legacy', 'test', 'Test', '')",
      );
      await manager.query(
        "INSERT INTO catalog_family (versionId, family, category) VALUES ('legacy', 'Legacy', 'test')",
      );
      await manager.query(
        "INSERT INTO catalog_definition (versionId, permissionType, id, value, category, family, definition, rawDefinition) VALUES ('legacy', 'Application', ?, ?, 'test', 'Legacy', ?, ?)",
        [raw.id, raw.value, JSON.stringify(definition), JSON.stringify(raw)],
      );
    });
  } finally {
    await database.destroy();
  }
  return { definition, source };
}

test("migration preserves a pre-approval SQLite version and fills its approval columns with SQL NULL", async (t) => {
  const commands = catalogCommands(await workspace(t));
  const { definition, source } = await seedLegacyCatalog(commands.db);
  assert.deepEqual(JSON.parse((await commands.migrate()).stdout).migrations, [
    "CatalogApprovals1796860800000",
  ]);
  assert.deepEqual(
    JSON.parse((await commands.migrate()).stdout).migrations,
    [],
  );
  const { database, http } = await openApi(t, commands.db);
  const [row] = await database.query(
    `SELECT versionId, definition, ${fields.join(", ")} FROM catalog_definition`,
  );
  assert.deepEqual(approvals(row), unknown);
  assert.equal(row.versionId, "legacy");
  assert.deepEqual(JSON.parse(row.definition), definition);
  const result = await http.detail(firstResource, "Legacy.Read");
  assert.deepEqual(result.source, source);
  assert.deepEqual(result.allDefinitions, [
    {
      ...definition,
      ...Object.fromEntries(fields.map((field) => [field, null])),
    },
  ]);
});

test("the opt-in example CSV publishes all three commercial catalogs with HTTP and JSON approval parity", async (t) => {
  const dataDir = new URL("../data/commercial/", import.meta.url);
  const config = fileURLToPath(new URL("catalog-resources.json", dataDir));
  const csv = fileURLToPath(
    new URL("permission-approvals.example.csv", dataDir),
  );
  const commands = catalogCommands(await workspace(t), { config, csv });
  await commands.migrate();
  const imported = JSON.parse((await commands.import()).stdout);
  assert.equal(imported.definitionCount, 1917);
  await commands.export();
  await commands.verify();
  const { http } = await openApi(t, commands.db);
  const json = jsonReader(commands.release);
  const [graph, powerBi, sharePoint] = JSON.parse(
    await readFile(config, "utf8"),
  ).resources.map((r) => r.appId);
  for (const [id, enabled, total] of [
    [graph, 1660, 1664],
    [sharePoint, 49, 49],
    [powerBi, 204, 204],
  ]) {
    const response = await http.permissions(id, { showDisabled: true });
    assertReaderParity(
      response,
      await json.permissions(id, { showDisabled: true }),
    );
    assert.equal(response.definitionCount, total);
    assert.equal(
      await http.permissions(id).then((result) => result.definitionCount),
      enabled,
    );
  }
  const samples = [
    [graph, "Mail.Read", "Application", [true, true, true]],
    [graph, "Mail.Read", "Delegated", [false, false, false]],
    [graph, "Contracts.Read.All", "Application", [false, true, null]],
    [graph, "Sites.Read.All", "Application", unknown],
    [sharePoint, "Sites.Read.All", "Application", unknown],
    [powerBi, "Tenant.Read.All", "Application", [true, true, true]],
    [sharePoint, "Project.Read", "Delegated", unknown],
  ];
  for (const [id, value, type, expected] of samples) {
    const detail = await http.detail(id, value);
    assertReaderParity(detail, await json.detail(id, value));
    assert.deepEqual(
      approvals(
        detail.allDefinitions.find(
          (definition) => definition.permissionType === type,
        ),
      ),
      expected,
      `${id}: ${type}/${value}`,
    );
  }
});
