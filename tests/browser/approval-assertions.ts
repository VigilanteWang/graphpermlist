import { expect, type Locator, type Page } from "@playwright/test";
import { resolve } from "node:path";

export const usingExample =
  resolve(process.env.PERMISSIONS_APPROVALS_CSV ?? "") ===
  resolve("data/commercial/permission-approvals.example.csv");

const labels = ["DP Approval", "Security", "Owner Approval"];
// H05「蓝调时刻」按 DP、Security、Owner 排列，每项先核对 Filled，再核对 Regular。
const approvalColors = [
  ["rgb(18, 103, 255)", "rgb(44, 19, 127)"],
  ["rgb(0, 219, 248)", "rgb(98, 25, 193)"],
  ["rgb(169, 88, 255)", "rgb(57, 29, 167)"],
];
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

async function measureCards(cards: Locator, count: number) {
  await expect(cards).toHaveCount(count);
  await expect(cards.locator('svg[aria-hidden="true"]:has(path)')).toHaveCount(
    count,
  );
  const metrics = await cards.evaluateAll((nodes) =>
    nodes.map((card) => {
      const [title, description, footer] = Array.from(card.children);
      const [counts, icon] = Array.from(footer.children);
      const box = card.getBoundingClientRect();
      const image = icon.getBoundingClientRect();
      const first = title.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(title).lineHeight);
      return {
        width: box.width,
        height: box.height,
        title: title.textContent,
        titleLines: first.height / line,
        countLines:
          counts.getBoundingClientRect().height /
          parseFloat(getComputedStyle(counts).lineHeight),
        countText: counts instanceof HTMLElement ? counts.innerText : "",
        iconBottom: Math.round(box.bottom - image.bottom),
        iconSize: [Math.round(image.width), Math.round(image.height)],
        right: Math.round(box.right - image.right),
        bottom: Math.round(box.bottom - counts.getBoundingClientRect().bottom),
        descriptionGap: description.getBoundingClientRect().top - first.bottom,
        numberWeights: Array.from(
          counts.querySelectorAll("strong"),
          (el) => getComputedStyle(el).fontWeight,
        ),
        typography: [title, description, counts].map((el) => {
          const style = getComputedStyle(el);
          return [style.fontSize, style.lineHeight, style.fontWeight];
        }),
        textInsets: [title, description].map((el) => {
          const rect = el.getBoundingClientRect();
          return [rect.left - box.left, box.right - rect.right];
        }),
        footerGap:
          footer.getBoundingClientRect().top -
          description.getBoundingClientRect().bottom,
        countGap: image.left - counts.getBoundingClientRect().right,
      };
    }),
  );
  for (const item of metrics) {
    expect(item).toMatchObject({
      iconBottom: 19,
      height: 224,
      countLines: 2,
      iconSize: [40, 40],
      right: 19,
      bottom: 19,
      descriptionGap: 12,
      numberWeights: ["700", "700"],
      typography: [
        ["22px", "30px", "600"],
        ["14px", "22px", "400"],
        ["13px", "18px", "400"],
      ],
    });
    expect(item.countText).toMatch(/^\d+ permissions\n\d+ definitions$/);
    if (item.title === "Security & Compliance")
      expect(item.titleLines).toBeLessThanOrEqual(2);
    else expect(item.titleLines).toBe(1);
    expect(item.textInsets).toEqual([
      [19, 19],
      [19, 19],
    ]);
    expect(item.footerGap).toBeGreaterThanOrEqual(8);
    expect(item.countGap).toBeGreaterThanOrEqual(12);
    expect(item.width).toBeCloseTo(metrics[0].width, 1);
  }
  return metrics;
}

