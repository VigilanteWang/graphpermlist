import { test, expect, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import type { CatalogApiResourceListResponse } from "../../common/contracts/src/index.js";
import {
  checkApprovals,
  trackExternalRequests,
  usingExample,
} from "./approval-assertions.js";
import { expectHomeContent, homeTitle } from "./home-assertions.js";

test.use({ timezoneId: "Asia/Shanghai" });

const api =
  "http://127.0.0.1:" + (process.env.CATALOG_TEST_API_PORT ?? 3000) + "/api/v1";
const config = "/sites/catalog/Shared%20Documents/source.json";
const other = "/sites/public/library";
const jsonConfig = { source: "json", manifestPath: "publication/current.json" };
const secureApi = "https://catalog-api.example.test/api/v1";
let temp: string;
let bundle: string;
let releases: { snapshot: string; artifactSha256: string }[] = [];
const run = promisify(execFile);

test.beforeAll(async () => {
  const dist = resolve("apps/spfx/dist");
  const metadata = JSON.parse(
    await readFile(
      join(dist, "125b85bf-862e-4c47-b499-c56fc875169c.manifest.json"),
      "utf8",
    ),
  );
  bundle = join(
    dist,
    metadata.loaderConfig.scriptResources[metadata.loaderConfig.entryModuleId]
      .path,
  );
  temp = await mkdtemp(join(tmpdir(), "catalog-spfx-config-"));
  const commercial = resolve("data/commercial");
  const manifest = JSON.parse(
    await readFile(join(commercial, "catalog-resources.json"), "utf8"),
  );
  const graph = manifest.resources[0];
  const singleConfig = join(temp, "graph-only.json");
  await cp(join(commercial, graph.fileName), join(temp, graph.fileName));
  await writeFile(singleConfig, JSON.stringify({ resources: [graph] }));
  releases = [];
  for (const [i, date] of ["2026-11-19", "2026-11-20"].entries()) {
    const dir = join(temp, String(i));
    const args = ["catalog/etl/src/export/run-publication.mjs"];
    const env = {
      ...process.env,
      PERMISSIONS_CONFIG: i === 0 ? singleConfig : "",
    };
    await run(
      process.execPath,
      [
        ...args,
        "export",
        "--output",
        dir,
        "--generated-at",
        date + "T00:00:00.000Z",
      ],
      { env },
    );
    await run(process.execPath, [...args, "verify", "--output", dir], { env });
    releases.push(
      JSON.parse(await readFile(join(dir, "current.json"), "utf8")),
    );
  }
});
test.afterAll(async () => {
  if (temp) await rm(temp, { recursive: true, force: true });
});

async function openHost(page: Page) {
  await page.route("**/stage4-web-part.js", (route) =>
    route.fulfill({ path: bundle, contentType: "text/javascript" }),
  );
  await page.goto("/@fs" + resolve("tests/browser/spfx-host.html"));
  await page.waitForFunction(() => !!window.spfx);
}
async function mount(page: Page, id: string, catalogConfigPath?: string) {
  await page.evaluate((args) => window.spfx.mount(args.id, args.properties), {
    id,
    properties: { apiBaseUrl: api, catalogConfigPath },
  });
}
const home = (page: Page, id: string) =>
  page
    .locator("#" + id)
    .getByRole("button", { name: "Browse Microsoft Graph" });
const reads = (page: Page) => page.evaluate(() => window.spfx.reads());

test("packaged Web Part shows Home content and supports keyboard navigation in a narrow container", async ({
  page,
  request,
}) => {
  const response = await request.get(api + "/resources");
  expect(response.ok()).toBeTruthy();
  const resources: CatalogApiResourceListResponse = await response.json();
  expect(resources.dataState).toBe("ready");

  await openHost(page);
  await mount(page, "narrow");
  const part = page.locator("#narrow");
  await part.evaluate((el) => {
    el.style.width = "320px";
  });
  await expectHomeContent(part, resources.items);
  await expect.poll(() => part.evaluate((el) => el.scrollWidth)).toBe(320);

  const nav = part.getByRole("navigation", { name: "Resources" });
  await expect(nav.locator("time")).toBeVisible();
  await expect(
    nav.getByRole("button", { name: "Refresh snapshot" }),
  ).toHaveCount(0);
  const cards = part.getByRole("group", { name: "API resources" });
  for (const { displayName } of resources.items) {
    await cards
      .getByRole("button", {
        name: `Browse ${homeTitle(displayName)}`,
        exact: true,
      })
      .press("Enter");
    await expect(
      part.getByRole("heading", { name: displayName, exact: true }),
    ).toBeFocused();
    await expect(
      nav.getByRole("button", { name: displayName, exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await nav.getByRole("button", { name: "Home", exact: true }).press("Space");
  }
  await expect(
    part.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
});

test("packaged Web Part isolates direct API and configured clients, rereads config on page reload", async ({
  page,
  request,
}) => {
  let useJson = false;
  await page.route("**" + config, (route) =>
    route.fulfill({
      json: useJson ? jsonConfig : { source: "api", apiBaseUrl: secureApi },
    }),
  );
  const apiCalls: string[] = [];
  await page.route(secureApi + "/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1", "") + url.search;
    expect(await route.request().headerValue("cookie")).toBeNull();
    expect(await route.request().headerValue("authorization")).toBeNull();
    apiCalls.push(path);
    const response = await request.get(api + path);
    await route.fulfill({
      response,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": new URL(page.url()).origin,
      },
    });
  });
  await page.route("**/publication/*", (route) => {
    const file = basename(new URL(route.request().url()).pathname);
    return route.fulfill({
      path: join(temp, "1", file),
      contentType: "application/json",
    });
  });
  await page.route("**" + other + "/source.json", (route) =>
    route.fulfill({ json: jsonConfig }),
  );
  await openHost(page);
  await mount(page, "direct-api");
  await mount(page, "configured", "Shared Documents/source.json");
  await expect(home(page, "direct-api")).toBeVisible();
  await expect(home(page, "configured")).toBeVisible();
  await mount(page, "json", other + "/source.json");
  await expect(home(page, "json")).toBeVisible();
  await home(page, "configured").press("Enter");
  await expect(
    page
      .locator("#configured")
      .getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
  expect(apiCalls.filter((path) => path.endsWith("/families"))).toHaveLength(0);
  await expect(home(page, "direct-api")).toBeVisible();
  await expect(home(page, "json")).toBeVisible();
  expect(
    (await reads(page))
      .filter((row) => row.id !== "json")
      .map((row) => row.path),
  ).toEqual([config]);
  expect((await reads(page)).filter((row) => row.id === "json")).toHaveLength(
    3,
  );
  const details: string[] = [];
  await home(page, "json").click();
  for (const id of ["configured", "json"]) {
    const part = page.locator("#" + id);
    await part
      .getByRole("button", { name: "Open Exchange", exact: true })
      .click();
    await part
      .getByRole("textbox", { name: "Search permissions" })
      .fill("Mail.Read");
    await part.getByRole("button", { name: "Mail.Read", exact: true }).click();
    const dialog = part.getByRole("dialog", { name: "Mail.Read details" });
    await expect(dialog).toContainText("570282fd-fa5c-430d-a7fd-fc8dc98a9dca");
    details.push(await dialog.innerText());
    await page.keyboard.press("Escape");
  }
  expect(details[0]).toEqual(details[1]);
  expect((await reads(page)).filter((row) => row.id === "json")).toHaveLength(
    3,
  );
  expect(apiCalls.filter((path) => path.endsWith("/families"))).toHaveLength(0);
  useJson = true;
  await page.reload();
  await page.waitForFunction(() => !!window.spfx);
  await mount(page, "configured", "Shared Documents/source.json");
  await expect(home(page, "configured")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh snapshot" }),
  ).toBeVisible();
  const count = apiCalls.length;
  await home(page, "configured").click();
  const exchange = page.getByRole("button", {
    name: "Open Exchange",
    exact: true,
  });
  await expect(exchange).toBeVisible();
  await page.evaluate(() => window.spfx.theme("configured"));
  await expect(exchange).toBeVisible();
  const rows = await reads(page);
  expect(rows.map((row) => row.path)).toEqual([
    config,
    config.replace("source.json", "publication/current.json"),
    config.replace("source.json", "publication/" + releases[1].snapshot),
  ]);
  expect(
    rows.every(
      (row) =>
        row.cache === "no-store" &&
        row.credentials === "same-origin" &&
        row.redirect === "error",
    ),
  ).toBeTruthy();
  expect(apiCalls).toHaveLength(count);
});

test("SharePoint snapshot refresh retains valid data on failure and rolls back to verified schema 6", async ({
  page,
}) => {
  let active = 1;
  let oldSchema = false;
  await page.route("**" + other + "/source.json", (route) =>
    route.fulfill({ json: jsonConfig }),
  );
  await page.route("**" + other + "/publication/*", (route) => {
    const file = basename(new URL(route.request().url()).pathname);
    if (file === "current.json")
      return route.fulfill({
        json: oldSchema
          ? { ...releases[active], schemaVersion: 3 }
          : releases[active],
      });
    const release = releases.findIndex((r) => r.snapshot === file);
    return route.fulfill({
      path: join(temp, String(release), file),
      contentType: "application/json",
    });
  });
  await openHost(page);
  await mount(page, "json", other + "/source.json");
  const cards = page
    .getByRole("group", { name: "API resources" })
    .getByRole("button");
  await expect(cards).toHaveCount(3);
  const nav = page.getByRole("navigation", { name: "Resources" });
  const lastUpdate = nav.getByText(/^Updated:/);
  await expect(lastUpdate).toHaveText("Updated: 2026-11-20 08:00");
  oldSchema = true;
  const refresh = nav.getByRole("button", { name: "Refresh snapshot" });
  await refresh.click();
  await expect(page.getByRole("alert")).toContainText(
    "schema version is not supported",
  );
  await expect(home(page, "json")).toBeVisible();
  await expect(cards).toHaveCount(3);
  await expect(lastUpdate).toHaveText("Updated: 2026-11-20 08:00");
  oldSchema = false;
  active = 0;
  await refresh.focus();
  await refresh.press("Enter");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect
    .poll(async () => (await reads(page)).at(-1)?.path)
    .toContain(releases[0].snapshot);
  // A successful refresh updates Home and preserves the keyboard focus.
  await expect(cards).toHaveCount(1);
  await expect(home(page, "json")).toBeVisible();
  await expect(lastUpdate).toHaveText("Updated: 2026-11-19 08:00");
  await expect(refresh).toBeFocused();
  expect((await reads(page)).map((row) => row.path.split("/").at(-1))).toEqual([
    "source.json",
    "current.json",
    releases[1].snapshot,
    "current.json",
    "current.json",
    releases[0].snapshot,
  ]);
});

test("configuration errors retry only the configured file and block invalid locations before file access", async ({
  page,
}) => {
  type Reply = {
    status?: number;
    contentType?: string;
    body?: string;
    json?: unknown;
  };
  let response: Reply = { status: 401 };
  await page.route("**" + config, (route) => route.fulfill(response));
  const apiCalls: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/v1/")) apiCalls.push(req.url());
  });
  await openHost(page);
  await mount(page, "invalid", "Shared Documents/source.json");
  const error = page.getByRole("alert");
  const retry = page.getByRole("button", { name: "Retry configuration" });
  await expect(error).toContainText("denied");
  const failures: [Reply, RegExp][] = [
    [{ status: 403 }, /denied/],
    [{ status: 404 }, /not found/],
    [{ contentType: "text/html", body: "<html>Login</html>" }, /HTML/],
    [{ json: { source: "database" } }, /configuration/],
    [{ json: { source: "api" } }, /configuration/],
    [{ json: { ...jsonConfig, apiBaseUrl: secureApi } }, /configuration/],
    [
      { json: { source: "api", apiBaseUrl: "http://api.example.test" } },
      /HTTPS/,
    ],
    ...[
      "../other.json",
      "%2e%2e/demo",
      "https://other.example.test/file",
      "/sites/elsewhere/file",
      "sub%2fother",
      "x/\t../file",
    ].map((manifestPath): [Reply, RegExp] => [
      { json: { source: "json", manifestPath } },
      /path|directory/i,
    ]),
  ];
  for (const [reply, message] of failures) {
    response = reply;
    const received = page.waitForResponse(
      (r) => new URL(r.url()).pathname === config,
    );
    await retry.click();
    await received;
    await expect(error).toContainText(message);
  }
  expect((await reads(page)).every((row) => row.path === config)).toBeTruthy();
  const requests = (await reads(page)).length;
  for (const path of [
    "//other.example.test/file",
    "../other.json",
    "/\t/other.example.test/file",
    "%252e%252e/source.json",
  ]) {
    await mount(page, "invalid", path);
    await expect(error).toContainText(/path|directory/i);
  }
  expect(await reads(page)).toHaveLength(requests);
  expect(apiCalls).toEqual([]);
  response = { json: jsonConfig };
  await page.route("**/publication/current.json", (route) =>
    route.fulfill({ status: 404 }),
  );
  await mount(page, "invalid", "Shared Documents/source.json");
  await expect(page.getByText(/Catalog file was not found/)).toBeVisible();
  await expect(retry).toHaveCount(0);
  const configReads = (await reads(page)).filter(
    (r) => r.path === config,
  ).length;
  await page.route("**/publication/current.json", (route) =>
    route.fulfill({ json: { schemaVersion: 1 } }),
  );
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText(/schema version is not supported/)).toBeVisible();
  expect((await reads(page)).filter((r) => r.path === config)).toHaveLength(
    configReads,
  );
});

