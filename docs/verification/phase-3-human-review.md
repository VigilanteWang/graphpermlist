# Stage #5 human-review checklist

This is the [historical checklist at 53d85a1](https://github.com/VigilanteWang/graphpermlist/blob/53d85a1af7d2201a13966939eb2230f99d10dba5/docs/verification/phase-3-human-review.md).
Use that commit to reproduce the commands and expected results below. Pending items
reflect the stage handoff.

Parent: [#2](https://github.com/VigilanteWang/graphpermlist/issues/2).
Stage PR: [#9](https://github.com/VigilanteWang/graphpermlist/pull/9).
Stage: [#5](https://github.com/VigilanteWang/graphpermlist/issues/5).
Read the stage PR, [verification](https://github.com/VigilanteWang/graphpermlist/blob/53d85a1af7d2201a13966939eb2230f99d10dba5/docs/verification/phase-3.md),
[UI guide](https://github.com/VigilanteWang/graphpermlist/blob/53d85a1af7d2201a13966939eb2230f99d10dba5/docs/ui-development.md),
and [API contract](https://github.com/VigilanteWang/graphpermlist/blob/53d85a1af7d2201a13966939eb2230f99d10dba5/docs/api-contract.md).

Record **pass / change needed / blocked** per section, with reproducible steps and
sanitized screenshots/network evidence. Do not include tenant IDs, credentials,
personal paths or private permission/grant information. The source is a definition
snapshot, not tenant authorization state.

1. **Reproduce setup.** From a clean checkout, use Node `.nvmrc` and npm 10.9.2;
   run `npm ci`, `npm run verify:data`, `npm run build:shared`, `npm run build:api`.
   Set `SQLITE_PATH` to a disposable local file, then run `npm run db:migrate`,
   `npm run import:data` twice. Expect 1,664 ordinary definitions and second-import
   reuse for the versioned input. Start `npm run start:api` and `npm run dev:web`
   separately with the same database and matching API/CORS configuration.
2. **Home and navigation.** Expect English introductory text explaining Catalog,
   Permission, Definition, service/family grouping and same-name Application/Delegated
   rows. Expand **Catalog data details** to inspect source hash/import time/classification,
   1,660 enabled and 1,664 all ordinary definitions, and 60 excluded RSC definitions.
   Open Graph and inspect categories/counts; Power BI and resource SharePoint cannot
   be entered. Graph SharePoint / OneDrive remains an ordinary Graph category.
   On the standalone desktop, expect a larger sidebar title, gray inactive navigation
   buttons, full-viewport sidebar and bottom host/cloud/read-only label. Scroll the
   right main content; the sidebar must stay put. Resource cards wrap with 240–340px
   widths (shrink only in smaller containers), equal 200px height and keyboard access
   to Microsoft Graph; the other two cards are disabled Coming soon placeholders.
   At 320/360px, navigation becomes a compact header and main content scrolls below.
   Navigate from the bottom of Graph to Home; the new page starts at the top.
3. **Search/filters/counts.** Search `Mail.Read` globally, then open Exchange.
   Compare `/categories` and `/permissions` with the same query. GUID
   `e1fe6dd8-ba31-4d61-89e7-88639da4683d` must find User.Read in Entra, but not Exchange.
   Application + Not required must produce no matches. Delegated + Not required
   returns only matching definitions. Test Permission family and Show disabled;
   `AgentCard.Read.All` is hidden by default and visible with Show disabled.
4. **Rows/details.** Inspect User.Read (Delegated only) and Mail.Read (two definitions).
   Check every column against official fields from the API; type badges include text.
   Under a Delegated filter, Mail.Read's row has that type but details retain both
   GUIDs and official descriptions, per-type admin consent, enabled state and
   Delegated user consent fields. Copy the permission name and paste it; deny Clipboard and expect
   a manual selection field, never a false success. Check long official text.
5. **Browsing and keyboard.** Open/collapse individual families and Expand all/Collapse
   all; search should hide non-matching groups and open matches. Reset filters restores
   the prior expansion state. Entering/returning keeps all current criteria and restores
   card focus on return. Revisit Exchange after selecting Delegated + EWS globally;
   the family/type/text/admin/disabled controls must not revert to old category values.
   Type continuously without losing focus. Use Tab, Shift+Tab, grid arrow keys, Enter,
   Escape and Close; modal focus stays inside, and closing restores the permission
   trigger. Inspect visible focus and keyboard-only navigation.
6. **Layout/motion/isolation.** Test 320/360px viewport and a 320px Web Part-like container
   inside a wide window. The document must not overflow; wide DataGrids scroll locally.
   Open details, resize, and scroll long text. Only the catalog body transitions;
   resource nav and search/filter toolbar do not move. Enable reduced motion and
   expect no body transition. Check neighboring host content remains styled normally.
7. **States and failure recovery.** `npm run test:browser` covers real imported data plus
   explicit injected loading/unimported/errors. Manually stop/restart the API and Retry.
   Errors must not display a false empty catalog. Rapidly change searches; late old
   responses must not replace the newest query's results.
8. **Automated/build checks.** Run `npm run typecheck`, `npm test`, `npm run build`,
   `npm run check:react`, `npm run test:browser`. Expect all tests/checks to pass and
   a generated `.sppkg`. Heft currently has zero Web Part-specific Jest suites;
   package success alone does not validate SharePoint runtime.
9. **Actual SharePoint — blocked pending environment/authorization.** After explicitly
   authorized test deployment, configure a trusted reachable HTTPS API and exact
   CORS origin using the UI guide. Verify TLS/GET/OPTIONS in the browser; load the
   actual package on a SharePoint page. Compare categories, counts, filters, rows,
   full details and copying with Vite against the same snapshot. Check host dark/light
   mode, neighboring web parts, narrow columns, navigation/disposal, property updates,
   one React root, request cancellation and no duplicated UI. Record tested tenant
   environment without publishing identifiers. This stage makes no runtime pass claim.

Remaining scope: actual SharePoint page, target Firefox/Safari/Edge versions, other
OS/architectures and hosted CI are unverified. Review and merge require a human decision.
Keep #5/#2 open; start #6 only after the stage PR is merged and the user authorizes it.
