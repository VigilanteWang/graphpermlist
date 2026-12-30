import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";
import { createApiCatalogClient } from "@graph/api-client";
import { buildCatalogBatch } from "@graph/catalog-ingest";
import {
  ApprovalCsvError,
  loadApprovalCsv,
  loadPermissionsSources,
} from "@graph/catalog-source";
import { JsonCatalogClient } from "@graph/json-client";
import { sourceDigest } from "./fixtures/add-verification-resource.mjs";

const require = createRequire(import.meta.url);
// 与 API 共用同一份 Nest 和 TypeORM，避免依赖 npm 将工作区依赖提升到根目录。
const apiRequire = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
);
const { ConfigService } = apiRequire("@nestjs/config");
const { Test } = apiRequire("@nestjs/testing");
const { DataSource } = apiRequire("typeorm");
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
  "dpApprovalRequired",
  "securityApprovalRequired",
  "ownerApprovalRequired",
];
const unknown = [null, null, null];
const header =
  "permValue,permLevel,dpApproval,securityApproval,ownerApproval,deprecated";
const columnMapSetting = "PERMISSIONS_APPROVALS_COLUMN_MAP";
const fieldCountError =
  "Invalid approval CSV. Each data record must have the same number of fields as the CSV header.";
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

function command(args, env, cwd = root) {
  return exec(process.execPath, args, { cwd, env, timeout: 15_000 });
}