test("late configuration replies after a property edit or disposal cannot start a second client", async ({
  page,
}) => {
  await page.route("**" + config, (route) =>
    route.fulfill({ json: jsonConfig }),
  );
  await openHost(page);
  await page.evaluate((path) => window.spfx.delay(path), config);
  await mount(page, "first", "Shared Documents/source.json");
  await mount(page, "second", "Shared Documents/source.json");
  await expect.poll(async () => (await reads(page)).length).toBe(2);
  await mount(page, "first");
  await page.evaluate(() => window.spfx.dispose("second"));
  await expect(home(page, "first")).toBeVisible();
  await page.evaluate(() => window.spfx.resume());
  await expect
    .poll(async () => (await reads(page)).filter((row) => row.aborted).length)
    .toBe(2);
  await expect(page.locator("#second")).toBeEmpty();
  await expect(home(page, "first")).toBeVisible();
  expect(await reads(page)).toHaveLength(2);
});

for (const source of ["api", "json"]) {
  test(`spfx ${source} displays per-definition approvals with local icons`, async ({
    page,
  }) => {
    test.skip(!usingExample, "Select the commercial approval example CSV");
    const external = trackExternalRequests(page);
    await page.route("**" + config, (route) =>
      route.fulfill({ json: jsonConfig }),
    );
    await page.route("**/publication/*", (route) =>
      route.fulfill({
        path: join(
          temp,
          "1",
          basename(new URL(route.request().url()).pathname),
        ),
        contentType: "application/json",
      }),
    );
    await openHost(page);
    await mount(
      page,
      "approvals",
      source === "json" ? "Shared Documents/source.json" : undefined,
    );
    await checkApprovals(page);
    expect(external).toEqual([]);
  });
}
