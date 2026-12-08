import { test, expect, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { promisify } from "node:util";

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
  api: { VITE_CATALOG_SOURCE: "api" },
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
    if (mode === "api") env.VITE_API_BASE_URL = `${origin}/api/v1`;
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
  await expect(
    page.getByRole("button", { name: "Browse Microsoft Graph", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Microsoft Graph catalog data details",
      exact: true,
    })
    .click();
  const source = await page
    .getByRole("table", {
      name: "Microsoft Graph catalog data details",
      exact: true,
    })
    .textContent();
  await page
    .getByRole("button", { name: "Browse Microsoft Graph", exact: true })
    .click();
  const family = page.getByLabel("Permission family", { exact: true });
  await expect(family.locator('option:text-is("User")')).toHaveCount(1);
  await page
    .getByRole("button", { name: "Open Exchange", exact: true })
    .click();
  await expect(family.locator('option:text-is("User")')).toHaveCount(0);
  await family.selectOption("Mail");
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
  return { counts, detail: await detail.textContent(), source };
}

test("production API and JSON websites share filtering, details, sources and scoped family queries", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const calls: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/") || path.startsWith("/catalog/"))
      calls.push(request.url());
  });
  await page.goto(`${origin}/api/`);
  const apiResult = await browse(page);
  const apiPaths = calls.splice(0).map((url) => new URL(url));
  expect(
    apiPaths
      .filter((url) => url.pathname.endsWith("/families"))
      .map((url) => url.pathname),
  ).toEqual([`${graph}/families`]);
  expect(
    apiPaths.filter((url) => url.pathname.endsWith("/categories")),
  ).toHaveLength(1);
  expect(
    apiPaths
      .filter((url) => url.pathname === `${graph}/permissions`)
      .every((url) => url.searchParams.get("category") === "exchange"),
  ).toBeTruthy();

  await page.route("**/api/v1/**", (route) => route.abort());
  await page.goto(`${origin}/json/`);
  await expect(
    page.getByRole("button", { name: "Browse SharePoint Online", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Browse Power BI Service", exact: true }),
  ).toBeVisible();
  const jsonResult = await browse(page);
  expect(jsonResult.counts).toEqual(apiResult.counts);
  expect(jsonResult.detail).toEqual(apiResult.detail);
  // API 的 importedAt 与 JSON 的 generatedAt/artifact 不同；定义、来源文件及摘要应一致。
  for (const source of [
    "commercial-graph-permlist.json",
    "d566bed3c4d7a4cf09ec54d35c25aee7b232df5b46c765af7a377dd9fe0b96a0",
  ]) {
    expect(apiResult.source).toContain(source);
    expect(jsonResult.source).toContain(source);
  }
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
      page.getByRole("heading", { name: "Permissions Explorer", exact: true }),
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
