import { expect, test, type Locator, type Page } from "@playwright/test";
import type { CatalogApiCategoryListResponse } from "../../common/contracts/src/index.js";

test.use({ contextOptions: { reducedMotion: "reduce" } });

const exact = true;
const tolerance = 2;

function resourceNavigation(page: Page) {
  return page.getByRole("navigation", { name: "Resources", exact });
}

function catalogBody(page: Page) {
  return page.getByRole("main").getByTestId("catalog-body");
}

function familyHeader(page: Page, title: string) {
  const body = catalogBody(page);
  return body.locator("header").filter({
    has: page.getByRole("heading", { name: title, exact }),
  });
}

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds, "Expected visible bounds").not.toBeNull();
  if (!bounds) throw new Error("Element has no visible bounds");
  return bounds;
}

function textLines(locator: Locator) {
  return locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(
      range.getClientRects(),
      ({ left, right, top, bottom }) => ({
        left,
        right,
        top,
        bottom,
      }),
    );
  });
}

function centerY(bounds: { y: number; height: number }) {
  return bounds.y + bounds.height / 2;
}

async function openFilteredBookings(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Browse Microsoft Graph", exact })
    .click();
  await catalogBody(page)
    .getByRole("button", { name: "Open Bookings", exact })
    .click();
  const main = page.getByRole("main");
  await main
    .getByLabel("Permission type", { exact })
    .selectOption("Application");
  await main
    .getByRole("textbox", { name: "Search permissions", exact })
    .fill("on behalf");
  const counts = familyHeader(page, "Bookings").getByTestId("catalog-counts");
  await expect(counts).toHaveText("2 permissions · 2 definitions");
  await expect(
    catalogBody(page).getByRole("grid", { name: "Permissions", exact }),
  ).toBeVisible();
  return counts;
}

async function expectBookingsLayout(
  page: Page,
  layout: "wide" | "narrow",
  controls?: "same-row" | "next-row",
) {
  const body = catalogBody(page);
  const header = familyHeader(page, "Bookings");
  const title = header.getByRole("heading", { name: "Bookings", exact });
  const back = header.getByRole("button", {
    name: "Back to categories",
    exact,
  });
  const counts = header.getByTestId("catalog-counts");
  const actions = header.getByRole("group", { name: "Family controls", exact });
  const expand = actions.getByRole("button", { name: "Expand all", exact });
  const collapse = actions.getByRole("button", { name: "Collapse all", exact });
  const description = header.getByText(
    "Bookings businesses, appointments, customers, services and staff.",
    { exact },
  );
  await expect(description).toBeVisible();

  await expect(async () => {
    const [
      bodyBounds,
      titleBounds,
      backBounds,
      countsBounds,
      actionsBounds,
      expandBounds,
      collapseBounds,
      lines,
    ] = await Promise.all([
      box(body),
      box(title),
      box(back),
      box(counts),
      box(actions),
      box(expand),
      box(collapse),
      textLines(description),
    ]);
    expect(
      Math.abs(centerY(titleBounds) - centerY(backBounds)),
    ).toBeLessThanOrEqual(tolerance);
    expect(
      Math.abs(centerY(expandBounds) - centerY(collapseBounds)),
    ).toBeLessThanOrEqual(tolerance);
    expect(Math.abs(backBounds.width - 24)).toBeLessThanOrEqual(tolerance);
    expect(
      Math.abs(titleBounds.x - backBounds.x - backBounds.width - 12),
    ).toBeLessThanOrEqual(tolerance);
    expect(lines.length).toBeGreaterThan(0);
    if (layout === "wide") {
      expect(
        Math.abs(centerY(titleBounds) - centerY(countsBounds)),
      ).toBeLessThanOrEqual(tolerance);
      expect(
        Math.abs(centerY(titleBounds) - centerY(actionsBounds)),
      ).toBeLessThanOrEqual(tolerance);
      expect(Math.abs(lines[0].left - titleBounds.x)).toBeLessThanOrEqual(
        tolerance,
      );
      expect(lines[0].top).toBeGreaterThan(titleBounds.y + titleBounds.height);
    } else {
      expect(Math.abs(lines[0].left - bodyBounds.x)).toBeLessThanOrEqual(
        tolerance,
      );
      expect(lines[0].top).toBeGreaterThan(titleBounds.y + titleBounds.height);
      expect(countsBounds.y).toBeGreaterThan(lines[lines.length - 1].bottom);
      if (controls === "same-row")
        expect(
          Math.abs(centerY(countsBounds) - centerY(actionsBounds)),
        ).toBeLessThanOrEqual(tolerance);
      if (controls === "next-row")
        expect(actionsBounds.y).toBeGreaterThan(
          countsBounds.y + countsBounds.height,
        );
    }
  }).toPass({ timeout: 5_000 });
}

