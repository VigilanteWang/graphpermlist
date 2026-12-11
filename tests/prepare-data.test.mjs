import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";
import { loadPermissionsSources } from "@graph/catalog-source";

const execute = promisify(execFile);
const script = fileURLToPath(
  new URL("../scripts/prepare-data.mjs", import.meta.url),
);
const commercial = new URL("../data/commercial/", import.meta.url);
const initialEnvironment =
  "SQLITE_PATH=./scratch.sqlite\nPERMISSIONS_CONFIG=./previous.json\n";
const fixture = JSON.parse(
  await readFile(new URL("catalog-resources.json", commercial), "utf8"),
);
const raw = await Promise.all(
  fixture.resources.map(async ({ fileName }) => ({
    ...JSON.parse(await readFile(new URL(fileName, commercial), "utf8")),
    sampleMetadata: "Synthetic field outside the allowlist",
  })),
);

async function workspace(t, environment = initialEnvironment) {
  const directory = await mkdtemp(join(tmpdir(), "prepare-catalog-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, "temp"));
  if (environment !== null)
    await writeFile(join(directory, ".env"), environment);
  return directory;
}

function run(cwd, variables = {}) {
  const env = { ...process.env };
  for (const key of [
    "PERMISSIONS_CONFIG",
    "PERMISSIONS_APPROVALS_CSV",
    "PERMISSIONS_APPROVALS_COLUMN_MAP",
    "PERMISSIONS_RAW_DIR",
    "PERMISSIONS_OUTPUT_NAME",
  ]) {
    delete env[key];
  }
  return execute(process.execPath, ["--env-file-if-exists=.env", script], {
    cwd,
    env: { ...env, ...variables },
  });
}

test("prepares default and custom inputs and selects each new catalog", async (t) => {
  const directory = await workspace(
    t,
    initialEnvironment + "PERMISSIONS_OUTPUT_NAME=21v\n",
  );
  const input = join(directory, "temp", "Download (1).JSON");
  const bytes = JSON.stringify(raw[0]);
  await writeFile(input, bytes);
  await writeFile(join(directory, "temp", ".ignored.json"), "invalid");
  await writeFile(join(directory, "temp", "notes.txt"), "ignored");
  const absoluteInput = join(directory, "new downloads");
  await mkdir(absoluteInput);
  for (const [index, data] of raw.entries()) {
    await writeFile(
      join(absoluteInput, `resource ${index}.json`),
      JSON.stringify(data),
    );
  }

  for (const [folder, variables, count] of [
    ["21v", {}, 1],
    ["21v-2", { PERMISSIONS_RAW_DIR: "new downloads" }, 3],
    ["21v-3", { PERMISSIONS_RAW_DIR: absoluteInput }, 3],
  ]) {
    const relative = `./data/${folder}/catalog-resources.json`;
    const configPath = join(directory, relative);
    const result = await run(directory, variables);
    assert.ok(result.stdout.includes(relative));
    const env = parseEnv(await readFile(join(directory, ".env"), "utf8"));
    assert.equal(env.PERMISSIONS_CONFIG, relative);
    assert.equal(env.SQLITE_PATH, "./scratch.sqlite");
    assert.equal(env.PERMISSIONS_OUTPUT_NAME, "21v");
    const { resources } = JSON.parse(await readFile(configPath, "utf8"));
    const appIds = resources.map(({ appId }) => appId);
    assert.deepEqual(appIds, [...appIds].sort());
    assert.equal((await loadPermissionsSources({ configPath })).length, count);
    for (const {
      appId,
      fileName,
      sha256,
      classification,
      displayName,
    } of resources) {
      const expected = fixture.resources.find((entry) => entry.appId === appId);
      assert.deepEqual(classification, expected.classification);
      assert.equal(displayName, expected.displayName);
      assert.equal(fileName, `permissions-${appId}.json`);
      const written = await readFile(join(directory, "data", folder, fileName));
      assert.equal(createHash("sha256").update(written).digest("hex"), sha256);
      assert.equal(Object.hasOwn(JSON.parse(written), "sampleMetadata"), false);
    }
  }
  assert.equal(await readFile(input, "utf8"), bytes);
  assert.deepEqual((await readdir(join(directory, "data"))).sort(), [
    "21v",
    "21v-2",
    "21v-3",
  ]);
  const firstManifest = join(directory, "data/21v/catalog-resources.json");
  assert.equal(
    (await loadPermissionsSources({ configPath: firstManifest })).length,
    1,
  );
});

test("rejects malformed approvals CSV before publishing a prepared catalog", async (t) => {
  const directory = await workspace(t);
  const csv = join(directory, "approvals.csv");
  await writeFile(
    join(directory, "temp", "graph.json"),
    JSON.stringify(raw[0]),
  );
  const header =
    "permValue,permLevel,dpApproval,securityApproval,ownerApproval,deprecated";
  await writeFile(csv, `${header}\n"Mail.Read,Application,YES,,YES,\n`);
  const variables = {
    PERMISSIONS_OUTPUT_NAME: "21v",
    PERMISSIONS_APPROVALS_CSV: csv,
  };
  await assert.rejects(run(directory, variables), {
    code: 1,
    stderr: "Invalid approval CSV. Check the quoting and delimiters.\n",
  });
  assert.equal(
    await readFile(join(directory, ".env"), "utf8"),
    initialEnvironment,
  );
  assert.deepEqual(await readdir(join(directory, "data")), []);

  await writeFile(
    csv,
    `${header}\nMail.Read,Application,MAYBE,,YES,\nUser.Read,Delegated,,,PRE-APPROVED,\n`,
  );
  const prepared = await run(directory, variables);
  assert.match(
    prepared.stderr,
    /Warning: Invalid approval values for \["Mail\.Read","Application"\]: dpApproval\./,
  );
  assert.match(prepared.stdout, /data\/21v\/catalog-resources\.json/);
});

test("rejects invalid batches while retaining the selected catalog", async (t) => {
  const { oauth2PermissionScopes, ...incomplete } = raw[0];
  for (const [scenario, source, message] of [
    ["invalid JSON", "{", /invalid JSON/],
    ["missing collection", JSON.stringify(incomplete), /all three collections/],
    [
      "duplicate App ID",
      JSON.stringify({ ...raw[0], appId: raw[0].appId.toUpperCase() }),
      /duplicate Resource App ID/,
    ],
    ["symlink", null, /without symbolic links/],
  ]) {
    await t.test(scenario, async (subtest) => {
      const directory = await workspace(subtest);
      const goodFile = join(directory, "temp", "a.json");
      const badFile = join(directory, "temp", "b.json");
      await writeFile(goodFile, JSON.stringify(raw[0]));
      if (source === null) await symlink(goodFile, badFile);
      else await writeFile(badFile, source);
      await assert.rejects(
        run(directory, { PERMISSIONS_OUTPUT_NAME: "21v" }),
        message,
      );
      assert.equal(
        await readFile(join(directory, ".env"), "utf8"),
        initialEnvironment,
      );
      assert.deepEqual(await readdir(join(directory, "data")), []);
    });
  }

  const directory = await workspace(t);
  await assert.rejects(
    run(directory, { PERMISSIONS_OUTPUT_NAME: "../outside" }),
    /folder name/,
  );
  await assert.rejects(
    run(directory, { PERMISSIONS_OUTPUT_NAME: "21v" }),
    /1–32/,
  );
  assert.equal(
    await readFile(join(directory, ".env"), "utf8"),
    initialEnvironment,
  );
});

test("leaves the validated output available if .env cannot be updated", async (t) => {
  const original =
    'MULTILINE="line one\nPERMISSIONS_CONFIG=example line\nline three"\n';
  const directory = await workspace(t, original);
  await writeFile(
    join(directory, "temp", "download.json"),
    JSON.stringify(raw[0]),
  );
  await assert.rejects(
    run(directory, { PERMISSIONS_OUTPUT_NAME: "21v" }),
    /Prepared .*could not update PERMISSIONS_CONFIG/,
  );
  assert.equal(await readFile(join(directory, ".env"), "utf8"), original);
  const configPath = join(directory, "data/21v/catalog-resources.json");
  assert.equal((await loadPermissionsSources({ configPath })).length, 1);
});
