import { expect, type Page } from "@playwright/test";
import { resolve } from "node:path";

export const usingExample =
  resolve(process.env.PERMISSIONS_APPROVALS_CSV ?? "") ===
  resolve("data/commercial/permission-approvals.example.csv");

const labels = ["DP Approval", "Security", "Owner Approval"];
const missing = ["N/A", "N/A", "N/A"];
const mixed = ["No", "No", "Yes"];

export function trackExternalRequests(page: Page) {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.hostname !== "127.0.0.1")
      external.push(url.href);
  });
  return external;
}

export async function checkApprovals(page: Page) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const search = page.getByRole("textbox", { name: "Search permissions" });
  const type = page.getByLabel("Permission type", { exact: true });
  const dialog = page.getByRole("dialog");
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await button("Browse Microsoft Graph").press("Enter");
  const icons = page.getByTestId("category-card-icon");
  await expect(icons).toHaveCount(7);
  expect(
    await icons.evaluateAll((nodes) =>
      nodes.map((node) => node.closest("button")?.dataset.category).sort(),
    ),
  ).toEqual([
    "education",
    "openid",
    "platform",
    "search",
    "security-compliance",
    "tasks",
    "uncategorized",
  ]);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(async () =>
        icons.evaluateAll(async (nodes) =>
          Promise.all(
            nodes.map(async (node) => {
              const box = node.getBoundingClientRect();
              const counts =
                node.previousElementSibling?.getBoundingClientRect();
              const card = node.closest("button")?.getBoundingClientRect();
              if (!counts || !card) return false;
              const mask = getComputedStyle(node).maskImage;
              const src = mask.match(
                /data:image\/svg\+xml;base64,[\w+/=]+/,
              )?.[0];
              if (!src) return false;
              const image = new Image();
              image.src = src;
              await image.decode();
              return (
                box.width > 0 &&
                box.width === box.height &&
                box.left >= counts.right &&
                box.right <= card.right &&
                box.bottom <= card.bottom
              );
            }),
          ),
        ),
      )
      .toEqual(Array(7).fill(true));
  }
  await expect(search).toBeVisible();
  await expect
    .poll(async () => {
      const input = await search.boundingBox();
      const filter = await type.boundingBox();
      return input && filter && filter.y >= input.y + input.height;
    })
    .toBe(true);
  await button("Open Exchange").press("Enter");
  await search.fill("Mail.Read");
  await type.selectOption("Delegated");
  const rowFor = (value: string) =>
    page.getByRole("row").filter({ has: button(value) });
  await expect(rowFor("Mail.Read").getByRole("img")).toHaveCount(3);
  await button("Clear search").press("Enter");
  await expect(search).toHaveValue("");
  await expect(type).toHaveValue("Delegated");
  await type.selectOption("");
  await button("Back to categories").press("Enter");
  await expect(button("Open Exchange")).toBeFocused();
  for (const [category, value, app, delegated] of [
    ["exchange", "Mail.Read", ["Yes", "Yes", "Yes"], ["No", "No", "No"]],
    ["uncategorized", "Contracts.Read.All", ["No", "Yes", "N/A"], mixed],
    ["sharepoint-onedrive", "Sites.Read.All", missing, mixed],
    ["", "Sites.Read.All", missing, undefined],
  ] as const) {
    if (category)
      await page.locator(`[data-category="${category}"]`).press("Enter");
    else await button("SharePoint Online").press("Enter");
    await search.fill(value);
    const row = rowFor(value);
    const trigger = button(value);
    await expect(row.getByRole("img")).toHaveCount(delegated ? 6 : 3);
    await expect(
      page.getByRole("columnheader", { name: "Approval", exact: true }).first(),
    ).toBeVisible();
    const definitions = [
      ["Application", app],
      ["Delegated", delegated],
    ] as const;
    for (const [kind, values] of definitions) {
      if (!values) continue;
      const group = row
        .getByRole("gridcell")
        .last()
        .getByText(kind, { exact: true })
        .locator("../..");
      for (const [i, state] of values.entries()) {
        const icon = group.getByRole("img").nth(i);
        const hint = labels[i] + ": " + state;
        await expect(icon).toHaveAccessibleName(hint);
        await expect(icon).toHaveAttribute("title", hint);
        if (state === "N/A") await expect(icon).toHaveText(state);
        else await expect(icon.locator("svg")).toBeVisible();
      }
    }
    await trigger.press("Enter");
    await expect(dialog).toHaveAccessibleName(value + " details");
    await button("Copy permission name").press("Enter");
    await expect.poll(clipboard).toBe(value);
    await expect(dialog.getByText("permission name copied.")).toBeVisible();
    for (const [kind, values] of definitions) {
      if (!values) continue;
      const card = dialog.getByRole("region", {
        name: new RegExp("^" + kind + " "),
      });
      await expect(card.getByRole("rowheader")).toHaveText([
        "GUID",
        "Description",
        "Consent message",
        "Admin consent required",
        "Enabled",
        ...labels,
      ]);
      await expect(
        card
          .getByRole("cell")
          .allTextContents()
          .then((cells) => cells.slice(-3)),
      ).resolves.toEqual(values);
      const guid = (await card.getAttribute("aria-label"))?.split(" ")[1];
      expect(guid).toMatch(/^[0-9a-f-]{36}$/);
      await card.getByRole("button", { name: "Copy GUID" }).press("Enter");
      await expect.poll(clipboard).toBe(guid);
      await expect(card.getByText("GUID copied.")).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    if (category) {
      await button("Clear search").press("Enter");
      await button("Back to categories").press("Enter");
      await expect(page.locator(`[data-category="${category}"]`)).toBeFocused();
    }
  }
}
