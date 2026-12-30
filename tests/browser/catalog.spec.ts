import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import type {
  CatalogApiCategoryListResponse,
  CatalogApiPermissionDetailResponse,
  CatalogApiPermissionListResponse,
  PermissionQueryOptions,
} from "../../common/contracts/src/index.js";

// 目录页需要验证浏览器原生页内查找，使用完整 Chromium 并固定英文区域设置。
test.use({ channel: "chromium", locale: "en-US" });

const resourceId = "00000003-0000-0000-c000-000000000000";
const api = `http://127.0.0.1:${Number(process.env.CATALOG_TEST_API_PORT ?? 3000)}/api/v1/resources/${resourceId}`;

async function readApi<T>(
  request: APIRequestContext,
  path: string,
  query: PermissionQueryOptions = {},
): Promise<T> {
  const response = await request.get(`${api}/${path}`, {
    params: Object.fromEntries(
      Object.entries(query).map(([key, value]) => [key, String(value)]),
    ),
  });
  expect(response.ok()).toBeTruthy();
  return response.json() as Promise<T>;
}

async function openGraph(page: Page): Promise<void> {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Resources" })
    .getByRole("button", { name: "Microsoft Graph", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Microsoft Graph", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
}

async function openCategory(page: Page, displayName: string): Promise<void> {
  await page
    .getByRole("button", { name: `Open ${displayName}`, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: displayName, exact: true }),
  ).toBeVisible();
}

async function assertCounts(
  page: Page,
  counts: { permissionCount: number; definitionCount: number },
): Promise<void> {
  const status = page.getByTestId("catalog-counts");
  await expect(status).toHaveCount(1);
  await expect(status).toHaveText(
    `${counts.permissionCount} permissions · ${counts.definitionCount} definitions`,
  );
}

async function assertRows(
  page: Page,
  expected: CatalogApiPermissionListResponse,
): Promise<void> {
  await assertCounts(page, expected);
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  for (const row of expected.items) {
    await expect(
      page.getByRole("button", { name: row.value, exact: true }),
    ).toBeVisible();
  }
}

test("category totals and global search use current real API filters", async ({
  page,
  request,
}) => {
  await openGraph(page);
  const initial = await readApi<CatalogApiCategoryListResponse>(
    request,
    "categories",
  );
  await assertCounts(page, initial);
  await page
    .getByTestId("catalog-body")
    .evaluate((element) =>
      Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      ),
    );
  await page.screenshot({
    path: "test-results/catalog-categories.png",
    fullPage: true,
  });
  for (const category of initial.items) {
    const card = page.getByRole("button", {
      name: `Open ${category.displayName}`,
      exact: true,
    });
    await expect(card).toBeVisible();
    await expect(card).toContainText(`${category.permissionCount} permissions`);
    await expect(card).toContainText(`${category.definitionCount} definitions`);
  }
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  await search.pressSequentially("Mail.Read", { delay: 30 });
  await expect(search).toBeFocused();
  await assertCounts(
    page,
    await readApi<CatalogApiCategoryListResponse>(request, "categories", {
      q: "Mail.Read",
    }),
  );
  await expect(search).toBeFocused();
  for (const q of [
    "Mail.Read",
    "e1fe6dd8-ba31-4d61-89e7-88639da4683d",
    "Sign in and read user profile",
  ]) {
    await search.fill(q);
    const expected = await readApi<CatalogApiCategoryListResponse>(
      request,
      "categories",
      { q },
    );
    await assertCounts(page, expected);
    await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(
      expected.items.length,
    );
    for (const item of expected.items)
      await expect(
        page.getByRole("button", {
          name: `Open ${item.displayName}`,
          exact: true,
        }),
      ).toBeVisible();
  }
  await search.fill("no-such-permission-browser-regression");
  await assertCounts(page, { permissionCount: 0, definitionCount: 0 });
  await expect(
    page.getByText("No catalog imported yet.", { exact: false }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Reset filters", exact: true })
    .click();
  await expect(search).toHaveValue("");
  await assertCounts(page, initial);
});

test("category search stays scoped, filters by permission type and shares current criteria on return", async ({
  page,
  request,
}) => {
  await openGraph(page);
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail");
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Delegated");
  await openCategory(page, "Exchange");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail.Read");
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Application");
  const application = await readApi<CatalogApiPermissionListResponse>(
    request,
    "permissions",
    {
      category: "exchange",
      q: "Mail.Read",
      permissionType: "Application",
    },
  );
  expect(
    application.items.some((row) => row.value === "Mail.Read"),
  ).toBeTruthy();
  await assertCounts(page, application);
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Delegated");
  const delegated = await readApi<CatalogApiPermissionListResponse>(
    request,
    "permissions",
    {
      category: "exchange",
      q: "Mail.Read",
      permissionType: "Delegated",
    },
  );
  expect(delegated.items.some((row) => row.value === "Mail.Read")).toBeTruthy();
  await assertRows(page, delegated);
  await page
    .getByRole("button", { name: "Back to categories", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Search permissions", exact: true }),
  ).toHaveValue("Mail.Read");
  await expect(page.getByLabel("Permission type", { exact: true })).toHaveValue(
    "Delegated",
  );
  const global = await readApi<CatalogApiCategoryListResponse>(
    request,
    "categories",
    {
      q: "Mail.Read",
      permissionType: "Delegated",
    },
  );
  await assertCounts(page, global);
  await openCategory(page, "Exchange");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("User.Read");
  const scoped = await readApi<CatalogApiPermissionListResponse>(
    request,
    "permissions",
    {
      category: "exchange",
      q: "User.Read",
      permissionType: "Delegated",
    },
  );
  expect(scoped.items).toEqual([]);
  await assertCounts(page, scoped);
  const body = page.getByTestId("catalog-body");
  await expect(
    body.getByText("No permissions match your search and filters.", {
      exact: true,
    }),
  ).toBeVisible();
  const controls = body.getByRole("group", {
    name: "Family controls",
    exact: true,
  });
  await expect(
    controls.getByRole("button", { name: "Expand all" }),
  ).toBeVisible();
  await expect(
    controls.getByRole("button", { name: "Collapse all" }),
  ).toBeVisible();
});

test("criteria stay synchronized when revisiting a category after changing all global filters", async ({
  page,
  request,
}) => {
  await openGraph(page);
  // Seed an old Exchange view before reproducing the reported EWS navigation.
  await openCategory(page, "Exchange");
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  await search.fill("Mail.Read");
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Application");
  await page
    .getByRole("button", { name: "Back to categories", exact: true })
    .click();

  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeFocused();
  // The category card and its destination must consume identical current criteria.
  await search.fill("EWS.AccessAsUser.All");
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Delegated");
  await page
    .getByRole("checkbox", { name: "Show disabled", exact: true })
    .check();
  const criteria: PermissionQueryOptions = {
    q: "EWS.AccessAsUser.All",
    permissionType: "Delegated",
    showDisabled: true,
  };
  const global = await readApi<CatalogApiCategoryListResponse>(
    request,
    "categories",
    criteria,
  );
  expect(global.permissionCount).toBe(1);
  await assertCounts(page, global);
  await openCategory(page, "Exchange");
  await expect(search).toHaveValue("EWS.AccessAsUser.All");
  await expect(page.getByLabel("Permission type", { exact: true })).toHaveValue(
    "Delegated",
  );
  await expect(
    page.getByRole("checkbox", { name: "Show disabled", exact: true }),
  ).toBeChecked();
  const scoped = await readApi<CatalogApiPermissionListResponse>(
    request,
    "permissions",
    { ...criteria, category: "exchange" },
  );
  await assertRows(page, scoped);
  await expect(page.getByRole("button", { name: /^Mail \(/ })).toHaveCount(0);

  // Changes on the category page also remain current after Back and resource navigation.
  await search.fill("Mail.Read");
  await page
    .getByRole("checkbox", { name: "Show disabled", exact: true })
    .uncheck();
  await page
    .getByRole("button", { name: "Back to categories", exact: true })
    .click();
  await expect(search).toHaveValue("Mail.Read");
  await expect(
    page.getByRole("checkbox", { name: "Show disabled", exact: true }),
  ).not.toBeChecked();
  const updated: PermissionQueryOptions = {
    q: "Mail.Read",
    permissionType: "Delegated",
    showDisabled: false,
  };
  await assertCounts(
    page,
    await readApi<CatalogApiCategoryListResponse>(
      request,
      "categories",
      updated,
    ),
  );
  await openCategory(page, "Exchange");
  await expect(search).toHaveValue("Mail.Read");
  await assertCounts(
    page,
    await readApi<CatalogApiPermissionListResponse>(request, "permissions", {
      ...updated,
      category: "exchange",
    }),
  );
  await page
    .getByRole("navigation", { name: "Resources" })
    .getByRole("button", { name: "Microsoft Graph", exact: true })
    .click();
  await expect(search).toHaveValue("Mail.Read");
  await assertCounts(
    page,
    await readApi<CatalogApiCategoryListResponse>(
      request,
      "categories",
      updated,
    ),
  );
});

test("disabled definitions are excluded by default and become inspectable when requested", async ({
  page,
  request,
}) => {
  await openGraph(page);
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("AgentCard.Read.All");
  await assertCounts(page, { permissionCount: 0, definitionCount: 0 });
  await page
    .getByRole("checkbox", { name: "Show disabled", exact: true })
    .check();
  const categories = await readApi<CatalogApiCategoryListResponse>(
    request,
    "categories",
    { q: "AgentCard.Read.All", showDisabled: true },
  );
  expect(categories.permissionCount).toBe(1);
  await assertCounts(page, categories);
  await openCategory(page, categories.items[0].displayName);
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  await page
    .getByRole("button", { name: "AgentCard.Read.All", exact: true })
    .click();
  const drawer = page.getByRole("dialog", {
    name: "AgentCard.Read.All details",
    exact: true,
  });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("aec9e0a0-6f46-4150-a9f7-05e9e3e87399");
  await expect(drawer).toContainText("73ea6732-992c-4292-98f7-9feff18d3ade");
  await expect(drawer.getByText("Disabled", { exact: true })).toHaveCount(2);
});

test("Mail.Read details retain both official definitions despite a Delegated filter", async ({
  page,
  request,
  context,
}) => {
  await page.clock.install();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openGraph(page);
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Delegated");
  await openCategory(page, "Exchange");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail.Read");
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  const trigger = page.getByRole("button", { name: "Mail.Read", exact: true });
  await trigger.click();
  const drawer = page.getByRole("dialog", {
    name: "Mail.Read details",
    exact: true,
  });
  await expect(drawer).toBeVisible();
  const detail = await readApi<CatalogApiPermissionDetailResponse>(
    request,
    "permissions/Mail.Read",
    {
      category: "exchange",
      q: "Mail.Read",
      permissionType: "Delegated",
    },
  );
  expect(detail.item.visibleTypes).toEqual(["Delegated"]);
  expect(detail.allDefinitions).toHaveLength(2);
  for (const definition of detail.allDefinitions) {
    const card = drawer.getByRole("region", {
      name: `${definition.permissionType} ${definition.id}`,
      exact: true,
    });
    await expect(card).toContainText(definition.id);
    await expect(
      card.getByRole("row", { name: /^Description / }),
    ).toContainText(definition.title.trim());
    await expect(
      card.getByRole("row", { name: /^Consent message / }),
    ).toContainText(definition.description);
    await expect(
      card.getByRole("row", { name: /^Admin consent required / }),
    ).toContainText(definition.adminConsentRequired ? "Yes" : "Not required");
  }
  await expect(drawer).toContainText("Application");
  await expect(drawer).toContainText("Required");
  await expect(drawer).toContainText("Not required");
  await drawer
    .getByRole("button", { name: "Copy permission name", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe("Mail.Read");
  const copied = drawer.getByText("Copied", { exact: true });
  await expect(copied.locator("svg")).toBeVisible();
  const textColor = await drawer
    .getByText("Mail.Read", { exact: true })
    .evaluate((name) => getComputedStyle(name).color);
  await expect(copied).toHaveCSS("color", textColor);
  await expect(copied.locator("svg")).not.toHaveCSS("color", textColor);
  await page.clock.fastForward(1200);
  await drawer.getByRole("button", { name: "Copy permission name" }).click();
  await expect(copied).toBeVisible();
  await page.clock.fastForward(1100);
  await expect(copied).toBeVisible();
  await page.clock.fastForward(1000);
  await expect(copied).toBeHidden();
  await expect(drawer.getByRole("button", { name: "Copy GUID" })).toHaveCount(
    0,
  );
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("User.Read opens by keyboard and exposes the actual official scope", async ({
  page,
}) => {
  await openGraph(page);
  await openCategory(page, "Entra ID");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("e1fe6dd8-ba31-4d61-89e7-88639da4683d");
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  const trigger = page.getByRole("button", { name: "User.Read", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", {
    name: "User.Read details",
    exact: true,
  });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("e1fe6dd8-ba31-4d61-89e7-88639da4683d");
  await expect(drawer).toContainText("Sign in and read user profile");
  await expect(drawer).toContainText("Not required");
  await expect(drawer).toContainText("Delegated");
  await expect(drawer).toContainText("Allows users to sign-in to the app");
  await expect(
    drawer.getByRole("rowheader", {
      name: /^(Consent type|User consent title|User consent description)$/,
    }),
  ).toHaveCount(0);
  await drawer
    .getByRole("button", { name: "Close details", exact: true })
    .click();
  await expect(trigger).toBeFocused();
});

test("search expansion is temporary and clearing restores the previous family state", async ({
  page,
  request,
}) => {
  await openGraph(page);
  await openCategory(page, "Exchange");
  const permissions = await readApi<CatalogApiPermissionListResponse>(
    request,
    "permissions",
    { category: "exchange" },
  );
  const familyCount = permissions.items.filter(
    (item) => item.family === "Mail",
  ).length;
  const mailFamily = page.getByRole("button", {
    name: `Mail (${familyCount})`,
    exact: true,
  });
  await expect(mailFamily).toHaveAttribute("aria-expanded", "false");
  await mailFamily.click();
  await expect(mailFamily).toHaveAttribute("aria-expanded", "true");
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  await search.fill("Mail.Read");
  await expect(
    page.getByRole("button", { name: "Mail.Read", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reset filters", exact: true })
    .click();
  await expect(mailFamily).toHaveAttribute("aria-expanded", "true");
  await page
    .getByTestId("catalog-body")
    .evaluate((element) =>
      Promise.all(
        element
          .getAnimations({ subtree: true })
          .map((animation) => animation.finished),
      ),
    );
  await page.screenshot({
    path: "test-results/catalog-category.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Collapse all", exact: true }).click();
  await expect(mailFamily).toHaveAttribute("aria-expanded", "false");
  await search.fill("Mail.Read");
  await expect(
    page.getByRole("button", { name: "Mail.Read", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reset filters", exact: true })
    .click();
  await expect(mailFamily).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByRole("button", { name: "Mail.Read", exact: true }),
  ).not.toBeVisible();
  await assertCounts(page, permissions);
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Mail.Read", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Calendars \(/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Back to categories", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeFocused();
});

test("the Family heading remains usable while a filtered response is pending", async ({
  page,
  request,
}) => {
  await openGraph(page);
  await openCategory(page, "Exchange");
  await expect(page.getByTestId("catalog-counts")).toBeVisible();
  const expected = await readApi<CatalogApiPermissionListResponse>(
    request,
    "permissions",
    { category: "exchange", q: "Mail.Read" },
  );
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) =>
      url.pathname.endsWith("/permissions") &&
      url.searchParams.get("category") === "exchange" &&
      url.searchParams.get("q") === "Mail.Read",
    async (route) => {
      await held;
      await route.continue();
    },
  );
  const body = page.getByTestId("catalog-body");
  const controls = body.getByRole("group", {
    name: "Family controls",
    exact: true,
  });
  try {
    await page
      .getByRole("textbox", { name: "Search permissions" })
      .fill("Mail.Read");
    await expect(
      body.getByText("Loading permissions", { exact: true }),
    ).toBeVisible();
    await expect(
      body.getByRole("heading", { name: "Exchange", exact: true }),
    ).toBeVisible();
    await expect(
      body.getByRole("button", { name: "Back to categories" }),
    ).toBeEnabled();
    await expect(body.getByTestId("catalog-counts")).toHaveCount(0);
    await expect(controls).toHaveCount(0);
  } finally {
    release();
  }
  await assertCounts(page, expected);
  await expect(controls).toBeVisible();
  await expect(
    body.getByRole("button", { name: "Mail.Read", exact: true }),
  ).toBeVisible();
});

for (const endpoint of ["categories", "permissions", "detail"] as const) {
  test(`${endpoint} failure is recoverable through Retry without a false empty state`, async ({
    page,
  }) => {
    await openGraph(page);
    if (endpoint !== "categories") await openCategory(page, "Exchange");
    if (endpoint === "detail") {
      await page
        .getByRole("textbox", { name: "Search permissions", exact: true })
        .fill("Mail.Read");
      await expect(
        page.getByRole("button", { name: "Mail.Read", exact: true }),
      ).toBeVisible();
    }
    const pattern =
      endpoint === "detail" ? "**/permissions/Mail.Read?*" : `**/${endpoint}?*`;
    await page.route(pattern, (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          statusCode: 503,
          message: `${endpoint} temporarily unavailable`,
        }),
      }),
    );
    if (endpoint === "detail")
      await page
        .getByRole("button", { name: "Mail.Read", exact: true })
        .click();
    else
      await page
        .getByRole("textbox", { name: "Search permissions", exact: true })
        .fill("Mail.Read");
    await expect(
      page.getByText(`${endpoint} temporarily unavailable`, { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText("No catalog imported yet.", { exact: false }),
    ).toHaveCount(0);
    const familyControls = page.getByTestId("catalog-body").getByRole("group", {
      name: "Family controls",
      exact: true,
    });
    if (endpoint === "permissions") {
      await expect(page.getByTestId("catalog-counts")).toHaveCount(0);
      await expect(familyControls).toHaveCount(0);
    }
    await page.unroute(pattern);
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(
      page.getByText(`${endpoint} temporarily unavailable`, { exact: false }),
    ).toHaveCount(0);
    if (endpoint === "categories")
      await expect(
        page.getByRole("button", { name: "Open Exchange", exact: true }),
      ).toBeVisible();
    else if (endpoint === "permissions") {
      await expect(
        page.getByRole("button", { name: "Mail.Read", exact: true }),
      ).toBeVisible();
      await expect(page.getByTestId("catalog-counts")).toHaveCount(1);
      await expect(familyControls).toBeVisible();
    } else
      await expect(
        page.getByRole("dialog", { name: "Mail.Read details", exact: true }),
      ).toContainText("810c84a8-4a9e-49e6-bf7d-12d183f40d01");
  });
}

test("a late obsolete search response cannot overwrite the newest results", async ({
  page,
  request,
}) => {
  await openGraph(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  let markFinished!: () => void;
  const finished = new Promise<void>((resolve) => {
    markFinished = resolve;
  });
  await page.route("**/categories?*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("q") !== "Mail.Read")
      return route.continue();
    const actual = await route.fetch();
    markStarted();
    await held;
    await route.fulfill({ response: actual }).catch(() => undefined);
    markFinished();
  });
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  await search.fill("Mail.Read");
  await started;
  await search.fill("User.Read");
  const expected = await readApi<CatalogApiCategoryListResponse>(
    request,
    "categories",
    { q: "User.Read" },
  );
  try {
    await assertCounts(page, expected);
  } finally {
    release();
  }
  await finished;
  await expect(search).toHaveValue("User.Read");
  await assertCounts(page, expected);
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toHaveCount(0);
});

test("320/360px screens and a 320px embedded host wrap long real details without horizontal overflow", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGraph(page);
  await expect(page.getByTestId("catalog-body")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(page.getByTestId("catalog-body")).toHaveCSS(
    "animation-duration",
    "0s",
  );
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(
      page.getByRole("textbox", { name: "Search permissions", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Permission type", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Show disabled", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reset filters", exact: true }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("#root").evaluate((element) => {
    element.style.width = "320px";
    element.style.maxWidth = "320px";
  });
  await expect(
    page.getByRole("button", { name: "Open Entra ID", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.locator("#root").evaluate((element) => element.scrollWidth),
    )
    .toBeLessThanOrEqual(320);
  await openCategory(page, "Entra ID");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("CustomSecAttributeAssignment.ReadWrite.All");
  await expect(
    page.getByRole("button", {
      name: "CustomSecAttributeAssignment.ReadWrite.All",
      exact: true,
    }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.locator("#root").evaluate((element) => element.scrollWidth),
    )
    .toBeLessThanOrEqual(320);
  await page
    .getByRole("button", {
      name: "CustomSecAttributeAssignment.ReadWrite.All",
      exact: true,
    })
    .click();
  const drawer = page.getByRole("dialog", {
    name: "CustomSecAttributeAssignment.ReadWrite.All details",
    exact: true,
  });
  await expect(drawer).toBeVisible();
  await page.locator("#root").evaluate((element) => {
    element.style.removeProperty("width");
    element.style.removeProperty("max-width");
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await expect
    .poll(() =>
      drawer.evaluate((element) => element.scrollWidth <= element.clientWidth),
    )
    .toBeTruthy();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await expect
    .poll(() =>
      drawer.evaluate((element) =>
        Math.round(element.getBoundingClientRect().top),
      ),
    )
    .toBe(0);
  await expect(drawer).toHaveCSS("right", "0px");
  await expect
    .poll(() =>
      drawer.evaluate(
        (element) =>
          element.getBoundingClientRect().left >= -1 &&
          element.getBoundingClientRect().right <= innerWidth + 1,
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      drawer.evaluate((element) =>
        Math.round(element.getBoundingClientRect().height),
      ),
    )
    .toBe(800);
  await drawer.evaluate((element) =>
    Promise.all(
      element
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished),
    ),
  );
  await page.screenshot({
    path: "test-results/catalog-details-narrow.png",
    fullPage: false,
  });
});

test("page transitions animate the catalog body while resource navigation and filters stay fixed", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openGraph(page);
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  const navigation = page.getByRole("navigation", { name: "Resources" });
  const searchPosition = await search.boundingBox();
  const navigationPosition = await navigation.boundingBox();
  const motion = await page.getByTestId("catalog-body").evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      name: style.animationName,
      duration: Number.parseFloat(style.animationDuration),
    };
  });
  expect(motion.name).not.toBe("none");
  expect(motion.duration).toBeGreaterThan(0);
  expect(motion.duration).toBeLessThanOrEqual(0.3);
  await openCategory(page, "Exchange");
  await expect(navigation).toHaveCSS("animation-name", "none");
  await expect(search).toHaveCSS("animation-name", "none");
  expect(await search.boundingBox()).toEqual(searchPosition);
  expect(await navigation.boundingBox()).toEqual(navigationPosition);
});

test("clipboard failure offers the actual value for manual copying without claiming success", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Clipboard permission denied");
        },
      },
    }),
  );
  await openGraph(page);
  await openCategory(page, "Exchange");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail.Read");
  await page.getByRole("button", { name: "Mail.Read", exact: true }).click();
  const drawer = page.getByRole("dialog", {
    name: "Mail.Read details",
    exact: true,
  });
  await drawer
    .getByRole("button", { name: "Copy permission name", exact: true })
    .click();
  await expect(
    drawer.getByRole("textbox", {
      name: "permission name for manual copy",
      exact: true,
    }),
  ).toHaveValue("Mail.Read");
  await expect(
    drawer.getByText("Copy failed.", { exact: false }),
  ).toBeVisible();
  await expect(
    drawer.getByText("Copied", { exact: true }),
  ).toHaveCount(0);
});

test("shared styles leave host siblings unchanged and modal keyboard focus stays inside details", async ({
  page,
}) => {
  await openGraph(page);
  await page.evaluate(() => {
    const sentinel = document.createElement("section");
    sentinel.id = "host-sentinel";
    sentinel.innerHTML =
      '<h1>Host heading</h1><button>Host action</button><input aria-label="Host input">';
    document.body.append(sentinel);
  });
  const readStyles = () =>
    page.locator("#host-sentinel").evaluate((element) =>
      [...element.querySelectorAll("*")].map((child) => {
        const style = getComputedStyle(child);
        return {
          tag: child.tagName,
          color: style.color,
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          margin: style.margin,
          border: style.border,
          background: style.backgroundColor,
          boxSizing: style.boxSizing,
        };
      }),
    );
  const before = await readStyles();
  await openCategory(page, "Exchange");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail.Read");
  await page.getByRole("button", { name: "Mail.Read", exact: true }).click();
  const drawer = page.getByRole("dialog", {
    name: "Mail.Read details",
    exact: true,
  });
  await expect(drawer).toContainText("810c84a8-4a9e-49e6-bf7d-12d183f40d01");
  await drawer
    .getByRole("button", { name: "Close details", exact: true })
    .focus();
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press("Tab");
    expect(
      await drawer.evaluate((element) =>
        element.contains(document.activeElement),
      ),
    ).toBeTruthy();
  }
  expect(await readStyles()).toEqual(before);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  expect(await readStyles()).toEqual(before);
});

test("search toolbar keeps its controls on one row across category navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1754, height: 1055 });
  await openGraph(page);
  const controls = [
    page.getByRole("textbox", { name: "Search permissions", exact: true }),
    page.getByLabel("Permission type", { exact: true }),
    page.getByRole("checkbox", { name: "Show disabled", exact: true }),
    page.getByRole("button", { name: "Reset filters", exact: true }),
  ];
  const permissionTypeWidth = () =>
    controls[1].evaluate((element) => element.getBoundingClientRect().width);
  const originalWidth = await permissionTypeWidth();
  for (const category of [null, "Education", "Exchange"]) {
    if (category) await openCategory(page, category);
    await expect(
      page.getByText(
        /Search all Microsoft Graph services:|Search within .*: name, GUID/,
      ),
    ).toHaveCount(0);
    await expect(page.getByLabel("Admin consent", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByLabel("Permission family", { exact: true }),
    ).toHaveCount(0);
    const boxes = await Promise.all(
      controls.map((control) =>
        control.evaluate((element) => {
          const { bottom, left, top } = element.getBoundingClientRect();
          return { top, bottom, left };
        }),
      ),
    );
    expect(Math.max(...boxes.map((box) => box.top))).toBeLessThan(
      Math.min(...boxes.map((box) => box.bottom)),
    );
    expect(boxes.map((box) => box.left)).toEqual(
      boxes.map((box) => box.left).sort((a, b) => a - b),
    );
    await expect.poll(permissionTypeWidth).toBe(originalWidth);
    if (category === "Education") {
      await page
        .getByTestId("catalog-body")
        .evaluate((element) =>
          Promise.all(
            element.getAnimations().map((animation) => animation.finished),
          ),
        );
      await page.screenshot({
        path: "test-results/toolbar-education.png",
        clip: { x: 0, y: 0, width: 1754, height: 320 },
      });
    }
    if (category)
      await page
        .getByRole("button", { name: "Back to categories", exact: true })
        .click();
  }
});

for (const q of [
  "e1fe6dd8-ba31-4d61-89e7-88639da4683d",
  "no-such-permission-focus-review",
]) {
  test(`return focuses the category heading when current search removes the originating card: ${q}`, async ({
    page,
    request,
  }) => {
    await openGraph(page);
    await openCategory(page, "Exchange");
    const search = page.getByRole("textbox", {
      name: "Search permissions",
      exact: true,
    });
    await search.fill(q);
    await assertCounts(
      page,
      await readApi<CatalogApiPermissionListResponse>(request, "permissions", {
        category: "exchange",
        q,
      }),
    );
    const back = page.getByRole("button", {
      name: "Back to categories",
      exact: true,
    });
    await back.focus();
    await page.keyboard.press("Enter");
    const global = await readApi<CatalogApiCategoryListResponse>(
      request,
      "categories",
      { q },
    );
    await assertCounts(page, global);
    await expect(search).toHaveValue(q);
    await expect(
      page.getByRole("button", { name: "Open Exchange", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Microsoft Graph", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(
      page.getByRole("button", { name: "Reset filters", exact: true }),
    ).toBeFocused();
  });
}

test("expanded Entra grids keep the last permission reachable and restore focus after navigation changes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGraph(page);
  await openCategory(page, "Entra ID");
  await assertCounts(page, { permissionCount: 355, definitionCount: 634 });
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/"))
      calls.push(new URL(request.url()).pathname);
  });
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  const grids = page.locator('[role="grid"]');
  await expect(grids).toHaveCount(123);
  await page.getByRole("button", { name: "Collapse navigation" }).click();
  const last = grids
    .last()
    .getByRole("button", {
      name: "VerifiedId-Profile.ReadWrite.All",
      exact: true,
    });
  await last.scrollIntoViewIfNeeded();
  await last.focus();
  const main = page.locator("main");
  const top = await main.evaluate((el) => el.scrollTop);
  expect(top).toBeGreaterThan(0);
  expect(calls).toEqual([]);
  await last.press("Enter");
  await expect(page.getByRole("dialog")).toContainText(
    "VerifiedId-Profile.ReadWrite.All",
  );
  await page.keyboard.press("Escape");
  await expect(last).toBeFocused();
  await expect(grids).toHaveCount(123);
  expect(await main.evaluate((el) => el.scrollTop)).toBe(top);
  expect(calls).toEqual([
    new URL(api).pathname + "/permissions/VerifiedId-Profile.ReadWrite.All",
  ]);
});

test("broad search exposes the final Entra family to find and Tab in a narrow container", async ({
  page,
}) => {
  await page.setViewportSize({ width: 580, height: 900 });
  await openGraph(page);
  await openCategory(page, "Entra ID");
  const search = page.getByRole("textbox", { name: "Search permissions" });
  await search.fill("a");
  const grids = page.locator('[role="grid"]');
  await expect(grids).toHaveCount(123);
  await assertCounts(page, { permissionCount: 355, definitionCount: 634 });
  const value = "VerifiedId-Profile.ReadWrite.All";
  const last = grids.last().getByRole("button", { name: value, exact: true });
  await expect(last).toBeVisible();
  // 退出搜索框的编辑选区，再从文档开头查找，核对原生查找选中的节点和完整文字。
  await search.blur();
  await expect
    .poll(() =>
      last.evaluate((button, text) => {
        const selection = window.getSelection();
        const find: unknown = Reflect.get(window, "find");
        if (!selection || typeof find !== "function") return null;
        selection.removeAllRanges();
        const found = find.call(window, text, true, false, true);
        const selected = selection.toString();
        const inButton = button.contains(selection.anchorNode);
        return { found, selected, inButton };
      }, value),
    )
    .toEqual({ found: true, selected: value, inButton: true });
  const header = page
    .getByTestId("catalog-body")
    .locator("button[aria-expanded]")
    .last();
  await header.focus();
  await page.keyboard.press("Tab");
  await expect
    .poll(() =>
      grids.last().evaluate((el) => el.contains(document.activeElement)),
    )
    .toBe(true);
  await search.fill("");
  await expect(grids).toHaveCount(0);
  await assertCounts(page, { permissionCount: 355, definitionCount: 634 });
});
