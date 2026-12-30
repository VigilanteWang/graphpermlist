import { checkApiReuse } from "./cache-assertions.js";
import { test, expect, type Locator, type Page } from "@playwright/test";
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
import type { MountOptions } from "./spfx-host.js";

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
async function mount(
  page: Page,
  id: string,
  catalogConfigPath?: string,
  options?: MountOptions,
) {
  await page.evaluate(
    (args) => window.spfx.mount(args.id, args.properties, args.options),
    { id, properties: { apiBaseUrl: api, catalogConfigPath }, options },
  );
}
const home = (page: Page, id: string) =>
  page
    .locator("#" + id)
    .getByRole("button", { name: "Browse Microsoft Graph" });
const reads = (page: Page) => page.evaluate(() => window.spfx.reads());
const navFor = (page: Page, id: string) =>
  page.locator("#" + id).getByRole("navigation", { name: "Resources" });
const toggle = (nav: Locator) =>
  nav.getByRole("button", { name: /^(Collapse|Expand) navigation$/ });

async function resize(page: Page, id: string, width: number) {
  await page.locator("#" + id).evaluate((el, value) => {
    el.style.width = `${value}px`;
  }, width);
}

async function expectDesktop(nav: Locator, collapsed: boolean) {
  await expect(toggle(nav)).toHaveAccessibleName(
    collapsed ? "Expand navigation" : "Collapse navigation",
  );
  await expect(toggle(nav)).toHaveAttribute(
    "aria-expanded",
    String(!collapsed),
  );
  await expect(nav).toHaveCSS("width", collapsed ? "64px" : "200px");
}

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
  await expectHomeContent(part, resources.items, { cloudVisible: false });
  await expect.poll(() => part.evaluate((el) => el.scrollWidth)).toBe(320);

  const nav = navFor(page, "narrow");
  await expect(nav).toHaveCSS("height", "56px");
  await expect(nav).toHaveCSS("flex-direction", "row");
  await expect(nav.locator("time")).toBeHidden();
  await expect(toggle(nav)).toHaveCount(0);
  await expect(
    nav.getByRole("button", { name: "Refresh snapshot" }),
  ).toHaveCount(0);
  const cards = part.getByRole("group", { name: "API resources" });
  const navHome = nav.getByRole("button", { name: "Home", exact: true });
  await expect(navHome.locator("svg")).toBeVisible();
  await expect(navHome.getByText("Home", { exact: true })).toBeHidden();
  const graph = nav.getByRole("button", {
    name: "Microsoft Graph",
    exact: true,
  });
  await graph.press("Enter");
  await expect(
    part.getByRole("heading", { name: "Microsoft Graph", exact: true }),
  ).toBeVisible();
  await expect(graph).toBeFocused();
  await navHome.press("Space");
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
  await resize(page, "narrow", 640);
  await expectDesktop(nav, false);
  await expect(nav.locator("time")).toBeVisible();
  await expect(
    nav.getByRole("button", { name: "Refresh snapshot" }),
  ).toHaveCount(0);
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

const preferencePrefix = "graphpermlist:v1:navCollapsed:";
const unrelatedKey = "test-unrelated-setting";
const accountA = {
  loginName: "test-user-a@example.test",
  isAnonymousGuestUser: false,
};
const accountB = {
  loginName: "test-user-b@example.test",
  isAnonymousGuestUser: false,
};
const instanceX = "instance-x";
const instanceY = "instance-y";

type Fault = "getter" | "read" | "write" | "digest";
type StorageCall =
  | { method: "read" | "remove"; key: string }
  | { method: "write"; key: string; value: string }
  | { method: "clear" | "getter" | "digest" };

declare global {
  interface Window {
    navStorage: {
      calls: StorageCall[];
      entries: () => [string, string | null][];
      seed: (key: string, value: string) => void;
    };
  }
}

