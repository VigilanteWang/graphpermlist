import { test, expect, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { CatalogApiResourceListResponse } from "../../common/contracts/src/index.js";
import {
  checkApprovals,
  trackExternalRequests,
  usingExample,
} from "./approval-assertions.js";
import { expectHomeContent } from "./home-assertions.js";

test.use({ timezoneId: "Asia/Shanghai" });

const run = promisify(execFile);
const catalogDirectory = "/catalog/权限 目录/";
const graph = "/api/v1/resources/00000003-0000-0000-c000-000000000000";
const apiOrigin = `http://127.0.0.1:${Number(process.env.CATALOG_TEST_API_PORT ?? 3000)}`;
let directory: string;
let origin: string;
let server: Server;
let publication = "multi";
let manifest: { snapshot: string };
const modes = {
  api: { VITE_CATALOG_SOURCE: "api", VITE_API_BASE_URL: "/api/v1" },
  json: {
    VITE_CATALOG_SOURCE: "json",
    VITE_CATALOG_MANIFEST_PATH: `${catalogDirectory}current.json`,
  },
  invalid: { VITE_CATALOG_SOURCE: "unknown" },
  missing: { VITE_CATALOG_SOURCE: "json" },
  external: {
    VITE_CATALOG_SOURCE: "json",
    VITE_CATALOG_MANIFEST_PATH: "https://other.example/catalog/current.json",
  },
  traversal: {
    VITE_CATALOG_SOURCE: "json",
    VITE_CATALOG_MANIFEST_PATH: "/catalog/%2e%2e/current.json",
  },
} as const;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  directory = await mkdtemp(join(tmpdir(), "catalog-website-production-"));
  server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url!, "http://localhost").pathname;
      if (path.startsWith("/api/v1/")) {
        const upstream = await fetch(`${apiOrigin}${request.url}`);
        response.writeHead(upstream.status, {
          "content-type": "application/json",
        });
        response.end(Buffer.from(await upstream.arrayBuffer()));
        return;
      }
      let file: string;
      if (path.startsWith("/catalog/")) {
        file = join(directory, publication, basename(path));
      } else {
        const [, mode, ...parts] = path.split("/");
        if (!(mode in modes) || parts.some((part) => part === ".."))
          throw new Error("Unknown static path");
        file = join(directory, mode, ...parts.filter(Boolean));
        if (path.endsWith("/")) file = join(file, "index.html");
      }
      const body = await readFile(file);
      const type =
        {
          ".html": "text/html",
          ".js": "text/javascript",
          ".css": "text/css",
          ".json": "application/json",
        }[extname(file)] ?? "application/octet-stream";
      response.writeHead(200, { "content-type": type });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing production server port");
  origin = `http://127.0.0.1:${address.port}`;
  const config = JSON.parse(
    await readFile("data/commercial/catalog-resources.json", "utf8"),
  );
  const singleConfig = join(directory, "single-config.json");
  await writeFile(
    singleConfig,
    JSON.stringify({ resources: [config.resources[0]] }),
  );
  await cp(
    resolve("data", "commercial", config.resources[0].fileName),
    join(directory, config.resources[0].fileName),
  );
  for (const single of [false, true]) {
    const output = join(directory, single ? "single" : "multi");
    await run(
      process.execPath,
      [
        "catalog/etl/src/export/run-publication.mjs",
        "export",
        "--output",
        output,
        "--generated-at",
        "2026-11-20T00:00:00.000Z",
      ],
      {
        env: { ...process.env, PERMISSIONS_CONFIG: single ? singleConfig : "" },
        timeout: 20_000,
      },
    );
    await run(
      process.execPath,
      [
        "catalog/etl/src/export/run-publication.mjs",
        "verify",
        "--output",
        output,
      ],
      { timeout: 20_000 },
    );
  }
  manifest = JSON.parse(
    await readFile(join(directory, "multi/current.json"), "utf8"),
  );
  for (const [mode, configuration] of Object.entries(modes)) {
    const env = {
      ...process.env,
      VITE_API_BASE_URL: "",
      VITE_CATALOG_MANIFEST_PATH: "",
      ...configuration,
    };
    await run(
      process.execPath,
      [
        resolve("node_modules/vite/bin/vite.js"),
        "build",
        "--outDir",
        join(directory, mode),
        "--base",
        `/${mode}/`,
      ],
      { cwd: resolve("apps/web"), env, timeout: 30_000, maxBuffer: 2_000_000 },
    );
  }
});

