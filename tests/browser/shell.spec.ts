import { test, expect } from "@playwright/test";

test("Home connects to the imported catalog and resource navigation returns Home", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/catalog-home.png",
    fullPage: true,
  });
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
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("not-imported remains distinct from the real ready catalog", async ({
  page,
}) => {
  await page.route("**/api/v1/resources", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        dataState: "not-imported",
        source: null,
        items: [],
      }),
    }),
  );
  await page.goto("/");
  await expect(
    page.getByText("No catalog imported yet.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Catalog error:", { exact: false })).toHaveCount(
    0,
  );
  await expect(page.getByText(/^Updated:/)).toHaveCount(0);
});

test("resource errors remain errors and Retry loads the real catalog", async ({
  page,
}) => {
  await page.route("**/api/v1/resources", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        statusCode: 503,
        message: "Test service unavailable",
      }),
    }),
  );
  await page.goto("/");
  await expect(
    page.getByText("Test service unavailable", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("No catalog imported yet.", { exact: false }),
  ).toHaveCount(0);
  await page.unroute("**/api/v1/resources");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Resources" })
      .getByRole("button", { name: "Microsoft Graph", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByText("Test service unavailable", { exact: false }),
  ).toHaveCount(0);
});

test("loading is visible while the real resource response is pending", async ({
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/resources", async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  await page.goto("/");
  try {
    await expect(
      page.getByText("Loading catalog", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText("No catalog imported yet.", { exact: false }),
    ).toHaveCount(0);
  } finally {
    release();
  }
  await expect(
    page.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
});

test("desktop sidebar spans the viewport and stays put when the main catalog scrolls", async ({
  page,
}) => {
  // Four columns keep the category grid taller than the viewport.
  await page.setViewportSize({ width: 1420, height: 1055 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Resources" });
  const main = page.getByRole("main");
  await expect(
    page.getByRole("button", { name: "Browse Microsoft Graph", exact: true }),
  ).toBeVisible();
  const bounds = await nav.boundingBox();
  expect(bounds?.y).toBe(0);
  expect(bounds?.height).toBe(1055);
  const titleSize = await nav
    .locator("strong")
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const buttonSize = await nav
    .getByRole("button", { name: "Home", exact: true })
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(titleSize).toBeGreaterThan(buttonSize);
  const inactive = nav.getByRole("button", {
    name: "Microsoft Graph",
    exact: true,
  });
  await expect(inactive).toHaveAttribute("aria-current", "false");
  await inactive.click();
  await expect(inactive).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
  await main.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await nav.boundingBox()).toEqual(bounds);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await nav.getByRole("button", { name: "Home", exact: true }).click();
  await expect.poll(() => main.evaluate((el) => el.scrollTop)).toBe(0);
});

test("Home resource cards resize within bounds with keyboard access", async ({
  page,
}) => {
  for (const width of [1754, 1420, 1000, 800, 360, 320]) {
    await page.setViewportSize({ width, height: 1055 });
    await page.goto("/");
    const cards = page.getByLabel("API resources").getByRole("button");
    await expect(cards).toHaveCount(3);
    const gridWidth = await page
      .getByLabel("API resources")
      .evaluate((el) => el.getBoundingClientRect().width);
    const columns = Math.max(1, Math.floor((gridWidth + 16) / (230 + 16)));
    const boxes = await cards.evaluateAll((elements) =>
      elements.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          width: rect.width,
          height: rect.height,
          scroll: el.scrollWidth,
          client: el.clientWidth,
        };
      }),
    );
    for (const box of boxes) {
      expect(box.width).toBeCloseTo((gridWidth + 16) / columns - 16, 1);
      expect(box.height).toBe(224);
      expect(box.scroll).toBeLessThanOrEqual(box.client);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  const main = page.getByRole("main");
  expect(
    await main.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0);
  const cards = page.getByLabel("API resources");
  await expect(
    cards.getByRole("button", { name: "Browse Power BI", exact: true }),
  ).toBeEnabled();
  await expect(
    cards.getByRole("button", {
      name: "Browse SharePoint",
      exact: true,
    }),
  ).toBeEnabled();
  await page.getByRole("main").evaluate((el) => {
    el.scrollTop = 0;
  });
  await page
    .getByRole("button", { name: "Browse Microsoft Graph", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Microsoft Graph", exact: true }),
  ).toBeVisible();
});

test("Fluent resource navigation supports keyboard selection and preserves catalog state across Home", async ({
  page,
}) => {
  let resourceReads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/resources")
      resourceReads++;
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Resources" });
  const home = nav.getByRole("button", { name: "Home", exact: true });
  const graph = nav.getByRole("button", {
    name: "Microsoft Graph",
    exact: true,
  });
  await expect(home).toHaveAttribute("aria-current", "page");
  await expect(
    nav.getByRole("button", { name: "Power BI Service", exact: true }),
  ).toBeEnabled();
  await expect(
    nav.getByRole("button", { name: "SharePoint Online", exact: true }),
  ).toBeEnabled();
  await graph.focus();
  await page.keyboard.press("Enter");
  await expect(graph).toHaveAttribute("aria-current", "page");
  await page
    .getByRole("textbox", { name: "Search permissions", exact: true })
    .fill("Mail.Read");
  await page
    .getByRole("button", { name: "Open Exchange", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Mail.Read", exact: true }),
  ).toBeVisible();
  await home.focus();
  await page.keyboard.press("Space");
  await expect(home).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
  await graph.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("textbox", { name: "Search permissions", exact: true }),
  ).toHaveValue("Mail.Read");
  await expect(
    page.getByRole("button", { name: "Open Exchange", exact: true }),
  ).toBeVisible();
  expect(resourceReads).toBe(1);
});