async function probeStorage(page: Page, fault?: Fault) {
  await page.addInitScript((failure) => {
    const nativeStorage = window.localStorage;
    const { getItem, setItem, removeItem, clear } = Storage.prototype;
    const calls: StorageCall[] = [];
    window.navStorage = {
      calls,
      entries: () =>
        Object.keys(nativeStorage).map((key) => [
          key,
          getItem.call(nativeStorage, key),
        ]),
      seed: (key, value) => setItem.call(nativeStorage, key, value),
    };
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        calls.push({ method: "getter" });
        if (failure === "getter") throw new Error("Storage access denied");
        return nativeStorage;
      },
    });
    Storage.prototype.getItem = function (key) {
      if (this === nativeStorage) {
        calls.push({ method: "read", key });
        if (failure === "read") throw new Error("Storage read denied");
      }
      return getItem.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (this === nativeStorage) {
        calls.push({ method: "write", key, value });
        if (failure === "write") throw new Error("Storage quota exceeded");
      }
      setItem.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key) {
      if (this === nativeStorage) calls.push({ method: "remove", key });
      removeItem.call(this, key);
    };
    Storage.prototype.clear = function () {
      if (this === nativeStorage) calls.push({ method: "clear" });
      clear.call(this);
    };
    if (failure === "digest") {
      Object.defineProperty(crypto.subtle, "digest", {
        value: async () => {
          calls.push({ method: "digest" });
          throw new Error("Digest unavailable");
        },
      });
    }
  }, fault);
}

const storageCalls = (page: Page) =>
  page.evaluate(() => window.navStorage.calls);
const storageEntries = (page: Page) =>
  page.evaluate(() => window.navStorage.entries());
async function mutations(page: Page) {
  return (await storageCalls(page)).filter(
    ({ method }) =>
      method === "write" || method === "remove" || method === "clear",
  );
}

function preferenceKey(entries: [string, string | null][], instanceId: string) {
  const keys = entries
    .map(([key]) => key)
    .filter((key) => key.startsWith(preferencePrefix));
  expect(keys).toHaveLength(1);
  const [key] = keys;
  if (!key) throw new Error("Expected a persisted preference");
  const [userKey, instance] = key.slice(preferencePrefix.length).split(":");
  expect(/^[a-f\d]{64}$/.test(userKey ?? "") && instance === instanceId).toBe(
    true,
  );
  return key;
}

async function expectFirstDesktop(page: Page, id: string, collapsed: boolean) {
  await expect
    .poll(() => page.evaluate((part) => window.spfx.firstFrame(part), id))
    .toEqual({
      expanded: String(!collapsed),
      width: collapsed ? 64 : 200,
      transitionDuration: "0s",
      gridDuration: "0s",
      gridProperty: "all",
    });
}

async function reloadHost(page: Page) {
  await page.reload();
  await page.waitForFunction(() => !!window.spfx);
}

