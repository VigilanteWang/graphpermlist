import { homeTitle } from "./home-assertions.js";
import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import type { CatalogApiResourceListResponse } from "../../common/contracts/src/index.js";

const apiOrigin = `http://127.0.0.1:${Number(process.env.CATALOG_TEST_API_PORT ?? 3000)}`;
const resourcesPath = "/api/v1/resources";
const api = `${apiOrigin}${resourcesPath}`;
const graphPath = `${resourcesPath}/00000003-0000-0000-c000-000000000000`;
const powerBiPath = `${resourcesPath}/00000009-0000-0000-c000-000000000000`;
const sharePointPath = `${resourcesPath}/00000003-0000-0ff1-ce00-000000000000`;
const verificationId = "aaaaaaaa-0000-4000-8000-000000000004";

async function readResources(
  request: APIRequestContext,
): Promise<CatalogApiResourceListResponse["items"]> {
  const response = await request.get(api);
  expect(response.ok()).toBeTruthy();
  const resources: CatalogApiResourceListResponse = await response.json();
  expect(resources.dataState).toBe("ready");
  return resources.items;
}

function resourceNav(page: Page, displayName: string) {
  return page
    .getByRole("navigation", { name: "Resources" })
    .getByRole("button", { name: displayName, exact: true });
}

async function clickDestinationIcon(page: Page, destination: Locator) {
  const icon = destination.locator('svg[aria-hidden="true"]');
  await expect(icon).toBeVisible();
  await icon.scrollIntoViewIfNeeded();
  const bounds = await icon.boundingBox();
  if (!bounds) throw new Error("Resource icon has no click target");
  await page.mouse.click(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
}

function iconPaths(icon: Locator) {
  return icon
    .locator("path")
    .evaluateAll((elements) => elements.map((path) => path.getAttribute("d")));
}

function catalogPath(url: string): string | undefined {
  const parsed = new URL(url);
  if (parsed.origin !== apiOrigin || !parsed.pathname.startsWith(resourcesPath))
    return undefined;
  parsed.searchParams.sort();
  return parsed.pathname + parsed.search;
}

function trackCatalogRequests(page: Page): string[] {
  const calls: string[] = [];
  page.on("request", (request) => {
    const path = catalogPath(request.url());
    if (path) calls.push(path);
  });
  return calls;
}

test("modern HTTP keeps filter queries scoped without requesting family metadata", async ({
  page,
}) => {
  const calls = trackCatalogRequests(page);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Browse Microsoft Graph", exact: true }),
  ).toHaveAccessibleDescription(/1664 definitions/);
  expect(calls.splice(0)).toEqual([resourcesPath]);

  for (const [name, resourcePath, firstFamily] of [
    ["Power BI Service", powerBiPath, "Tenant"],
    ["SharePoint Online", sharePointPath, "Sites"],
  ]) {
    await resourceNav(page, name).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: new RegExp(`^${firstFamily} \\(\\d+\\)$`),
      }),
    ).toBeVisible();
    expect(calls.splice(0)).toEqual([`${resourcePath}/permissions`]);
  }

  await resourceNav(page, "Microsoft Graph").click();
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
  expect(calls.splice(0)).toEqual([`${graphPath}/categories`]);

  await page
    .getByRole("button", { name: "Open Exchange", exact: true })
    .click();
  await expect(page.getByRole("button", { name: /^Mail \(/ })).toBeVisible();
  const permissionsPath = `${graphPath}/permissions`;
  expect(calls.splice(0)).toEqual([`${permissionsPath}?category=exchange`]);

  const query = new URLSearchParams({ category: "exchange" });
  for (const [field, value, change] of [
    [
      "q",
      "Mail.Read",
      () =>
        page
          .getByRole("textbox", { name: "Search permissions", exact: true })
          .fill("Mail.Read"),
    ],
    [
      "permissionType",
      "Delegated",
      () =>
        page
          .getByLabel("Permission type", { exact: true })
          .selectOption("Delegated"),
    ],
    [
      "showDisabled",
      "true",
      () =>
        page
          .getByRole("checkbox", { name: "Show disabled", exact: true })
          .check(),
    ],
  ] as const) {
    query.set(field, value);
    query.sort();
    const expected = `${permissionsPath}?${query}`;
    await Promise.all([
      page.waitForResponse(
        (response) => response.ok() && catalogPath(response.url()) === expected,
      ),
      change(),
    ]);
    expect(calls.splice(0)).toEqual([expected]);
  }
  await expect(
    page.getByRole("button", { name: "Mail.Read", exact: true }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Back to categories", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
  query.delete("category");
  expect(calls).toEqual([`${graphPath}/categories?${query}`]);
});

test("a single-entry manifest uses the same Home and category queries", async ({
  page,
  request,
}) => {
  const resources = await readResources(request);
  test.skip(resources.length !== 1, "Requires a single-entry Graph manifest.");
  expect(resources[0].displayName).toBe("Microsoft Graph");
  const calls = trackCatalogRequests(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "API resources" }).getByRole("button"),
  ).toHaveCount(1);
  const graphCard = page.getByRole("button", {
    name: "Browse Microsoft Graph",
    exact: true,
  });
  await expect(graphCard).toHaveAccessibleDescription(/1664 definitions/);
  expect(calls.splice(0)).toEqual([resourcesPath]);

  await graphCard.click();
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
  expect(calls).toEqual([`${graphPath}/categories`]);
});

