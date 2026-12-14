/** 生成隔离的 SQLite 目录样本并测量目录读取性能。 */
import assert from "node:assert/strict";
import { fork, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { performance, PerformanceObserver } from "node:perf_hooks";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const graph = "00000003-0000-0000-c000-000000000000";
const g = "/" + graph;
const filter =
  "category=exchange&family=Mail&permissionType=Delegated&adminConsentRequired=false";
const routes = {
  home: "",
  categories: g + "/categories",
  broad: g + "/categories?q=read",
  scoped: g + "/categories?q=read&" + filter,
  families: g + "/families",
  exchange: g + "/permissions?category=exchange",
  mail: g + "/permissions?" + filter,
  familyOnly: g + "/permissions?family=Mail",
  detail: g + "/permissions/User.Read?permissionType=Delegated",
};
const [modeOrCurrent, historyOrChildRepo, sourceOrChildDB, reportOrPort] =
  process.argv.slice(2);
const script = fileURLToPath(import.meta.url);

if (modeOrCurrent === "--server") {
  const repo = resolve(historyOrChildRepo);
  const require = createRequire(join(repo, "package.json"));
  process.env.SQLITE_PATH = resolve(sourceOrChildDB);
  const Driver = require("better-sqlite3");
  const prepare = Driver.prototype.prepare;
  let queries;
  Driver.prototype.prepare = function (sql) {
    const statement = prepare.call(this, sql);
    if (!/^\s*(SELECT|WITH)\b/i.test(sql)) return statement;
    const all = statement.all;
    statement.all = function (...parameters) {
      const rows = all.apply(this, parameters);
      queries?.push({ sql, parameters, rows: rows.length });
      return rows;
    };
    return statement;
  };
  require("@nestjs/common").Logger.overrideLogger(false);
  const { createApp } = require(join(repo, "apps/api/dist/bootstrap.js"));
  const app = await createApp();
  await app.listen(Number(reportOrPort), "127.0.0.1");
  let gc = [];
  let cpuStart;
  let heapStart;
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) gc.push(entry.duration);
  });
  observer.observe({ entryTypes: ["gc"] });
  process.on("message", async ({ command, id }) => {
    let response;
    if (command === "trace") queries = [];
    if (command === "traced") {
      response = queries;
      queries = undefined;
    }
    if (command === "start") {
      global.gc();
      await new Promise(setImmediate);
      await new Promise(setImmediate);
      gc = [];
      heapStart = process.memoryUsage();
      cpuStart = process.cpuUsage();
    }
    if (command === "end") {
      await new Promise(setImmediate);
      const cpu = process.cpuUsage(cpuStart);
      const heapEnd = process.memoryUsage();
      response = {
        cpuMs: (cpu.user + cpu.system) / 1000,
        heapStart: heapStart.heapUsed,
        heapEnd: heapEnd.heapUsed,
        rssStart: heapStart.rss,
        rssEnd: heapEnd.rss,
        gcCount: gc.length,
        gcMs: gc.reduce((sum, ms) => sum + ms, 0),
      };
    }
    if (command === "close") {
      observer.disconnect();
      await app.close();
      process.disconnect();
      return;
    }
    process.send({ id, response });
  });
  process.send({ ready: true });
} else {
  assert.ok(
    reportOrPort,
    "Usage: node read-benchmark.mjs CURRENT_REPO HISTORICAL_REPO_OR_- DEFAULT_SQLITE OUTPUT_JSON",
  );
  const repo = resolve(modeOrCurrent);
  const historic =
    historyOrChildRepo === "-" ? undefined : resolve(historyOrChildRepo);
  const report = resolve(reportOrPort);
  const source = resolve(sourceOrChildDB);
  const output = mkdtempSync(join(tmpdir(), "catalog-growth-"));
  const require = createRequire(join(repo, "package.json"));
  const Driver = require("better-sqlite3");
  const current = join(output, "default.sqlite");
  copyFileSync(source, current);
  const baselineDB = new Driver(current, { readonly: true });
  const activeGraph = baselineDB
    .prepare("SELECT id FROM catalog_import WHERE active=1 AND resourceId=?")
    .pluck()
    .get(graph);
  baselineDB.close();

  function createDataset(name, mutate, from = current) {
    const path = join(output, name + ".sqlite");
    copyFileSync(from, path);
    const db = new Driver(path);
    const start = performance.now();
    db.transaction(() => mutate(db))();
    const buildMs = performance.now() - start;
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    db.close();
    console.error(
      name,
      "sqlite bytes",
      statSync(path).size,
      "copy modifications ms",
      buildMs,
    );
    return { path, buildMs };
  }

  /** 复制完整的导入版本，供历史版本和 resource 扩展场景使用。 */
  function cloneVersion(db, version, resource, newVersion, active) {
    db.prepare("INSERT OR IGNORE INTO catalog_resource VALUES(?)").run(
      resource,
    );
    // 审批摘要与下面按原顺序复制的 definition 审批值对应。
    db.prepare(
      `INSERT INTO catalog_import (id,resourceId,displayName,active,classificationHash,source,browseMode,approvalHash)
      SELECT ?,?,displayName,?,classificationHash,source,browseMode,approvalHash
      FROM catalog_import WHERE id=?`,
    ).run(newVersion, resource, active, version);
    db.prepare(
      "INSERT INTO catalog_category SELECT ?,category,displayName,description FROM catalog_category WHERE versionId=?",
    ).run(newVersion, version);
    db.prepare(
      "INSERT INTO catalog_family SELECT ?,family,category FROM catalog_family WHERE versionId=?",
    ).run(newVersion, version);
    db.prepare(
      `INSERT INTO catalog_definition
      (versionId,permissionType,id,value,category,family,definition,rawDefinition,
      DPApprovalRequired,securityApprovalRequired,OwnerApprovalRequired)
      SELECT ?,permissionType,id,value,category,family,definition,rawDefinition,
        DPApprovalRequired,securityApprovalRequired,OwnerApprovalRequired
      FROM catalog_definition WHERE versionId=? ORDER BY rowid`,
    ).run(newVersion, version);
  }

  const definitions = createDataset("definitions-10x", (db) => {
    const members = db
      .prepare(
        "SELECT * FROM catalog_definition WHERE versionId=? ORDER BY rowid",
      )
      .all(activeGraph);
    const insert = db.prepare(`INSERT INTO catalog_definition
      (versionId,permissionType,id,value,category,family,definition,rawDefinition)
      VALUES(@versionId,@permissionType,@id,@value,@category,@family,@definition,@rawDefinition)`);
    // Keep detail selective while scaling rows and preserving category/family proportions.
    for (let index = 1; index < 10; index++) {
      for (const member of members) {
        const id = randomUUID();
        const value = member.value + ".Benchmark" + index;
        insert.run({
          ...member,
          id,
          value,
          definition: JSON.stringify({ ...JSON.parse(member.definition), id }),
          rawDefinition: JSON.stringify({
            ...JSON.parse(member.rawDefinition),
            id,
            value,
          }),
        });
      }
    }
  });
  const histories = createDataset("history-10x", (db) => {
    for (let i = 1; i < 10; i++)
      cloneVersion(db, activeGraph, graph, randomUUID(), 0);
  });
  const resources = createDataset("resources-10x", (db) => {
    const versions = db
      .prepare("SELECT id FROM catalog_import WHERE active=1")
      .pluck()
      .all();
    for (let i = 1; i < 10; i++) {
      for (const version of versions)
        cloneVersion(db, version, randomUUID(), randomUUID(), 1);
    }
  });
  const familyGrowth = createDataset("more-families-same-definitions", (db) => {
    const members = db
      .prepare(
        "SELECT rowid,category,family FROM catalog_definition WHERE versionId=? ORDER BY rowid",
      )
      .all(activeGraph);
    const insert = db.prepare(
      "INSERT INTO catalog_family(versionId,category,family) VALUES(?,?,?)",
    );
    const update = db.prepare(
      "UPDATE catalog_definition SET family=? WHERE rowid=?",
    );
    for (const { rowid, category, family } of members) {
      if (family === "Mail") continue;
      const newFamily = family + ".Benchmark" + rowid;
      insert.run(activeGraph, category, newFamily);
      update.run(newFamily, rowid);
    }
    db.prepare(
      `DELETE FROM catalog_family WHERE versionId=? AND NOT EXISTS (
      SELECT 1 FROM catalog_definition entry WHERE entry.versionId=catalog_family.versionId AND
        entry.category=catalog_family.category AND entry.family=catalog_family.family
    )`,
    ).run(activeGraph);
  });
  const indexes = {
    categoryIndex:
      "CREATE INDEX benchmark_scope ON catalog_definition(versionId,category,family)",
    familyIndex:
      "CREATE INDEX benchmark_family ON catalog_definition(versionId,family)",
  };
  const categoryIndex = createDataset(
    "category-index",
    (db) => db.exec(indexes.categoryIndex),
    definitions.path,
  );
  const familyIndex = createDataset(
    "family-index",
    (db) => db.exec(indexes.familyIndex),
    definitions.path,
  );
  const scenarios = [
    ...(historic
      ? [{ name: "PR19", repo: historic, path: current, sample: 120, routes }]
      : []),
    { name: "main", repo, path: current, sample: 120, routes },
    { name: "definitions", repo, ...definitions, sample: 48, routes },
    {
      name: "resources",
      repo,
      ...resources,
      sample: 48,
      routes: { home: routes.home, detail: routes.detail },
    },
    {
      name: "families",
      repo,
      ...familyGrowth,
      sample: 48,
      routes: {
        families: routes.families,
        categories: routes.categories,
        familyOnly: routes.familyOnly,
      },
    },
    {
      name: "history",
      repo,
      ...histories,
      sample: 48,
      routes: {
        home: routes.home,
        broad: routes.broad,
        familyOnly: routes.familyOnly,
        detail: routes.detail,
      },
    },
    {
      name: "categoryIndex",
      repo,
      ...categoryIndex,
      sample: 48,
      routes: {
        broad: routes.broad,
        scoped: routes.scoped,
        exchange: routes.exchange,
        familyOnly: routes.familyOnly,
      },
    },
    {
      name: "familyIndex",
      repo,
      ...familyIndex,
      sample: 48,
      routes: {
        scoped: routes.scoped,
        mail: routes.mail,
        familyOnly: routes.familyOnly,
      },
    },
  ];

  function scenarioCounts(path) {
    const db = new Driver(path, { readonly: true });
    try {
      return db
        .prepare(
          `SELECT
        (SELECT COUNT(*) FROM catalog_resource) AS resources,
        (SELECT COUNT(*) FROM catalog_import WHERE active=0) AS historicalVersions,
        (SELECT COUNT(*) FROM catalog_definition WHERE versionId=?) AS graphDefinitions,
        (SELECT COUNT(*) FROM catalog_family WHERE versionId=?) AS graphFamilies,
        (SELECT COUNT(*) FROM catalog_definition d JOIN catalog_import i ON i.id=d.versionId WHERE i.active=1) AS activeDefinitions`,
        )
        .get(activeGraph, activeGraph);
    } finally {
      db.close();
    }
  }

  function percentile(numbers, p) {
    const sorted = numbers.toSorted((a, b) => a - b);
    return sorted[Math.ceil(p * sorted.length) - 1];
  }

  async function run(scenario) {
    const port = Number(process.env.CATALOG_BENCH_PORT ?? 3373);
    const child = fork(
      script,
      ["--server", scenario.repo, scenario.path, String(port)],
      {
        execArgv: ["--expose-gc"],
        stdio: ["ignore", "ignore", "inherit", "ipc"],
      },
    );
    let id = 0;
    const task = (command) =>
      new Promise((result, fail) => {
        const request = ++id;
        function reply(message) {
          if (message.id !== request) return;
          child.off("message", reply);
          result(message.response);
        }
        child.on("message", reply);
        child.send({ id: request, command }, (error) => {
          if (error) fail(error);
        });
      });
    const origin = "http://127.0.0.1:" + port + "/api/v1/resources";
    const db = new Driver(scenario.path, { readonly: true });
    async function request(path) {
      const start = performance.now();
      const response = await fetch(origin + path);
      assert.equal(
        response.status,
        200,
        await (response.ok ? undefined : response.text()),
      );
      return {
        body: Buffer.from(await response.arrayBuffer()),
        ms: performance.now() - start,
      };
    }
    const routeResults = {};
    try {
      await new Promise((pass, fail) => {
        child.once("message", pass);
        child.once("exit", (code) =>
          fail(new Error("Server exited during startup: " + code)),
        );
      });
      for (const [route, path] of Object.entries(scenario.routes)) {
        const captures = await task("trace").then(() => request(path));
        const queries = await task("traced");
        const compressionStart = performance.now();
        const compressed = gzipSync(captures.body);
        const compressionMs = performance.now() - compressionStart;
        const results = [];
        for (const concurrency of [1, 8, 32]) {
          await Promise.all(
            Array.from({ length: concurrency }, () => request(path)),
          );
          await task("start");
          const start = performance.now();
          const times = [];
          let next = 0;
          await Promise.all(
            Array.from({ length: concurrency }, async () => {
              while (next++ < scenario.sample)
                times.push((await request(path)).ms);
            }),
          );
          const elapsed = performance.now() - start;
          results.push({
            concurrency,
            samples: times.length,
            p50Ms: percentile(times, 0.5),
            p95Ms: percentile(times, 0.95),
            throughput: (times.length * 1000) / elapsed,
            ...(await task("end")),
          });
        }
        routeResults[route] = {
          bytes: captures.body.length,
          gzipBytes: compressed.length,
          gzipMs: compressionMs,
          sqlCount: queries.length,
          driverRows: queries.reduce((sum, query) => sum + query.rows, 0),
          queries: queries.map(({ sql, parameters, rows }) => ({
            sql,
            parameters,
            rows,
            explain: db
              .prepare("EXPLAIN QUERY PLAN " + sql)
              .all(...parameters)
              .map((step) => step.detail),
          })),
          results,
        };
        console.error(
          scenario.name,
          route,
          routeResults[route].sqlCount,
          routeResults[route].driverRows,
          results.map(({ p95Ms }) => +p95Ms.toFixed(2)),
        );
      }
      return {
        bytes: statSync(scenario.path).size,
        buildMs: scenario.buildMs,
        counts: scenarioCounts(scenario.path),
        routes: routeResults,
      };
    } finally {
      db.close();
      if (child.connected) child.send({ command: "close" });
      if (child.exitCode === null)
        await new Promise((done) => child.once("exit", done));
    }
  }

  // 同构的合成输入经过生产 CLI 的源校验、分类及事务写入。启动与退出纳入墙钟时间。
  function importSample() {
    const paths = join(output, "input");
    mkdirSync(paths);
    const realSource = JSON.parse(
      readFileSync(
        join(repo, "data/commercial/commercial-graph-permlist.json"),
        "utf8",
      ),
    );
    for (const field of ["appRoles", "oauth2PermissionScopes"]) {
      const original = realSource[field];
      for (let i = 1; i < 10; i++) {
        realSource[field] = realSource[field].concat(
          original.map((entry) => ({
            ...entry,
            id: randomUUID(),
            value: entry.value + ".Benchmark" + i,
          })),
        );
      }
    }
    const sourceBytes = JSON.stringify(realSource);
    const filename = "graph-permissions.json";
    const manifest = join(paths, "catalog-resources.json");
    writeFileSync(join(paths, filename), sourceBytes);
    writeFileSync(
      manifest,
      JSON.stringify({
        resources: [
          {
            appId: graph,
            fileName: filename,
            sha256: createHash("sha256").update(sourceBytes).digest("hex"),
            classification: { mode: "graph" },
          },
        ],
      }),
    );
    const cli = join(repo, "apps/api/dist/catalog-cli.js");
    const overview = {};
    for (const [name, index] of Object.entries({
      unchanged: null,
      ...indexes,
    })) {
      overview[name] = [];
      for (let repeat = 0; repeat < 3; repeat++) {
        const file = join(output, "import-" + name + "-" + repeat + ".sqlite");
        const options = {
          cwd: repo,
          env: {
            ...process.env,
            SQLITE_PATH: file,
            PERMISSIONS_CONFIG: manifest,
          },
        };
        execFileSync(process.execPath, [cli, "migrate"], options);
        if (index) {
          const db = new Driver(file);
          db.exec(index);
          db.close();
        }
        const start = performance.now();
        execFileSync(process.execPath, [cli, "import"], options);
        const ms = performance.now() - start;
        const db = new Driver(file);
        overview[name].push({
          wallMs: ms,
          bytes: statSync(file).size,
          definitions: db
            .prepare("SELECT COUNT(*) FROM catalog_definition")
            .pluck()
            .get(),
        });
        db.close();
      }
    }
    return overview;
  }

  const results = {
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      parallelism: availableParallelism(),
    },
    scenarios: {},
  };
  function save() {
    writeFileSync(report, JSON.stringify(results, null, 2) + "\n");
  }
  for (const scenario of scenarios) {
    results.scenarios[scenario.name] = await run(scenario);
    save();
  }
  results.cliImport = importSample();
  const jsonDir = join(repo, "release/permissions/catalog");
  const manifest = JSON.parse(
    readFileSync(join(jsonDir, "current.json"), "utf8"),
  );
  const snapshot = readFileSync(join(jsonDir, manifest.snapshot));
  const start = performance.now();
  const compressed = gzipSync(snapshot);
  results.snapshot = {
    bytes: snapshot.length,
    gzipBytes: compressed.length,
    gzipMs: performance.now() - start,
  };
  save();
}