test("the packaged Web Part restores the first desktop frame across phone reload and A/X, B/X, A/Y, A/X", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await probeStorage(page);
  await openHost(page);
  const nav = navFor(page, "preference");
  const primary = { user: accountA, instanceId: instanceX, width: 915 };
  async function mountPreference(options: MountOptions = primary) {
    await mount(page, "preference", undefined, options);
    await expect(home(page, "preference")).toBeVisible();
  }
  await mountPreference();
  await expectDesktop(nav, false);
  await expectFirstDesktop(page, "preference", false);
  expect(await mutations(page)).toEqual([]);
  await toggle(nav).press("Enter");
  await expectDesktop(nav, true);
  await expect(toggle(nav)).toBeFocused();
  const keyA = preferenceKey(await storageEntries(page), instanceX);
  expect(await mutations(page)).toEqual([
    { method: "write", key: keyA, value: "true" },
  ]);

  await resize(page, "preference", 320);
  await expect(nav).toHaveCSS("height", "56px");
  await expect(toggle(nav)).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Home" })).toBeFocused();
  expect(await mutations(page)).toHaveLength(1);
  await reloadHost(page);
  await mountPreference({ ...primary, width: 320 });
  await expect(nav).toHaveCSS("height", "56px");
  await expect(toggle(nav)).toHaveCount(0);
  await resize(page, "preference", 915);
  await expectDesktop(nav, true);
  expect(await mutations(page)).toEqual([]);

  await reloadHost(page);
  await mountPreference({ ...primary, user: accountB });
  await expectDesktop(nav, false);
  await expectFirstDesktop(page, "preference", false);
  expect(await mutations(page)).toEqual([]);
  await toggle(nav).click();
  await expectDesktop(nav, true);
  await toggle(nav).click();
  await expectDesktop(nav, false);
  const choicesB = await mutations(page);
  expect(
    choicesB.map((entry) =>
      entry.method === "write" ? entry.value : entry.method,
    ),
  ).toEqual(["true", "false"]);
  const entries = await storageEntries(page);
  const keyB = preferenceKey(
    entries.filter(([key]) => key !== keyA),
    instanceX,
  );
  expect(
    choicesB.every((entry) => entry.method === "write" && entry.key === keyB),
  ).toBe(true);
  expect(new Map(entries).get(keyA)).toBe("true");

  await reloadHost(page);
  await mountPreference({ ...primary, instanceId: instanceY });
  await expectDesktop(nav, false);
  await expectFirstDesktop(page, "preference", false);
  expect(await mutations(page)).toEqual([]);

  await reloadHost(page);
  await mountPreference();
  await expectDesktop(nav, true);
  await expectFirstDesktop(page, "preference", true);
  expect(await mutations(page)).toEqual([]);
  await toggle(nav).press("Space");
  await expectDesktop(nav, false);
  expect(await mutations(page)).toEqual([
    { method: "write", key: keyA, value: "false" },
  ]);

  await reloadHost(page);
  await mountPreference();
  await expectDesktop(nav, false);
  await expectFirstDesktop(page, "preference", false);
  expect(await mutations(page)).toEqual([]);
  expect(new Map(await storageEntries(page)).get(keyA)).toBe("false");
});

test("two Web Parts on the same page retain independent desktop choices after disposal and remount", async ({
  page,
}) => {
  await probeStorage(page);
  await openHost(page);
  const x = navFor(page, "part-x");
  const y = navFor(page, "part-y");
  async function mountBoth() {
    await mount(page, "part-x", undefined, { instanceId: instanceX });
    await mount(page, "part-y", undefined, { instanceId: instanceY });
    await expect(home(page, "part-x")).toBeVisible();
    await expect(home(page, "part-y")).toBeVisible();
  }
  await mountBoth();
  await expectDesktop(x, false);
  await expectDesktop(y, false);
  expect(await mutations(page)).toEqual([]);
  await toggle(x).click();
  await expectDesktop(x, true);
  await expectDesktop(y, false);
  const keyX = preferenceKey(await storageEntries(page), instanceX);
  await toggle(y).click();
  await expectDesktop(y, true);
  await toggle(y).click();
  await expectDesktop(y, false);
  const keyY = preferenceKey(
    (await storageEntries(page)).filter(([key]) => key !== keyX),
    instanceY,
  );
  expect(await mutations(page)).toEqual([
    { method: "write", key: keyX, value: "true" },
    { method: "write", key: keyY, value: "true" },
    { method: "write", key: keyY, value: "false" },
  ]);
  await page.evaluate(() => {
    window.spfx.dispose("part-x");
    window.spfx.dispose("part-y");
    window.navStorage.calls.length = 0;
  });
  await mountBoth();
  await expectFirstDesktop(page, "part-x", true);
  await expectFirstDesktop(page, "part-y", false);
  expect(await mutations(page)).toEqual([]);
});

const unavailable: [string, MountOptions, Fault?, StorageCall["method"]?][] = [
  ["missing user", { user: null, instanceId: instanceX }],
  [
    "missing login name",
    { user: { isAnonymousGuestUser: false }, instanceId: instanceX },
  ],
  [
    "anonymous guest",
    {
      user: { ...accountA, isAnonymousGuestUser: true },
      instanceId: instanceX,
    },
  ],
  ["missing instance", { user: accountA }],
  [
    "blocked localStorage getter",
    { instanceId: instanceX },
    "getter",
    "getter",
  ],
  ["failed read", { instanceId: instanceX }, "read", "read"],
  ["failed write", { instanceId: instanceX }, "write", "write"],
  ["unavailable digest", { instanceId: instanceX }, "digest", "digest"],
];