test.afterAll(async () => {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function browse(page: Page) {
  await page
    .getByRole("button", { name: "Browse Microsoft Graph", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open Exchange", exact: true })
    .click();
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Delegated");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail.Read");
  const permission = page.getByRole("button", {
    name: "Mail.Read",
    exact: true,
  });
  await expect(permission).toBeVisible();
  const counts = await page.getByTestId("catalog-counts").textContent();
  await permission.click();
  const detail = page.getByRole("dialog", {
    name: "Mail.Read details",
    exact: true,
  });
  await expect(detail).toContainText("570282fd-fa5c-430d-a7fd-fc8dc98a9dca");
  const detailText = await detail.textContent();
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  return { counts, detail: detailText };
}

test("production API and JSON websites share Home content, filtering, details, and category scoping", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const response = await request.get(`${apiOrigin}/api/v1/resources`);
  expect(response.ok()).toBeTruthy();
  const resources: CatalogApiResourceListResponse = await response.json();
  expect(resources.dataState).toBe("ready");
  const importTimes = [
    "2026-11-18T04:09:00.000Z",
    "2026-11-20T19:05:00.000Z",
    "2026-11-20T03:12:00.000Z",
  ];
  await page.route("**/api/v1/resources", (route) =>
    route.fulfill({
      json: {
        ...resources,
        items: resources.items.map((item, index) => ({
          ...item,
          source: { ...item.source, importedAt: importTimes[index] },
        })),
      },
    }),
  );
  const nav = page.getByRole("navigation", { name: "Resources" });
  const lastUpdate = nav.getByText(/^Updated:/);
  const refresh = nav.getByRole("button", { name: "Refresh snapshot" });
  const calls: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/") || path.startsWith("/catalog/"))
      calls.push(request.url());
  });
  await page.goto(`${origin}/api/`);
  await expectHomeContent(page, resources.items);
  await expect(lastUpdate).toHaveText("Updated: 2026-11-21 03:05");
  await expect(refresh).toHaveCount(0);
  const apiResult = await browse(page);
  await expect(lastUpdate).toHaveText("Updated: 2026-11-21 03:05");
  const apiPaths = calls.splice(0).map((url) => new URL(url));
  expect(
    apiPaths.filter((url) => url.pathname.endsWith("/families")),
  ).toHaveLength(0);
  expect(
    apiPaths.filter((url) => url.pathname.endsWith("/categories")),
  ).toHaveLength(1);
  expect(
    apiPaths
      .filter((url) => url.pathname === `${graph}/permissions`)
      .every((url) => url.searchParams.get("category") === "exchange"),
  ).toBeTruthy();

  await page.route("**/api/v1/**", (route) => route.abort());
  await page.setViewportSize({ width: 1081, height: 1057 });
  await page.goto(`${origin}/json/`);
  await expectHomeContent(page, resources.items);
  await expect(lastUpdate).toHaveText("Updated: 2026-11-20 08:00");
  await expect(refresh).toBeVisible();
  const refreshTop = await refresh.evaluate(
    (el) => el.getBoundingClientRect().y,
  );
  const lastUpdateBounds = await lastUpdate.evaluate((el) => {
    const { y, height } = el.getBoundingClientRect();
    return {
      y,
      height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
    };
  });
  expect(refreshTop).toBeGreaterThan(900);
  expect(lastUpdateBounds.y).toBeGreaterThan(refreshTop);
  expect(lastUpdateBounds.height).toBeLessThanOrEqual(
    lastUpdateBounds.lineHeight,
  );
  const cloud = nav.getByText(/^Current cloud:/);
  if (await cloud.count()) {
    await expect(cloud).toHaveCSS(
      "font-size",
      await lastUpdate.evaluate((el) => getComputedStyle(el).fontSize),
    );
    expect(
      await cloud.evaluate((el) => el.getBoundingClientRect().y),
    ).toBeGreaterThan(lastUpdateBounds.y);
  }
  await page.setViewportSize({ width: 320, height: 1057 });
  const footer = lastUpdate.locator("..");
  await expect(footer).toHaveCSS("grid-column", "1 / -1");
  expect(
    await nav.evaluate((element) => element.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 1081, height: 1057 });
  const jsonResult = await browse(page);
  await expect(refresh).toHaveCount(0);
  await expect(lastUpdate).toHaveText("Updated: 2026-11-20 08:00");
  expect(jsonResult.counts).toEqual(apiResult.counts);
  expect(jsonResult.detail).toEqual(apiResult.detail);
  expect(calls.splice(0).map((url) => new URL(url).pathname)).toEqual([
    `${encodeURI(catalogDirectory)}current.json`,
    `${encodeURI(catalogDirectory)}${manifest.snapshot}`,
  ]);

  publication = "single";
  try {
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Browse Microsoft Graph", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Browse SharePoint Online",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Select an API", exact: true }),
    ).toBeVisible();
    expect((await browse(page)).counts).toEqual(apiResult.counts);
    expect(calls).toHaveLength(2);
    expect(
      calls.every((url) => new URL(url).pathname.startsWith("/catalog/")),
    ).toBeTruthy();
  } finally {
    publication = "multi";
  }
});

for (const mode of ["invalid", "missing", "external", "traversal"] as const) {
  test(`production website rejects ${mode} configuration without requesting data`, async ({
    page,
  }) => {
    const dataRequests: string[] = [];
    page.on("request", (request) => {
      if (/\/api\/v1\/|\/catalog\//.test(request.url()))
        dataRequests.push(request.url());
    });
    await page.goto(`${origin}/${mode}/`);
    await expect(page.getByRole("alert")).toContainText(
      "Catalog configuration error:",
    );
    await expect(page.getByRole("alert")).toContainText(
      mode === "invalid" ? "VITE_CATALOG_SOURCE" : "VITE_CATALOG_MANIFEST_PATH",
    );
    expect(dataRequests).toEqual([]);
  });
}

for (const source of ["api", "json"]) {
  test(`website ${source} displays per-definition approvals with local icons`, async ({
    page,
  }) => {
    test.skip(!usingExample, "Select the commercial approval example CSV");
    const external = trackExternalRequests(page);
    await page.goto(`${origin}/${source}/`);
    await checkApprovals(page);
    expect(external).toEqual([]);
  });
}