export async function checkApprovals(page: Page) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const search = page.getByRole("textbox", { name: "Search permissions" });
  const type = page.getByLabel("Permission type", { exact: true });
  const dialog = page.getByRole("dialog");
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const widths = [1420, 1040, 981, 580, 320];
  const resize = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    // Wait for ResizeObserver to move navigation above or beside the main content.
    await expect
      .poll(async () => {
        const nav = await page.getByRole("navigation").boundingBox();
        const main = await page.getByRole("main").boundingBox();
        return nav && main && nav.y + nav.height <= main.y;
      })
      .toBe(width < 640);
  };
  const home = page
    .getByRole("group", { name: "API resources" })
    .getByRole("button");
  const baseline = [];
  for (const width of widths) {
    await resize(width);
    const cards = await measureCards(home, 3);
    baseline.push(cards[0]);
  }
  await button("Browse Microsoft Graph").press("Enter");
  const categories = page.locator("button[data-category]");
  for (const [index, width] of widths.entries()) {
    await resize(width);
    const cards = await measureCards(categories, 17);
    expect(cards[0].width).toBeCloseTo(baseline[index].width, 1);
    expect(cards[0].typography).toEqual(baseline[index].typography);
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
  const reset = button("Reset filters");
  const disabled = page.getByRole("checkbox", { name: "Show disabled" });
  await expect(reset).toBeDisabled();
  await type.selectOption("Application");
  await expect(reset).toBeEnabled();
  await reset.press("Enter");
  await expect(type).toHaveValue("");
  await expect(reset).toBeDisabled();
  await disabled.check();
  await expect(reset).toBeEnabled();
  await reset.press("Space");
  await expect(disabled).not.toBeChecked();
  await expect(reset).toBeDisabled();
  await search.fill("Mail.Read");
  await type.selectOption("Delegated");
  const rowFor = (value: string) =>
    page.getByRole("row").filter({ has: button(value) });
  await expect(rowFor("Mail.Read").getByRole("img")).toHaveCount(3);
  await disabled.check();
  await reset.press("Enter");
  await expect(search).toHaveValue("");
  await expect(type).toHaveValue("");
  await expect(disabled).not.toBeChecked();
  await expect(reset).toBeDisabled();
  await expect(
    page.getByRole("heading", { name: "Exchange", exact: true }),
  ).toBeVisible();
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
    const adminHeader = page
      .getByRole("columnheader", { name: "Admin consent", exact: true })
      .first();
    expect((await adminHeader.boundingBox())?.width).toBe(128);
    const definitions = [
      ["Application", app],
      ["Delegated", delegated],
    ] as const;
    for (const [kind, values] of definitions) {
      if (!values) continue;
      const badges = row.getByText(kind, { exact: true });
      await expect(badges).toHaveCount(4);
      const tops = await badges.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().top),
      );
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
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
        else {
          const layers = icon.locator('svg[aria-hidden="true"]');
          await expect(layers).toHaveCount(state === "Yes" ? 2 : 1);
          await expect(layers.last()).toBeVisible();
          if (state === "Yes") {
            expect(await layers.first().boundingBox()).toEqual(
              await layers.last().boundingBox(),
            );
            const colors = await layers.evaluateAll((nodes) =>
              nodes.map(
                (node) =>
                  getComputedStyle(node.querySelector("path") ?? node).fill,
              ),
            );
            expect(colors).toEqual(approvalColors[i]);
          } else {
            const inherited = await icon.evaluate(
              (node) => getComputedStyle(node).color,
            );
            await expect(layers).toHaveCSS("fill", inherited);
          }
        }
      }
    }
    await trigger.press("Enter");
    await expect(dialog).toHaveAccessibleName(value + " details");
    await button("Copy permission name").press("Enter");
    await expect.poll(clipboard).toBe(value);
    await expect(dialog.getByText("Copied")).toBeVisible();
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
      const cells = card.locator("th, td");
      await expect(cells).toHaveCount(16);
      expect(
        await cells.evaluateAll((nodes) =>
          nodes.every(
            (node) => getComputedStyle(node).verticalAlign === "middle",
          ),
        ),
      ).toBe(true);
      const guid = (await card.getAttribute("aria-label"))?.split(" ")[1];
      expect(guid).toMatch(/^[0-9a-f-]{36}$/);
      await expect(card.getByRole("cell").first()).toHaveText(guid ?? "");
      await expect(card.getByRole("button", { name: "Copy GUID" })).toHaveCount(
        0,
      );
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    if (category) {
      await reset.press("Enter");
      await button("Back to categories").press("Enter");
      await expect(page.locator(`[data-category="${category}"]`)).toBeFocused();
    }
  }
}