test("Bookings keeps its filtered table below the compact header across desktop and phone widths", async ({
  page,
}, testInfo) => {
  await openFilteredBookings(page, 1135);
  await expectBookingsLayout(page, "wide");
  const body = catalogBody(page);
  const grid = body.getByRole("grid", { name: "Permissions", exact });
  const family = body.getByRole("button", { name: /^Bookings \(\d+\)$/ });
  const tableHeader = grid.getByRole("columnheader", {
    name: "Permission",
    exact,
  });
  await expect(family).toHaveAttribute("aria-expanded", "true");
  const tableY = (await box(tableHeader)).y;
  const familyBounds = await box(family);
  expect(tableY).toBeGreaterThanOrEqual(
    familyBounds.y + familyBounds.height - tolerance,
  );
  await testInfo.attach("Bookings table header comparison", {
    body: JSON.stringify({
      baselineY: 387,
      currentY: tableY,
      viewportWidth: 1135,
    }),
    contentType: "application/json",
  });
  expect(tableY).toBeLessThan(387);

  const controls = familyHeader(page, "Bookings").getByRole("group", {
    name: "Family controls",
    exact,
  });
  await controls.getByRole("button", { name: "Collapse all", exact }).click();
  await expect(family).toHaveAttribute("aria-expanded", "false");
  await expect(grid).toBeHidden();
  await controls.getByRole("button", { name: "Expand all", exact }).click();
  await expect(family).toHaveAttribute("aria-expanded", "true");
  await expect(grid).toBeVisible();

  for (const width of [520, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(resourceNavigation(page)).toHaveCSS("height", "56px");
    await expectBookingsLayout(
      page,
      "narrow",
      width === 520 ? "same-row" : "next-row",
    );
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await expect
      .poll(() =>
        page
          .getByRole("main")
          .evaluate((main) => main.scrollWidth - main.clientWidth),
      )
      .toBeLessThanOrEqual(tolerance);
    await expect
      .poll(() =>
        grid.evaluate((element) => {
          const scroller = element.parentElement;
          return (
            !!scroller &&
            scroller.scrollWidth > scroller.clientWidth &&
            getComputedStyle(scroller).overflowX === "auto"
          );
        }),
      )
      .toBe(true);
    await expect(family).toHaveAttribute("aria-expanded", "true");
  }
});

test("the Family header switches at 720px of measured body width", async ({
  page,
}) => {
  await openFilteredBookings(page, 1135);
  const body = catalogBody(page);
  const viewportOverhead = 1135 - (await box(body)).width;
  for (const bodyWidth of [719, 720]) {
    await page.setViewportSize({
      width: Math.round(viewportOverhead + bodyWidth),
      height: 900,
    });
    await expect
      .poll(async () => Math.round((await box(body)).width))
      .toBe(bodyWidth);
    await expectBookingsLayout(
      page,
      bodyWidth === 720 ? "wide" : "narrow",
      "same-row",
    );
  }
});

for (const title of ["SharePoint Online", "Power BI Service"]) {
  test(`${title} uses a flush Family heading and bulk controls at desktop and phone widths`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1135, height: 900 });
    await page.goto("/");
    await resourceNavigation(page)
      .getByRole("button", { name: title, exact })
      .click();
    const body = catalogBody(page);
    const header = familyHeader(page, title);
    const heading = header.getByRole("heading", { name: title, exact });
    const counts = header.getByTestId("catalog-counts");
    const controls = header.getByRole("group", {
      name: "Family controls",
      exact,
    });
    const families = body.getByRole("button", { name: / \(\d+\)$/ });

    for (const width of [1135, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(resourceNavigation(page)).toHaveCSS(
        width === 320 ? "height" : "width",
        width === 320 ? "56px" : "200px",
      );
      await expect(
        header.getByRole("button", { name: "Back to categories", exact }),
      ).toHaveCount(0);
      await expect(counts).toBeVisible();
      await expect(header).toHaveText(
        new RegExp(
          `^${title}\\s*\\d+ permissions · \\d+ definitions\\s*Expand all\\s*Collapse all$`,
        ),
      );
      await expect
        .poll(async () => {
          const [bodyBounds, headingBounds, headerBounds] = await Promise.all([
            box(body),
            box(heading),
            box(header),
          ]);
          return Math.max(
            Math.abs(bodyBounds.x - headingBounds.x),
            Math.abs(bodyBounds.y - headerBounds.y),
          );
        })
        .toBeLessThanOrEqual(tolerance);
      await expect.poll(() => families.count()).toBeGreaterThan(1);
      const familyCount = await families.count();
      await controls.getByRole("button", { name: "Expand all", exact }).click();
      await expect(
        families.and(body.getByRole("button", { expanded: true })),
      ).toHaveCount(familyCount);
      await controls
        .getByRole("button", { name: "Collapse all", exact })
        .click();
      await expect(
        families.and(body.getByRole("button", { expanded: false })),
      ).toHaveCount(familyCount);
    }
  });
}