for (const [scenario, options, fault, attempted] of unavailable) {
  test(`navigation stays usable with ${scenario}`, async ({ page }) => {
    await probeStorage(page, fault);
    await openHost(page);
    await page.evaluate(
      (key) => window.navStorage.seed(key, "keep"),
      unrelatedKey,
    );
    await mount(page, "fallback", undefined, options);
    await expect(home(page, "fallback")).toBeVisible();
    const nav = navFor(page, "fallback");
    await expectDesktop(nav, false);
    expect(await mutations(page)).toEqual([]);
    await toggle(nav).click();
    await expectDesktop(nav, true);
    await expect(nav.getByRole("button", { name: "Home" })).toBeVisible();
    const calls = await storageCalls(page);
    const changes = await mutations(page);
    if (fault === "write") {
      expect(changes).toHaveLength(1);
      expect(
        changes.every(
          (entry) =>
            entry.method === "write" &&
            entry.key.startsWith(preferencePrefix) &&
            entry.value === "true",
        ),
      ).toBe(true);
      expect(await storageEntries(page)).toEqual([[unrelatedKey, "keep"]]);
    } else if (fault === "read") {
      const key = preferenceKey(
        (await storageEntries(page)).filter(([name]) => name !== unrelatedKey),
        instanceX,
      );
      expect(changes).toEqual([{ method: "write", key, value: "true" }]);
    } else {
      expect(changes).toEqual([]);
      expect(
        calls.filter(({ method }) => method === "read" || method === "remove"),
      ).toEqual([]);
      expect(await storageEntries(page)).toEqual([[unrelatedKey, "keep"]]);
    }
    if (attempted)
      expect(calls.some(({ method }) => method === attempted)).toBe(true);
    else expect(calls).toEqual([]);
    expect(new Map(await storageEntries(page)).get(unrelatedKey)).toBe("keep");
    await reloadHost(page);
    await mount(page, "fallback", undefined, options);
    await expectDesktop(nav, false);
    expect(await mutations(page)).toEqual([]);
  });
}

test("an invalid saved value and a legacy value leave navigation expanded without changing storage", async ({
  page,
}) => {
  await probeStorage(page);
  await openHost(page);
  const options = { instanceId: instanceX };
  await mount(page, "invalid-value", undefined, options);
  const nav = navFor(page, "invalid-value");
  await toggle(nav).click();
  await expectDesktop(nav, true);
  const key = preferenceKey(await storageEntries(page), instanceX);
  const legacy = "graphpermlist:navCollapsed";
  await page.evaluate(
    ({ current, old, unrelated }) => {
      window.navStorage.seed(current, "TRUE");
      window.navStorage.seed(old, "true");
      window.navStorage.seed(unrelated, "keep");
    },
    { current: key, old: legacy, unrelated: unrelatedKey },
  );
  await reloadHost(page);
  await mount(page, "invalid-value", undefined, options);
  await expectFirstDesktop(page, "invalid-value", false);
  await expectDesktop(nav, false);
  expect(await mutations(page)).toEqual([]);
  expect(
    (await storageCalls(page)).some(
      (entry) => entry.method === "read" && entry.key === legacy,
    ),
  ).toBe(false);
  const stored = new Map(await storageEntries(page));
  expect(stored.get(key)).toBe("TRUE");
  expect(stored.get(legacy)).toBe("true");
  expect(stored.get(unrelatedKey)).toBe("keep");
});

