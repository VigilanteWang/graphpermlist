import { expect, type Locator, type Page } from "@playwright/test";
import type { CatalogResourceSummary } from "../../common/contracts/src/index.js";

export function homeTitle(displayName: string) {
  if (displayName === "SharePoint Online") return "SharePoint";
  if (displayName === "Power BI Service") return "Power BI";
  return displayName;
}

const introductions = new Map([
  ["Microsoft Graph", "Microsoft 365 and Microsoft Entra."],
  ["SharePoint Online", "SharePoint sites, lists, and files."],
  ["Power BI Service", "Power BI workspaces, reports, and semantic models."],
]);

const glossary = [
  [
    "Permission",
    "A named access capability, such as Mail.Read. Application permissions let an app act on its own. " +
      "Delegated permissions let it act on behalf of a signed-in user.",
  ],
  [
    "Definition",
    "An individual Application or Delegated entry with its own GUID, official title and description, and enabled status. " +
      "A permission name can have more than one definition.",
  ],
  [
    "How permissions are organized",
    "Browse by API and permission family. Some APIs group families by service, such as Exchange in Microsoft Graph. " +
      "For example, Mail.Read and Mail.Send belong to the Mail family.",
  ],
  [
    "Approval",
    "Covers company-defined approval requirements for Data Protection, Security, and Service Owners.",
  ],
];

export async function expectHomeContent(
  root: Page | Locator,
  resources: CatalogResourceSummary[],
  { cloudVisible }: { cloudVisible?: boolean } = {},
) {
  const main = root.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    "Select an API",
  );
  const cards = main.getByRole("group", { name: "API resources" });
  await expect(cards.getByRole("button")).toHaveCount(resources.length);
  for (const {
    displayName,
    permissionCount,
    totalDefinitionCount,
  } of resources) {
    const card = cards.getByRole("button", {
      name: `Browse ${homeTitle(displayName)}`,
      exact: true,
    });
    await expect(card.locator("h2")).toHaveText(homeTitle(displayName));
    const intro = introductions.get(displayName);
    const counts = `${permissionCount} permissions ${totalDefinitionCount} definitions`;
    if (intro)
      await expect(card.getByText(intro, { exact: true })).toBeVisible();
    await expect(card.locator('[id$="-counts"]')).toHaveText(counts, {
      useInnerText: true,
    });
    await expect(card).toHaveAccessibleDescription(
      intro ? `${intro} ${counts}` : counts,
    );
  }
  await expect(
    main.getByText(/enabled definitions|definitions including disabled/),
  ).toHaveCount(0);
  await expect(
    main.getByRole("button", { name: /catalog data details/ }),
  ).toHaveCount(0);
  await expect(
    main.getByText(
      /Compare Application and Delegated permissions, consent requirements and official descriptions/,
    ),
  ).toHaveCount(0);

  const about = main.getByRole("heading", {
    name: "About this catalog",
    exact: true,
  });
  await expect(about).toBeVisible();
  await expect(about.locator("..")).toHaveCSS("border-top-width", "0px");
  await expect(
    main.getByText(
      "Explore API permissions across Microsoft Graph, SharePoint Online, and Power BI. " +
        "Search by name, GUID, or official wording to compare Application and Delegated permissions and check consent requirements.",
      { exact: true },
    ),
  ).toBeVisible();
  const terms = main.getByRole("table", {
    name: "Catalog glossary",
    exact: true,
  });
  await expect(terms.getByRole("rowheader")).toHaveText(
    glossary.map(([label]) => label),
  );
  for (const [, description] of glossary) {
    await expect(
      terms.getByRole("cell", { name: description, exact: true }),
    ).toBeVisible();
  }

  const nav = root.getByRole("navigation", { name: "Resources" });
  await expect(
    nav.getByText(/Standalone website|SharePoint Web Part|Read-only/),
  ).toHaveCount(0);
  // The test runner can explicitly override the build setting, including a local .env.
  const expectedCloud = process.env.PERMISSIONS_OUTPUT_NAME?.trim();
  await expect(main.getByText(/^Current cloud:/)).toHaveCount(0);
  const cloud = nav.getByText(/^Current cloud:/);
  if (expectedCloud === "") await expect(cloud).toHaveCount(0);
  else if (expectedCloud) {
    await expect(cloud).toHaveText(`Current cloud: ${expectedCloud}`);
    if (cloudVisible === true) await expect(cloud).toBeVisible();
    if (cloudVisible === false) await expect(cloud).toBeHidden();
  }
}