test("a long Family title and description wrap without clipping at 320px", async ({
  page,
}) => {
  const title =
    "ExchangeWithAnUnbrokenCategoryNameThatExceedsTheAvailableWidth";
  const description = `Long category description with ${"unbroken".repeat(10)} followed by more words.`;
  await page.route(
    (url) => url.pathname.endsWith("/categories"),
    async (route) => {
      const response = await route.fetch();
      const categories: CatalogApiCategoryListResponse = await response.json();
      await route.fulfill({
        response,
        json: {
          ...categories,
          items: categories.items.map((item) =>
            item.displayName === "Exchange"
              ? { ...item, displayName: title, description }
              : item,
          ),
        },
      });
    },
  );
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");
  await resourceNavigation(page)
    .getByRole("button", { name: "Microsoft Graph", exact })
    .click();
  await catalogBody(page)
    .getByRole("button", { name: `Open ${title}`, exact })
    .click();
  const body = catalogBody(page);
  const header = familyHeader(page, title);
  for (const text of [
    header.getByRole("heading", { name: title, exact }),
    header.getByText(description, { exact }),
  ]) {
    await expect(text).toBeVisible();
    const bounds = await box(body);
    const textBounds = await box(text);
    const lines = await textLines(text);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.left).toBeGreaterThanOrEqual(bounds.x - tolerance);
      expect(line.right).toBeLessThanOrEqual(
        bounds.x + bounds.width + tolerance,
      );
      expect(line.bottom).toBeLessThanOrEqual(
        textBounds.y + textBounds.height + tolerance,
      );
    }
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
});

test("915px navigation switches the Family layout without resetting the catalog or issuing requests", async ({
  page,
}, testInfo) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      path.startsWith("/api/v1/resources") ||
      (["fetch", "xhr"].includes(request.resourceType()) &&
        path.endsWith(".json"))
    )
      calls.push(request.url());
  });
  const counts = await openFilteredBookings(page, 915, 705);
  const nav = resourceNavigation(page);
  const graph = nav.getByRole("button", { name: "Microsoft Graph", exact });
  const body = catalogBody(page);
  const main = page.getByRole("main");
  const family = body.getByRole("button", { name: /^Bookings \(\d+\)$/ });
  const grid = body.getByRole("grid", { name: "Permissions", exact });
  const originalCounts = await counts.textContent();
  const originalRows = await grid.getByRole("row").allTextContents();
  const originalCalls = [...calls];
  expect(
    originalCalls.some(
      (url) => new URL(url).searchParams.get("q") === "on behalf",
    ),
  ).toBe(true);

  await expect(nav).toHaveCSS("width", "200px");
  await expectBookingsLayout(page, "narrow", "same-row");
  const initialBody = await box(body);
  const initialMain = await box(main);
  expect(initialBody.width).toBeLessThan(720);
  await nav.getByRole("button", { name: "Collapse navigation", exact }).click();
  await expect(nav).toHaveCSS("width", "64px");
  await expectBookingsLayout(page, "wide");
  const railBody = await box(body);
  const railMain = await box(main);
  expect(railBody.width).toBeGreaterThanOrEqual(720);
  expect(
    Math.abs(railMain.width - initialMain.width - 136),
  ).toBeLessThanOrEqual(tolerance);
  expect(
    Math.abs(railBody.width - initialBody.width - 136),
  ).toBeLessThanOrEqual(tolerance);

  async function expectCatalogUnchanged() {
    await expect(graph).toHaveAttribute("aria-current", "page");
    await expect(
      body.getByRole("heading", { name: "Bookings", exact }),
    ).toBeVisible();
    await expect(main.getByLabel("Permission type", { exact })).toHaveValue(
      "Application",
    );
    await expect(
      main.getByRole("textbox", { name: "Search permissions", exact }),
    ).toHaveValue("on behalf");
    await expect(counts).toHaveText(originalCounts ?? "");
    await expect(family).toHaveAttribute("aria-expanded", "true");
    await expect(grid.getByRole("row")).toHaveText(
      originalRows.map((row) => row.trim()),
    );
    expect(calls).toEqual(originalCalls);
  }

  await expectCatalogUnchanged();
  await nav.getByRole("button", { name: "Expand navigation", exact }).click();
  await expect(nav).toHaveCSS("width", "200px");
  await expectBookingsLayout(page, "narrow", "same-row");
  const restoredBody = await box(body);
  expect(Math.abs(restoredBody.width - initialBody.width)).toBeLessThanOrEqual(
    tolerance,
  );
  await expectCatalogUnchanged();
  await testInfo.attach("915px catalog body widths", {
    body: JSON.stringify([
      initialBody.width,
      railBody.width,
      restoredBody.width,
    ]),
    contentType: "application/json",
  });
});