test("dark navigation preserves the selected keyboard focus, family state and request count", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await probeStorage(page);
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(api + "/")) calls.push(request.url());
  });
  await openHost(page);
  await mount(page, "dark", undefined, { instanceId: instanceX, width: 915 });
  const part = page.locator("#dark");
  const nav = navFor(page, "dark");
  const root = part.getByTestId("explorer-root");
  const graph = nav.getByRole("button", { name: "Microsoft Graph" });
  const originalTheme = await root.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await graph.press("Enter");
  await part
    .getByRole("button", { name: "Open Bookings", exact: true })
    .click();
  const type = part.getByLabel("Permission type", { exact: true });
  const search = part.getByRole("textbox", { name: "Search permissions" });
  await type.selectOption("Application");
  await search.fill("on behalf");
  await expect(part.getByTestId("catalog-counts")).toHaveText(
    "2 permissions · 2 definitions",
  );
  const family = part.getByRole("button", { name: /^Bookings \(\d+\)$/ });
  const grid = part.getByRole("grid", { name: "Permissions" });
  await expect(grid).toBeVisible();
  await family.click();
  await expect(family).toHaveAttribute("aria-expanded", "false");
  const originalCalls = [...calls];
  expect(await mutations(page)).toEqual([]);
  await page.evaluate(() => window.spfx.theme("dark"));
  await expect(root).not.toHaveCSS("background-color", originalTheme);

  await toggle(nav).press("Enter");
  await expectDesktop(nav, true);
  await expect(nav).toHaveCSS("transition-duration", "0s");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expectDesktop(nav, true);
  const key = preferenceKey(await storageEntries(page), instanceX);
  expect(await mutations(page)).toEqual([
    { method: "write", key, value: "true" },
    { method: "write", key, value: "false" },
    { method: "write", key, value: "true" },
  ]);
  await graph.focus();
  await expect(graph).toBeFocused();
  await expect(graph).toHaveAttribute("aria-current", "page");
  await expect(graph).toHaveCSS("outline-style", "solid");
  const homeItem = nav.getByRole("button", { name: "Home", exact: true });
  await expect(graph).not.toHaveCSS(
    "background-color",
    await homeItem.evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  const indicator = await graph.evaluate((el) => {
    const marker = getComputedStyle(el, "::after");
    return [marker.width, marker.height, marker.backgroundColor];
  });
  expect(indicator[0]).toBe("4px");
  expect(indicator[1]).toBe("20px");
  expect(indicator[2]).not.toBe("rgba(0, 0, 0, 0)");
  await resize(page, "dark", 320);
  await expect(nav).toHaveCSS("height", "56px");
  await expect(graph).toBeFocused();
  await expect(graph).toHaveCSS("outline-style", "solid");
  await expect
    .poll(() =>
      graph.evaluate((el) => {
        const marker = getComputedStyle(el, "::after");
        return [marker.width, marker.height];
      }),
    )
    .toEqual(["20px", "3px"]);
  await resize(page, "dark", 915);
  await expectDesktop(nav, true);
  await expect(type).toHaveValue("Application");
  await expect(search).toHaveValue("on behalf");
  await expect(family).toHaveAttribute("aria-expanded", "false");
  expect(calls).toEqual(originalCalls);
  expect(await mutations(page)).toHaveLength(3);
});

