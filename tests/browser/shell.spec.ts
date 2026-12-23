import { test, expect, type Locator } from "@playwright/test";

async function widthOf(locator: Locator) {
  return (await locator.boundingBox())?.width ?? 0;
}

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

test("the desktop toggle preserves focus and its choice on both sides of the root breakpoint", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 915, height: 705 });
  await page.goto("/");
  const root = page.getByTestId("explorer-root");
  const nav = page.getByRole("navigation", { name: "Resources" });
  const main = page.getByRole("main");
  const collapse = nav.getByRole("button", {
    name: "Collapse navigation",
    exact: true,
  });
  const expand = nav.getByRole("button", {
    name: "Expand navigation",
    exact: true,
  });
  const home = nav.getByRole("button", { name: "Home", exact: true });
  await expect(
    main.getByRole("heading", { name: "Select an API", exact: true }),
  ).toBeVisible();
  await expect.poll(() => widthOf(nav)).toBeCloseTo(200, 0);
  const expandedMainWidth = await widthOf(main);
  await collapse.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(expand).toBeFocused();
  await expect.poll(() => widthOf(nav)).toBeCloseTo(64, 0);
  expect((await widthOf(main)) - expandedMainWidth).toBeCloseTo(136, 0);
  const layout = nav.locator("..");
  await expect(layout).toHaveCSS("transition-duration", "0s");
  const icon = home.locator("svg");
  await expect(icon).toHaveCSS("transition-duration", "0s");
  await expect(icon).toHaveCSS("transition-delay", "0s");
  await expand.press("Enter");
  await expect(collapse).toBeFocused();
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => widthOf(nav)).toBeCloseTo(200, 0);
  await collapse.press("Space");
  await expect(expand).toBeFocused();
  await expect.poll(() => widthOf(nav)).toBeCloseTo(64, 0);

  for (const collapsed of [true, false]) {
    const toggle = collapsed ? expand : collapse;
    await toggle.focus();
    await page.setViewportSize({ width: 639, height: 705 });
    await expect.poll(() => widthOf(root)).toBeCloseTo(639, 0);
    await expect(nav).toHaveCSS("height", "56px");
    await expect(toggle).toBeHidden();
    await expect(home).toBeFocused();
    await page.setViewportSize({ width: 640, height: 705 });
    await expect.poll(() => widthOf(root)).toBeCloseTo(640, 0);
    await expect(toggle).toBeVisible();
    await expect(home).toBeFocused();
    await expect.poll(() => widthOf(nav)).toBeCloseTo(collapsed ? 64 : 200, 0);
    if (collapsed) await expand.press("Space");
  }
});

test("the phone navigation is one keyboard-accessible icon row at 498, 390 and 320px", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Resources" });
  const destinations = nav.getByTestId("resource-destination");
  const home = nav.getByRole("button", { name: "Home", exact: true });
  const graph = nav.getByRole("button", {
    name: "Microsoft Graph",
    exact: true,
  });
  const title = nav.getByText("Permissions Explorer", { exact: true });
  const lastUpdate = nav.getByText(/^Updated:/);
  await expect(lastUpdate).toBeVisible();
  for (const width of [498, 390, 320]) {
    await page.setViewportSize({ width, height: 705 });
    await expect(nav).toHaveCSS("height", "56px");
    await expect(title).toBeHidden();
    await expect(
      nav.getByRole("button", { name: /^(Collapse|Expand) navigation/ }),
    ).toHaveCount(0);
    await expect(lastUpdate).toHaveCount(1);
    await expect(lastUpdate).toBeHidden();
    const graphics = await destinations.evaluateAll((buttons) =>
      buttons.map((button) => {
        const icon = button.querySelector("svg");
        const label = button.querySelector("span[aria-hidden=true]");
        return {
          icon: icon && getComputedStyle(icon).visibility,
          label: label && getComputedStyle(label).visibility,
        };
      }),
    );
    for (const layers of graphics) {
      expect(layers).toEqual({ icon: "visible", label: "hidden" });
    }
    const boxes = await destinations.evaluateAll((buttons) =>
      buttons.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(4);
    for (const [index, box] of boxes.entries()) {
      expect(box.y).toBeCloseTo(boxes[0].y, 0);
      expect(box.height).toBeCloseTo(44, 0);
      expect(box.width).toBeGreaterThanOrEqual(43);
      expect(box.width).toBeLessThanOrEqual(101);
      if (index > 0) expect(box.x).toBeGreaterThan(boxes[index - 1].x);
    }
    await expect.poll(() => widthOf(nav)).toBeCloseTo(width, 0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await home.focus();
  await page.keyboard.press("Tab");
  await expect(graph).toBeFocused();
  expect(
    await graph.evaluate((element) => element.matches(":focus-visible")),
  ).toBe(true);
  await expect(graph).toHaveCSS("outline-style", "solid");
  await expect(page.getByRole("tooltip")).toHaveText("Microsoft Graph");
  await page.keyboard.press("Enter");
  await expect(graph).toHaveAttribute("aria-current", "page");
  await expect(graph).not.toHaveCSS(
    "background-color",
    await home.evaluate((element) => getComputedStyle(element).backgroundColor),
  );
  const indicator = await graph.evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return [style.width, style.height, style.backgroundColor];
  });
  expect(indicator.slice(0, 2)).toEqual(["20px", "3px"]);
  expect(indicator[2]).not.toBe("rgba(0, 0, 0, 0)");
  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  await search.focus();
  await page.setViewportSize({ width: 915, height: 705 });
  await expect.poll(() => widthOf(nav)).toBeCloseTo(200, 0);
  await page.setViewportSize({ width: 320, height: 705 });
  await expect(nav).toHaveCSS("height", "56px");
  await expect(search).toBeFocused();
});