function catalogCommands(dir, { config = "", csv = "" } = {}) {
  const db = join(dir, "catalog.sqlite");
  const release = join(dir, "release");
  const env = {
    ...process.env,
    SQLITE_PATH: db,
    PERMISSIONS_CONFIG: config,
    PERMISSIONS_APPROVALS_CSV: csv,
    [columnMapSetting]: "{}",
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
  const baseUrl = `${await app.getUrl()}/api/v1`;
  return {
    database: app.get(DataSource),
    http: createApiCatalogClient(baseUrl),
    newClient: () => createApiCatalogClient(baseUrl),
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
    ["Duplicate approval CSV key", "Repeat.Read", ["2 records"]],
    ["Ambiguous permission definition key", "Local.Read", [firstResource]],
    [
      "Ambiguous permission definition key",
      "Shared.Read",
      [firstResource, secondResource],
    ],
    ["Invalid approval values", "Invalid.Read", ["dpApproval"]],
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

test("approval extraction uses named columns and preserves CSV whitespace handling", async (t) => {
  const csv = join(await workspace(t), "approvals.csv");
  await writeFile(
    csv,
    "\uFEFFsecurityApproval,unused, permLevel ,deprecated,permValue,dpApproval,ownerApproval,unused\r\n" +
      ',discard,Application,,Mail.Read,YES,YES,"备注, ignored"\r\n',
  );
  const expected = [
    { fields: ["Mail.Read", "Application", "YES", "", "YES", ""] },
  ];
  assert.deepEqual(await loadApprovalCsv(csv, "{}"), expected);

  const original = await readFile(csv, "utf8");
  await writeFile(csv, original.replace("dpApproval", '" DP Approval "'));
  await assert.rejects(
    loadApprovalCsv(csv, '{"dpApproval":"DP Approval"}'),
    /Missing approval CSV header for "dpApproval"/,
  );
  assert.deepEqual(
    await loadApprovalCsv(csv, '{"dpApproval":" DP Approval "}'),
    expected,
  );
});

test("approval extraction rejects invalid mappings and ambiguous or malformed CSV", async (t) => {
  const csv = join(await workspace(t), "private-input.csv");
  for (const [input, map, message] of [
    ["", "{}", /Empty approval CSV/],
    [header, "{private-config", /Use valid JSON/],
    [header, "null", /Use a JSON object/],
    [header, "[]", /Use a JSON object/],
    [header, '"dpApproval"', /Use a JSON object/],
    [header, '{"private-config":"dpApproval"}', /Unknown field.*entry 1/],
    [header, '{"depreciated":"deprecated"}', /Unknown field/],
    [header, '{"dpApproval":42}', /value for "dpApproval".*non-blank/],
    [header, '{"dpApproval":"  "}', /value for "dpApproval".*non-blank/],
    [
      header,
      '{"dpApproval":"securityApproval"}',
      /"dpApproval" and "securityApproval".*same CSV header/,
    ],
    [
      header.replace(",dpApproval", ""),
      "{}",
      /Missing approval CSV header for "dpApproval"/,
    ],
    [
      header.replace("dpApproval", "DpApproval"),
      "{}",
      /Missing approval CSV header for "dpApproval"/,
    ],
    [
      `${header},dpApproval`,
      "{}",
      /Duplicate approval CSV header for "dpApproval"/,
    ],
    [
      `${header},DP Approval,DP Approval`,
      '{"dpApproval":"DP Approval"}',
      /Duplicate approval CSV header for "dpApproval"/,
    ],
    [
      header,
      '{"dpApproval":"DP Approval"}',
      /Missing approval CSV header for "dpApproval"/,
    ],
    [
      header.replace("deprecated", "depreciated"),
      "{}",
      /Missing approval CSV header for "deprecated"/,
    ],
    [
      `${header},notes\n\nprivate-row,Application,YES,,YES,\n`,
      "{}",
      fieldCountError,
    ],
    [
      `${header}\nprivate-row,Application,YES,,YES,,extra\n`,
      "{}",
      fieldCountError,
    ],
    [
      `${header},notes\r\nMail.Read,Application,YES,,YES,,"第一行\r\n第二行"\r\nprivate-row`,
      "{}",
      fieldCountError,
    ],
    [
      `${header}\n"private-row`,
      "{}",
      "Invalid approval CSV. Check the quoting and delimiters.",
    ],
  ]) {
    await writeFile(csv, input);
    await assert.rejects(loadApprovalCsv(csv, map), (error) => {
      assert.ok(error instanceof ApprovalCsvError);
      if (typeof message === "string") assert.equal(error.message, message);
      else assert.match(error.message, message);
      assert.doesNotMatch(
        error.message,
        /private-input|private-config|private-row/,
      );
      return true;
    });
  }
  await writeFile(csv, Buffer.from([0xff]));
  await assert.rejects(
    loadApprovalCsv(csv, "{}"),
    /Invalid approval CSV encoding/,
  );
});

test("the same mapped CSV prepares, imports and exports through .env and can be overridden by the shell", async (t) => {
  const dir = await workspace(t);
  const raw = join(dir, "raw");
  const db = join(dir, "catalog.sqlite");
  const release = join(dir, "release");
  const dotenv = join(dir, ".env");
  const names = [
    "Data.Read",
    "Security.Read",
    "Stopped.Read",
    "Repeat.Read",
    "Invalid.Read",
  ];
  const map = JSON.stringify({
    dpApproval: "DP Approval",
    permLevel: "Permission Type",
    deprecated: "depreciated",
  });
  await mkdir(raw);
  await Promise.all([
    writeFile(
      join(raw, "source.json"),
      JSON.stringify({
        appId: firstResource,
        displayName: "Approval mapping test",
        appDisplayName: "Approval mapping test",
        appRoles: names.map((name, index) => role(name, index)),
        oauth2PermissionScopes: [],
        resourceSpecificApplicationPermissions: [],
      }),
    ),
    writeFile(
      join(dir, "mapped.csv"),
      [
        "Notes,securityApproval,Permission Type,deprecated,permValue,DP Approval,ownerApproval,depreciated,dpApproval,Notes",
        '"line one\r\nline two",,Application,TRUE,Data.Read,YES,YES,,MAYBE,ignored',
        "note,YES,Application,,Security.Read,,PRE-APPROVED,,YES,ignored",
        "note,YES,Application,,Stopped.Read,YES,YES,TRUE,,ignored",
        "",
        "note,BAD,Application,,Repeat.Read,YES,YES,,,ignored",
        "note,,Application,,Repeat.Read,YES,YES,,,ignored",
        "note,,Application,,Invalid.Read,BAD,BAD,,,ignored",
        "note,,Application,,,YES,YES,,,ignored",
        "note,,,,,YES,YES,,,ignored",
        "",
      ].join("\r\n"),
    ),
    writeFile(
      join(dir, "canonical.csv"),
      [
        header,
        "Data.Read,Application,YES,,YES,",
        "Security.Read,Application,,YES,PRE-APPROVED,",
        "Stopped.Read,Application,YES,YES,YES,TRUE",
        "Repeat.Read,Application,YES,BAD,YES,",
        "Repeat.Read,Application,YES,,YES,",
        "Invalid.Read,Application,BAD,,BAD,",
        ",Application,YES,,YES,",
        ",,YES,,YES,",
        "",
      ].join("\r\n"),
    ),
    writeFile(
      dotenv,
      [
        "PERMISSIONS_RAW_DIR=./raw",
        "PERMISSIONS_OUTPUT_NAME=mapped",
        "PERMISSIONS_APPROVALS_CSV=./mapped.csv",
        `${columnMapSetting}='${map}'`,
        "SQLITE_PATH=./catalog.sqlite",
        "",
      ].join("\n"),
    ),
  ]);

  const env = { ...process.env };
  for (const key of [
    "PERMISSIONS_RAW_DIR",
    "PERMISSIONS_OUTPUT_NAME",
    "PERMISSIONS_CONFIG",
    "PERMISSIONS_APPROVALS_CSV",
    columnMapSetting,
    "SQLITE_PATH",
  ]) {
    delete env[key];
  }
  const prepare = [
    "--env-file-if-exists=.env",
    join(root, "scripts/prepare-data.mjs"),
  ];
  const cli = join(root, "apps/api/dist/catalog-cli.js");
  const publish = join(root, "catalog/etl/src/export/run-publication.mjs");
  const exportArgs = [
    "--env-file-if-exists=.env",
    publish,
    "export",
    "--output",
    release,
    "--generated-at",
    generatedAt,
  ];
  const run = (args, overrides) => command(args, { ...env, ...overrides }, dir);

  const diagnostics = [
    'Warning: Invalid approval values for ["Repeat.Read","Application"]: securityApproval.',
    'Warning: Invalid approval values for ["Invalid.Read","Application"]: dpApproval, ownerApproval.',
    'Warning: Invalid approval key ["","Application"]. Expected a non-blank permValue and permLevel of Application or Delegated.',
    'Warning: Invalid approval key ["",""]. Expected a non-blank permValue and permLevel of Application or Delegated.',
    'Warning: Duplicate approval CSV key ["Repeat.Read","Application"] (2 records).',
  ].join("\n");
  assert.equal((await run(prepare)).stderr.trim(), diagnostics);
  assert.equal(parseEnv(await readFile(dotenv, "utf8"))[columnMapSetting], map);
  await run([cli, "migrate"]);
  const imported = await run([cli, "import"]);
  assert.equal(imported.stderr.trim(), diagnostics);
  assert.equal(JSON.parse(imported.stdout).definitionCount, names.length);
  assert.equal((await run(exportArgs)).stderr.trim(), diagnostics);
  await run([publish, "verify", "--output", release]);

  const { http, database } = await openApi(t, db);
  const json = jsonReader(release);
  const apiPermissions = await http.permissions(firstResource);
  assertReaderParity(apiPermissions, await json.permissions(firstResource));
  assert.deepEqual(
    new Map(
      apiPermissions.items.map(({ value, definitions }) => [
        value,
        approvals(definitions[0]),
      ]),
    ),
    new Map([
      ["Data.Read", [true, false, true]],
      ["Security.Read", [false, true, false]],
      ["Stopped.Read", unknown],
      ["Repeat.Read", unknown],
      ["Invalid.Read", unknown],
    ]),
  );

  const pointer = join(release, "current.json");
  const mappedPointer = await readFile(pointer);
  const shell = {
    PERMISSIONS_APPROVALS_CSV: "./canonical.csv",
    [columnMapSetting]: "{}",
  };
  assert.equal((await run(prepare, shell)).stderr.trim(), diagnostics);
  assert.equal(
    JSON.parse((await run([cli, "import"], shell)).stdout).reused,
    true,
  );
  await run(exportArgs, shell);
  assert.deepEqual(await readFile(pointer), mappedPointer);

  const activeVersions = () =>
    database.query(
      "SELECT id, resourceId FROM catalog_import WHERE active = 1",
    );
  const before = await activeVersions();
  const selectedEnv = await readFile(dotenv);
  const prepared = (await readdir(join(dir, "data"))).sort();
  const mappedCsv = join(dir, "mapped.csv");
  await writeFile(
    mappedCsv,
    (await readFile(mappedCsv, "utf8")) + "private-row\r\n",
  );
  for (const args of [prepare, [cli, "import"], exportArgs]) {
    await assert.rejects(run(args), (error) => {
      assert.equal(error.code, 1);
      assert.equal(error.stderr.trim(), fieldCountError);
      return true;
    });
  }
  assert.deepEqual(await readFile(dotenv), selectedEnv);
  assert.deepEqual((await readdir(join(dir, "data"))).sort(), prepared);
  assert.deepEqual(await activeVersions(), before);
  assert.deepEqual(await readFile(pointer), mappedPointer);
});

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
  const { http, database, newClient } = await openApi(t, commands.db);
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
  // 同一实例保留旧审批，新实例读取刚导入的版本并与刷新后的 JSON 对照。
  assert.deepEqual(await http.detail(firstResource, "Typed.Read"), afterFailure);
  const updated = await newClient().detail(firstResource, "Typed.Read");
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
  const approvalColumns = fields.map((field) => `${field} AS ${field}`);
  const [row] = await database.query(
    `SELECT versionId, definition, ${approvalColumns.join(", ")} FROM catalog_definition`,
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
  const { resources } = JSON.parse(await readFile(config, "utf8"));
  const models = buildCatalogBatch(
    await loadPermissionsSources({ configPath: config }),
  );
  assert.deepEqual(
    models.map(({ resource, source }) => ({
      resourceId: resource.resourceId,
      source,
    })),
    resources.map(({ appId, fileName, sha256 }) => ({
      resourceId: appId,
      source: { fileName, sha256 },
    })),
  );
  const commands = catalogCommands(await workspace(t), { config, csv });
  await commands.migrate();
  const imported = JSON.parse((await commands.import()).stdout);
  assert.equal(imported.definitionCount, 1917);
  await commands.export();
  await commands.verify();
  const { http } = await openApi(t, commands.db);
  const json = jsonReader(commands.release);
  const [graph, powerBi, sharePoint] = resources.map(({ appId }) => appId);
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