test("switching to JSON and refreshing while the rail is collapsed only writes for active toggles", async ({
  page,
}) => {
  await probeStorage(page);
  let active = 1;
  const current = other + "/publication/current.json";
  await page.route("**" + other + "/source.json", (route) =>
    route.fulfill({ json: jsonConfig }),
  );
  await page.route("**" + other + "/publication/*", (route) =>
    route.fulfill({
      path: join(
        temp,
        String(active),
        basename(new URL(route.request().url()).pathname),
      ),
      contentType: "application/json",
    }),
  );
  await openHost(page);
  await mount(page, "changing");
  const nav = navFor(page, "changing");
  await expect(home(page, "changing")).toBeVisible();
  await toggle(nav).click();
  await expectDesktop(nav, true);
  const key = preferenceKey(await storageEntries(page), "changing");
  await mount(page, "changing", other + "/source.json");
  await expect(home(page, "changing")).toBeVisible();
  await expectDesktop(nav, true);
  expect(await mutations(page)).toEqual([
    { method: "write", key, value: "true" },
  ]);

  await toggle(nav).click();
  await expectDesktop(nav, false);
  const refresh = nav.getByRole("button", { name: "Refresh snapshot" });
  await expect(refresh).toBeVisible();
  active = 0;
  await page.evaluate((path) => window.spfx.delay(path), current);
  await refresh.click();
  await expect
    .poll(
      async () =>
        (await reads(page)).filter(({ path }) => path === current).length,
    )
    .toBe(2);
  await toggle(nav).press("Enter");
  await expectDesktop(nav, true);
  await page.evaluate(() => {
    window.spfx.theme("changing");
    window.spfx.resume();
  });
  const cards = page
    .getByRole("group", { name: "API resources" })
    .getByRole("button");
  await expect(cards).toHaveCount(1);
  await expectDesktop(nav, true);
  expect((await reads(page)).map(({ path }) => basename(path))).toEqual([
    "source.json",
    "current.json",
    releases[1].snapshot,
    "current.json",
    releases[0].snapshot,
  ]);
  expect(await mutations(page)).toEqual([
    { method: "write", key, value: "true" },
    { method: "write", key, value: "false" },
    { method: "write", key, value: "true" },
  ]);
});

test("the standalone website ignores SharePoint preferences and reloads expanded without preference access", async ({
  page,
}) => {
  await probeStorage(page);
  await openHost(page);
  await mount(page, "same-origin", undefined, { instanceId: instanceX });
  await toggle(navFor(page, "same-origin")).click();
  const key = preferenceKey(await storageEntries(page), instanceX);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Resources" });
  await expectDesktop(nav, false);
  await toggle(nav).click();
  await expectDesktop(nav, true);
  expect(await mutations(page)).toEqual([]);
  await page.reload();
  await expectDesktop(nav, false);
  expect(await mutations(page)).toEqual([]);
  expect(
    (await storageCalls(page)).some(
      (entry) => "key" in entry && entry.key.startsWith(preferencePrefix),
    ),
  ).toBe(false);
  expect(new Map(await storageEntries(page)).get(key)).toBe("true");
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`narrow packaged Web Part preserves broad Entra results with motion ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await openHost(page);
    await mount(page, "large", undefined, { width: 580 });
    const part = page.locator("#large");
    await home(page, "large").click();
    await part.getByRole("button", { name: "Open Entra ID" }).click();
    const grids = part.locator('[role="grid"]');
    await part.getByRole("button", { name: "Expand all" }).click();
    await expect(grids).toHaveCount(123);
    await part.getByRole("button", { name: "Collapse all" }).click();
    await expect(grids).toHaveCount(0);
    await part.getByRole("textbox", { name: "Search permissions" }).fill("a");
    await expect(grids).toHaveCount(123);
    await expect(part.getByTestId("catalog-counts")).toHaveText(
      "355 permissions · 634 definitions",
    );
    await expect(grids.last()).toContainText("VerifiedId-Profile.ReadWrite.All");
    expect(await part.evaluate((el) => el.scrollWidth)).toBe(580);
  });
}

test("disposing a packaged Web Part cancels pending search submission", async ({
  page,
}) => {
  await openHost(page);
  await mount(page, "search");
  await home(page, "search").click();
  const part = page.locator("#search");
  await expect(part.getByTestId("catalog-counts")).toBeVisible();
  const queries: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).searchParams.has("q"))
      queries.push(request.url());
  });
  await page.clock.install();
  await part.getByRole("textbox", { name: "Search permissions" }).fill("Mail");
  await page.evaluate(() => window.spfx.dispose("search"));
  await page.clock.fastForward(1000);
  await expect(part).toBeEmpty();
  expect(queries).toEqual([]);
});

test("spfx API reuses validated categories, lists and details", async ({ page }) => {
  await openHost(page);
  await mount(page, "cached");
  await checkApiReuse(page);
});