test("normal motion interpolates navigation width and fades both layers during rapid reversal", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 915, height: 705 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Resources" });
  await expect(nav.locator("..")).toHaveCSS("transition-duration", "0s");
  const collapse = nav.getByRole("button", {
    name: "Collapse navigation",
    exact: true,
  });
  const home = nav.getByRole("button", { name: "Home", exact: true });
  const samples = await collapse.evaluate(async (toggle) => {
    if (!(toggle instanceof HTMLElement))
      throw new Error("Missing desktop toggle");
    const nav = toggle.closest("nav, [role=navigation]");
    const home = nav?.querySelector(
      '[data-testid="resource-destination"][aria-label="Home"]',
    );
    const icon = home?.querySelector("svg");
    const label = home?.querySelector("span[aria-hidden=true]");
    if (!nav || !icon || !label)
      throw new Error("Missing Home destination layers");
    const observations: { width: number; icon: number; label: number }[] = [];
    const started = performance.now();
    let reversed = false;
    toggle.click();
    while (performance.now() - started < 1600) {
      await new Promise<number>(requestAnimationFrame);
      const width = nav.getBoundingClientRect().width;
      const iconOpacity = Number(getComputedStyle(icon).opacity);
      const labelOpacity = Number(getComputedStyle(label).opacity);
      observations.push({ width, icon: iconOpacity, label: labelOpacity });
      if (
        !reversed &&
        width > 65 &&
        width < 190 &&
        iconOpacity > 0 &&
        iconOpacity < 1
      ) {
        toggle.click();
        reversed = true;
      } else if (
        reversed &&
        width >= 199.5 &&
        iconOpacity === 0 &&
        labelOpacity === 1
      ) {
        break;
      }
    }
    return { observations, reversed };
  });
  expect(samples.reversed).toBe(true);
  expect(samples.observations.some(({ label }) => label > 0 && label < 1)).toBe(
    true,
  );
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => widthOf(nav)).toBeCloseTo(200, 0);
  await expect(home.locator("svg")).toHaveCSS("opacity", "0");
  await expect(home.getByText("Home", { exact: true })).toHaveCSS(
    "opacity",
    "1",
  );
  const graph = nav.getByRole("button", {
    name: "Microsoft Graph",
    exact: true,
  });
  await graph.click();
  await expect(graph).toHaveAttribute("aria-current", "page");
  await expect
    .poll(() =>
      nav.locator("..").evaluate((element) => element.getAnimations().length),
    )
    .toBe(0);
  await page.setViewportSize({ width: 639, height: 705 });
  await expect(nav).toHaveCSS("height", "56px");
  await expect(nav.locator("..")).toHaveCSS("transition-duration", "0s");
});