test("Home and navigation discover real API resources with their own definition totals and card destinations", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const resources = await readResources(request);
  expect(resources.map((item) => item.displayName)).toEqual(
    expect.arrayContaining([
      "Microsoft Graph",
      "Power BI Service",
      "SharePoint Online",
    ]),
  );
  await page.goto("/");
  const cards = page.getByRole("group", { name: "API resources", exact: true });
  const nav = page.getByRole("navigation", { name: "Resources" });
  const destinations = nav.getByTestId("resource-destination");
  const selected = destinations.and(page.locator('[aria-current="page"]'));
  const main = page.getByRole("main");
  const collapse = nav.getByRole("button", {
    name: "Collapse navigation",
    exact: true,
  });
  const expand = nav.getByRole("button", {
    name: "Expand navigation",
    exact: true,
  });
  await expect(cards.getByRole("button")).toHaveCount(resources.length);
  await expect(destinations).toHaveCount(resources.length + 1);
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(selected).toHaveAccessibleName("Home");

  for (const {
    displayName,
    permissionCount,
    totalDefinitionCount,
  } of resources) {
    const browseCard = cards.getByRole("button", {
      name: `Browse ${homeTitle(displayName)}`,
      exact: true,
    });
    await expect(browseCard).toBeEnabled();
    await expect(browseCard).toHaveAccessibleDescription(
      new RegExp(
        `${permissionCount} permissions ${totalDefinitionCount} definitions$`,
      ),
    );
    const destination = resourceNav(page, displayName);
    await expect(destination).toBeEnabled();
    const cardIcon = browseCard.locator("svg");
    if (await cardIcon.count()) {
      expect(await iconPaths(cardIcon)).toEqual(
        await iconPaths(destination.locator("svg")),
      );
    }

    await browseCard.press("Enter");
    await expect(
      page.getByRole("heading", { name: displayName, exact: true }),
    ).toBeFocused();
    await expect(resourceNav(page, displayName)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await resourceNav(page, "Home").press("Space");
  }

  await collapse.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  for (const { displayName } of resources) {
    await clickDestinationIcon(page, resourceNav(page, displayName));
    await expect(
      main.getByRole("heading", { name: displayName, exact: true }),
    ).toBeVisible();
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveAccessibleName(displayName);
    await clickDestinationIcon(page, resourceNav(page, "Home"));
    await expect(
      main.getByRole("heading", { name: "Select an API", exact: true }),
    ).toBeVisible();
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveAccessibleName("Home");
  }

  await cards
    .getByRole("button", { name: "Browse Power BI", exact: true })
    .press("Enter");
  await expect(page.getByRole("button", { name: /^Tenant \(/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Back to categories", exact: true }),
  ).toHaveCount(0);
});

test("expanded navigation reveals distinct clipped names on hover and keyboard focus", async ({
  page,
}) => {
  const names = [
    "Reporting and analytics for North",
    "Reporting and analytics for South",
  ];
  await page.route(api, async (route) => {
    const response = await route.fetch();
    const catalog: CatalogApiResourceListResponse = await response.json();
    await route.fulfill({
      response,
      json: {
        ...catalog,
        items: catalog.items.map((item, index) => ({
          ...item,
          displayName: names[index] ?? item.displayName,
        })),
      },
    });
  });
  await page.goto("/");
  const first = resourceNav(page, names[0]);
  const second = resourceNav(page, names[1]);
  for (const button of [first, second]) {
    await expect(button).toBeVisible();
    expect(
      await button
        .locator("span[aria-hidden=true]")
        .evaluate((label) => label.scrollWidth > label.clientWidth),
    ).toBe(true);
  }
  await first.hover();
  await expect(page.getByRole("tooltip")).toHaveText(names[0]);
  await page.mouse.move(400, 300);
  await first.focus();
  await page.keyboard.press("Tab");
  await expect(second).toBeFocused();
  await expect(page.getByRole("tooltip")).toHaveText(names[1]);
});

test("an unknown resource has a distinct fallback icon and navigates from its center", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 705 });
  const response = await request.get(api);
  expect(response.ok()).toBeTruthy();
  const resources: CatalogApiResourceListResponse = await response.json();
  const powerBi = resources.items.find(({ resourceId }) =>
    powerBiPath.endsWith(resourceId),
  );
  if (!powerBi) throw new Error("Power BI test catalog is missing");
  const unknown = {
    ...powerBi,
    displayName: "Unrecognized API",
    resourceId: "aaaaaaaa-0000-4000-8000-000000000005",
  };
  const extra = [6, 7, 8].map((suffix) => ({
    ...powerBi,
    resourceId: "aaaaaaaa-0000-4000-8000-00000000000" + suffix,
    displayName: "Additional API " + suffix,
  }));
  await page.route(api, (route) =>
    route.fulfill({
      json: { ...resources, items: [...resources.items, ...extra, unknown] },
    }),
  );
  await page.route(`**/${unknown.resourceId}/permissions`, async (route) => {
    const payload = await request.get(`${apiOrigin}${powerBiPath}/permissions`);
    await route.fulfill({ response: payload });
  });
  await page.goto("/");
  const icon = resourceNav(page, unknown.displayName).locator("svg");
  await expect(icon).toBeVisible();
  const fallbackPaths = await iconPaths(icon);
  expect(fallbackPaths.length).toBeGreaterThan(0);
  for (const displayName of [
    "Home",
    ...resources.items.map((item) => item.displayName),
  ]) {
    if (
      [
        "Home",
        "Microsoft Graph",
        "SharePoint Online",
        "Power BI Service",
      ].includes(displayName)
    ) {
      expect(fallbackPaths).not.toEqual(
        await iconPaths(resourceNav(page, displayName).locator("svg")),
      );
    }
  }
  const nav = page.getByRole("navigation", { name: "Resources" });
  const last = resourceNav(page, unknown.displayName);
  expect(await nav.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  await resourceNav(page, "Home").focus();
  for (const entry of [...resources.items, ...extra, unknown]) {
    await page.keyboard.press("Tab");
    await expect(resourceNav(page, entry.displayName)).toBeFocused();
  }
  await expect
    .poll(() => nav.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await expect
    .poll(() => last.evaluate((el) => el.getBoundingClientRect().right))
    .toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await clickDestinationIcon(page, last);
  await expect(
    page
      .getByRole("main")
      .getByRole("heading", { name: unknown.displayName, exact: true }),
  ).toBeVisible();
  await expect(resourceNav(page, unknown.displayName)).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("Power BI merges Application and Delegated Tenant.Read.All on the same row", async ({
  page,
}) => {
  await page.goto("/");
  await resourceNav(page, "Power BI Service").press("Enter");
  await page.getByRole("button", { name: /^Tenant \(/ }).press("Enter");
  const trigger = page.getByRole("button", {
    name: "Tenant.Read.All",
    exact: true,
  });
  await expect(trigger).toHaveCount(1);
  const row = page.getByRole("row").filter({ has: trigger });
  await expect(row).toContainText("Application");
  await expect(row).toContainText("Delegated");
  await trigger.press("Enter");
  const drawer = page.getByRole("dialog", {
    name: "Tenant.Read.All details",
    exact: true,
  });
  await expect(drawer).toContainText("654b31ae-d941-4e22-8798-7add8fdf049f");
  await expect(drawer).toContainText("01944dba-21df-426f-bb8c-796488be96ad");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("resource changes keep shared criteria and isolate categories and permission details", async ({
  page,
}) => {
  await page.goto("/");
  await resourceNav(page, "Microsoft Graph").press("Enter");
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  const permissionType = page.getByLabel("Permission type", { exact: true });
  const showDisabled = page.getByRole("checkbox", {
    name: "Show disabled",
    exact: true,
  });
  await search.fill("Sites.Read.All");
  await permissionType.selectOption("Application");
  await showDisabled.check();

  const graphCategory = page.getByRole("button", {
    name: "Open SharePoint",
    exact: true,
  });
  await graphCategory.press("Enter");
  await expect(
    page.getByRole("heading", { name: "SharePoint", exact: true }),
  ).toBeFocused();
  const trigger = page.getByRole("button", {
    name: "Sites.Read.All",
    exact: true,
  });
  const drawer = page.getByRole("dialog", {
    name: "Sites.Read.All details",
    exact: true,
  });
  const graphDefinitionId = "332a536c-c7ef-4017-ab91-336970924f0d";
  const spoDefinitionId = "d13f72ca-a275-4b96-b789-48ebcc4da984";
  await trigger.press("Enter");
  await expect(drawer).toContainText(graphDefinitionId);
  await expect(drawer).not.toContainText(spoDefinitionId);
  await expect(drawer.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await resourceNav(page, "SharePoint Online").press("Enter");
  await expect(
    page.getByRole("heading", { name: "SharePoint Online", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Back to categories", exact: true }),
  ).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  await expect(search).toHaveValue("Sites.Read.All");
  await expect(permissionType).toHaveValue("Application");
  await expect(showDisabled).toBeChecked();
  await trigger.press("Enter");
  await expect(drawer).toContainText(spoDefinitionId);
  await expect(drawer).not.toContainText(graphDefinitionId);
  await expect(drawer.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await resourceNav(page, "Home").press("Enter");
  await page
    .getByRole("button", { name: "Browse Microsoft Graph", exact: true })
    .press("Enter");
  await expect(search).toHaveValue("Sites.Read.All");
  await graphCategory.press("Enter");
  await page
    .getByRole("button", { name: "Back to categories", exact: true })
    .press("Enter");
  await expect(graphCategory).toBeFocused();
});

test("a configured fourth resource keeps expansion separate for the same family", async ({
  page,
  request,
}) => {
  test.skip(
    !process.env.CATALOG_TEST_RESOURCE_CONFIG,
    "The extra resource uses an isolated test configuration.",
  );
  const resources = await readResources(request);
  expect(
    resources.find((item) => item.resourceId === verificationId),
  ).toMatchObject({
    displayName: "Verification Resource",
    browseMode: "family",
  });
  await page.goto("/");
  const extraCard = page.getByRole("button", {
    name: "Browse Verification Resource",
    exact: true,
  });
  await expect(extraCard).toBeEnabled();
  await expect(extraCard).toHaveAccessibleDescription(
    /^\d+ permissions \d+ definitions$/,
  );

  const tenantFamily = page.getByRole("button", { name: /^Tenant \(/ });
  const tenantRead = page.getByRole("button", {
    name: "Tenant.Read.All",
    exact: true,
  });
  await resourceNav(page, "Power BI Service").press("Enter");
  await tenantFamily.press("Enter");
  await expect(tenantRead).toBeVisible();
  await resourceNav(page, "Verification Resource").press("Enter");
  await expect(
    page.getByRole("heading", { name: "Verification Resource", exact: true }),
  ).toBeVisible();
  await expect(tenantFamily).toHaveAttribute("aria-expanded", "false");
  await expect(tenantRead).not.toBeVisible();
  await tenantFamily.press("Enter");
  await expect(tenantRead).toBeVisible();
  await tenantFamily.press("Enter");
  await resourceNav(page, "Power BI Service").press("Enter");
  await expect(tenantFamily).toHaveAttribute("aria-expanded", "true");
  await expect(tenantRead).toBeVisible();
});
