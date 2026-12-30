import { expect, type Page } from "@playwright/test";

export async function checkApiReuse(page: Page) {
  const requests: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes("/api/v1/resources/")) requests.push(url);
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const counts = page.getByTestId("catalog-counts");
  await button("Browse Microsoft Graph").click();
  await expect(button("Open Exchange")).toBeVisible();
  expect(requests.map((url) => url.pathname.split("/").at(-1))).toEqual([
    "categories",
  ]);
  requests.length = 0;

  for (const [name, total] of [
    ["Exchange", "54 permissions · 73 definitions"],
    ["Bookings", "4 permissions · 8 definitions"],
  ] as const) {
    const card = button("Open " + name);
    await card.click();
    await expect(counts).toHaveText(total);
    expect(
      requests.splice(0).map((url) => url.searchParams.get("category")),
    ).toEqual([name.toLowerCase()]);
    await button("Back to categories").click();
    await expect(card).toBeFocused();
    await expect(counts).toHaveText("1034 permissions · 1660 definitions");
    await card.press("Enter");
    await expect(counts).toHaveText(total);
    expect(requests).toEqual([]);
    if (name === "Exchange") {
      await button("Back to categories").click();
      await expect(card).toBeFocused();
      expect(requests).toEqual([]);
    }
  }

  await button("Expand all").click();
  const trigger = button("Bookings.Manage.All");
  for (const expected of [1, 0]) {
    await trigger.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("6b22000a-1228-42ec-88db-b8c00399aecb");
    await expect(dialog).toContainText("7f36b48e-542f-4d3b-9bcb-8406f0ab9fdb");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    expect(
      requests.splice(0).map((url) => url.pathname.split("/").at(-1)),
    ).toEqual(expected ? ["Bookings.Manage.All"] : []);
  }

  for (const [type, cold] of [
    ["Application", true],
    ["Delegated", true],
    ["Application", false],
  ] as const) {
    await page
      .getByLabel("Permission type", { exact: true })
      .selectOption(type);
    await expect(counts).toHaveText("4 permissions · 4 definitions");
    const row = page.getByRole("row").filter({ has: trigger });
    await expect(row).toContainText(type);
    await expect(row).not.toContainText(
      type === "Application" ? "Delegated" : "Application",
    );
    expect(
      requests.splice(0).map((url) => url.searchParams.get("permissionType")),
    ).toEqual(cold ? [type] : []);
  }
}
