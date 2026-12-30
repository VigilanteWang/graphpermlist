import { expect, test, type Page } from "@playwright/test";

const resourcesPath = "/api/v1/resources";
const powerBiPath = `${resourcesPath}/00000009-0000-0000-c000-000000000000/permissions`;
const graphPath = `${resourcesPath}/00000003-0000-0000-c000-000000000000/categories`;
const debounceMs = 250;

function resourceButton(page: Page, name: string) {
  return page
    .getByRole("navigation", { name: "Resources" })
    .getByRole("button", { name, exact: true });
}

async function openPowerBi(page: Page) {
  await page.goto("/");
  await resourceButton(page, "Power BI Service").press("Enter");
  await expect(page.getByRole("button", { name: /^Tenant \(/ })).toBeVisible();
  const counts = page.getByTestId("catalog-counts");
  const initialCounts = await counts.innerText();

  // Advance only the page clock so request latency cannot change typing intervals.
  const initialTime = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: initialTime });
  await page.clock.pauseAt(new Date(initialTime.getTime() + 60_000));
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") return;
    const url = new URL(request.url());
    if (url.pathname === powerBiPath || url.pathname === graphPath) {
      url.searchParams.sort();
      requests.push(url.pathname + url.search);
    }
  });

  const search = page.getByRole("textbox", {
    name: "Search permissions",
    exact: true,
  });
  return { counts, initialCounts, requests, search };
}

test("typing report 75 ms apart updates the input and sends one Power BI GET", async ({
  page,
}) => {
  const { counts, requests, search } = await openPowerBi(page);
  for (const character of "report") {
    await search.press(character);
    await page.clock.runFor(75);
  }
  await expect(search).toHaveValue("report");
  await expect(search).toBeFocused();
  await page.clock.runFor(debounceMs - 75 - 1);
  expect(requests).toEqual([]);

  await page.clock.runFor(1);
  await expect(counts).toHaveText("8 permissions · 8 definitions");
  expect(requests).toEqual([`${powerBiPath}?q=report`]);
});

test("pausing between keystrokes submits each settled search", async ({
  page,
}) => {
  const { requests, search } = await openPowerBi(page);
  await search.press("r");
  await expect(search).toHaveValue("r");
  await page.clock.runFor(debounceMs + 50);
  await expect.poll(() => requests.slice()).toEqual([`${powerBiPath}?q=r`]);

  await search.press("e");
  await expect(search).toHaveValue("re");
  await page.clock.runFor(debounceMs + 50);
  await expect
    .poll(() => requests.slice())
    .toEqual([`${powerBiPath}?q=r`, `${powerBiPath}?q=re`]);
});

test("Chinese IME composition submits only the committed text", async ({
  page,
}) => {
  const { counts, requests, search } = await openPowerBi(page);
  await search.fill("r");
  await search.dispatchEvent("compositionstart", { data: "", bubbles: true });
  await search.fill("报");
  await expect(search).toHaveValue("报");
  await page.clock.runFor(debounceMs + 50);
  await search.fill("报表");
  await page.clock.runFor(debounceMs + 50);
  expect(requests).toEqual([]);

  await search.dispatchEvent("compositionend", { data: "报表", bubbles: true });
  await expect(search).toHaveValue("报表");
  await page.clock.runFor(debounceMs + 50);
  await expect(counts).toHaveText("0 permissions · 0 definitions");
  expect(requests).toEqual([`${powerBiPath}?q=${encodeURIComponent("报表")}`]);
});

test("clear and Reset filters apply immediately and cancel the pending term", async ({
  page,
}) => {
  const { counts, initialCounts, requests, search } = await openPowerBi(page);
  await search.fill("report");
  await page.clock.runFor(debounceMs + 50);
  await expect(counts).toHaveText("8 permissions · 8 definitions");
  expect(requests.splice(0)).toEqual([`${powerBiPath}?q=report`]);

  await search.fill("late-clear");
  await search.clear();
  await expect(search).toHaveValue("");
  await expect(counts).toHaveText(initialCounts);
  await page.clock.runFor(debounceMs + 50);
  expect(requests).toEqual([`${powerBiPath}?q=`]);
  requests.length = 0;

  const permissionType = page.getByLabel("Permission type", { exact: true });
  await permissionType.selectOption("Application");
  await expect(counts).not.toHaveText(initialCounts);
  expect(requests.splice(0)).toEqual([
    `${powerBiPath}?permissionType=Application&q=`,
  ]);

  await search.fill("late-reset");
  await page
    .getByRole("button", { name: "Reset filters", exact: true })
    .press("Enter");
  await expect(search).toHaveValue("");
  await expect(permissionType).toHaveValue("");
  await expect(counts).toHaveText(initialCounts);
  await page.clock.runFor(debounceMs + 50);
  expect(requests).toEqual([`${powerBiPath}?q=&showDisabled=false`]);
});

test("filter and resource changes immediately use the latest term without a later GET", async ({
  page,
}) => {
  const { requests, search } = await openPowerBi(page);
  await search.fill("report");
  await page
    .getByLabel("Permission type", { exact: true })
    .selectOption("Delegated");
  const filtered = `${powerBiPath}?permissionType=Delegated&q=report`;
  await expect.poll(() => requests.slice()).toEqual([filtered]);
  await page.clock.runFor(debounceMs + 50);
  expect(requests).toEqual([filtered]);

  await search.fill("dataset");
  await page
    .getByRole("checkbox", { name: "Show disabled", exact: true })
    .press("Space");
  const withDisabled = `${powerBiPath}?permissionType=Delegated&q=dataset&showDisabled=true`;
  await expect.poll(() => requests.slice()).toEqual([filtered, withDisabled]);
  await page.clock.runFor(debounceMs + 50);
  expect(requests).toEqual([filtered, withDisabled]);

  await search.fill("Sites.Read.All");
  await resourceButton(page, "Microsoft Graph").press("Enter");
  await expect(search).toHaveValue("Sites.Read.All");
  await expect(
    page.getByRole("button", { name: "Open SharePoint", exact: true }),
  ).toBeVisible();
  const navigated = `${graphPath}?permissionType=Delegated&q=Sites.Read.All&showDisabled=true`;
  await page.clock.runFor(debounceMs + 50);
  expect(requests).toEqual([filtered, withDisabled, navigated]);
});

test("an empty composition result immediately restores the original list", async ({
  page,
}) => {
  const { counts, initialCounts, search } = await openPowerBi(page);
  await search.fill("report");
  await page.clock.runFor(debounceMs + 50);
  await expect(counts).toHaveText("8 permissions · 8 definitions");
  await search.dispatchEvent("compositionstart");
  await search.clear();
  await search.dispatchEvent("compositionend", { data: "" });
  await expect(counts).toHaveText(initialCounts);
});

test("navigation during composition keeps the preceding unsubmitted text", async ({
  page,
}) => {
  const { requests, search } = await openPowerBi(page);
  await search.fill("report");
  await search.dispatchEvent("compositionstart");
  await search.fill("report报");
  await resourceButton(page, "Microsoft Graph").press("Enter");
  await expect(search).toHaveValue("report");
  await page.clock.runFor(debounceMs + 50);
  await expect.poll(() => requests.slice()).toEqual([`${graphPath}?q=report`]);
});
