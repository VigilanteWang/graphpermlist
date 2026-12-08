# #18 human review

This is the [historical schema 2 checklist at b03993c](https://github.com/VigilanteWang/graphpermlist/blob/b03993cd4f1cd1b187190c9dcf0890f5a1a86202/docs/verification/spfx-json-3-human-review.md),
the merge of [PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19).
That merge contains the checklist and fails the default source digest checks.
The three default inputs still match the manifest at
[27157cf](https://github.com/VigilanteWang/graphpermlist/commit/27157cf291c7ab998d87b4f41d135c5b3a569c9e),
before their formatting changed. See the [JSON implementation plan](../sharepoint-json-plan.md)
for the repair and the current verification baseline.

To reproduce the original successful default-input checks, use Node 22.16.0 and
npm 10.9.2 from the root at `27157cf`. Install
Playwright Chromium with `npx playwright install chromium` when needed. The
checks below use a new directory and reserved loopback ports.

```sh
npm ci
export PERMISSIONS_CONFIG=""
npm run typecheck
npm test
npm run build
npm run check:react

catalog_review_dir=$(mktemp -d)
export SQLITE_PATH="$catalog_review_dir/catalog.sqlite"
npm run db:migrate
npm run import:data
npm run import:data
npm run export:json -- --output "$catalog_review_dir/catalog" --generated-at 2026-11-20T00:00:00.000Z
npm run verify:json -- --output "$catalog_review_dir/catalog"
SQLITE_PATH="$catalog_review_dir/graph.sqlite" npm run db:migrate
node --input-type=module -e 'import { writeGraphManifest } from "./tests/fixtures/graph-manifest.mjs"; await writeGraphManifest(process.argv[1])' "$catalog_review_dir/graph"
SQLITE_PATH="$catalog_review_dir/graph.sqlite" PERMISSIONS_CONFIG="$catalog_review_dir/graph/catalog-resources.json" npm run import:data
```

1. Review the three original implementation commits in order. The package move leaves
   the existing bundles and source semantics intact. The reader uses one
   version ID for categories, families and definitions. The feature commit
   adds the default resources, migration, schema 2 and shared navigation. Then
   review the ETL follow-up. Extract, transform and export live under
   `catalog/etl/src`, the SQLite writer is under `apps/api/src/catalog/load`,
   and `catalog/json-format` still exposes `@graph/catalog-json/validation`.
   The validator in this revision accepts schema 2 for both manifest and snapshot.
2. Check that the first default import saves 1,917 ordinary definitions and
   the repeat reports the same three version IDs with `reused: true`. The separate
   one-entry Graph manifest saves 1,664 ordinary definitions and reports one
   item in `resources`.
   The default schema 2 artifact verifies with SHA-256
   `f03b0daffb23e8dccaf55c2fc6158fafb2905c0961d3cdde8af325efa9cf2f47`.
3. Run the API against the scratch SQLite file with
   `PORT=3228 CORS_ORIGINS=http://127.0.0.1:5328 npm run start:api`. In
   another terminal run
   `VITE_API_BASE_URL=http://127.0.0.1:3228/api/v1 npm run dev -w @graph/web -- --port 5328 --strictPort`.
   Open `http://127.0.0.1:5328` and check the following.

   | Resource          | Browse path           | Visible definitions | Permission rows | RSC excluded |
   | ----------------- | --------------------- | ------------------: | --------------: | -----------: |
   | Microsoft Graph   | Category, then family |               1,660 |           1,034 |           60 |
   | Power BI Service  | Family                |                 204 |             202 |            0 |
   | SharePoint Online | Family                |                  49 |              34 |            0 |

   On Home, expand each resource's data details and compare its file name
   and SHA-256 with [the historical manifest](https://github.com/VigilanteWang/graphpermlist/blob/27157cf291c7ab998d87b4f41d135c5b3a569c9e/data/catalog-resources.json).
   Verify Power BI `Tenant.Read.All` shows Application and Delegated in
   one row. Verify Graph and SharePoint `Sites.Read.All` have their own
   definition GUIDs and consent text. With global filters selected, switch
   resources and confirm global filters survive while the previous family,
   category and detail close. Use the keyboard to enter a Graph category
   and return to its card, and close a detail to return focus to its trigger.
   Stop both scratch services when finished.

4. Run `node --test tests/multi-resource.test.mjs tests/json-parity.test.mjs tests/json-client.test.mjs`.
   Expect all tests to pass. The sanitizer drops synthetic credential and
   extra permission fields and preserves the public source data. Import and
   publication checks include invalid App ID/digest rollback,
   SQLite write failure in a mixed batch, fixed-time publication, schema
   validation and per-resource source/definition parity. The client refreshes
   from two schema 2 versions, then loads the previous verified manifest and
   restores that version's category and details. Graph-only JSON publishes
   through a single-entry manifest. Schema 1 manifests and snapshots return
   `unsupported-schema`.
5. Run Chromium with the default manifest, the fourth-resource test manifest
   and a single-entry Graph manifest. The fourth-resource generator writes
   two synthetic definitions and registers them in a copy of the real manifest.

   ```sh
   CATALOG_TEST_API_PORT=3229 CATALOG_TEST_WEB_PORT=5329 npm run test:browser
   catalog_fourth_dir=$(mktemp -d)
   node tests/fixtures/add-verification-resource.mjs "$catalog_fourth_dir"
   CATALOG_TEST_RESOURCE_CONFIG="$catalog_fourth_dir/catalog-resources.json" \
     CATALOG_TEST_API_PORT=3229 CATALOG_TEST_WEB_PORT=5329 \
     npm run test:browser -- tests/browser/multi-resource.spec.ts
   CATALOG_TEST_RESOURCE_CONFIG="$catalog_review_dir/graph/catalog-resources.json" \
     CATALOG_TEST_API_PORT=3229 CATALOG_TEST_WEB_PORT=5329 \
     npm run test:browser -- tests/browser/multi-resource.spec.ts --grep 'single-entry manifest'
   ```

   Expect the default suite to skip both manifest-specific cases. The
   fourth-resource run passes five cases, with the single-entry case skipped.
   The single-entry run verifies the standard Home, all 1,664 definitions
   and the Graph source in one resource request, followed by category and
   family requests when browsing Graph.

6. Check that the production build still emits the existing API SPFx package
   and that React and compiled dependency checks pass. The website and SPFx
   retain API clients in this stage. Two-mode host initialization and
   SharePoint transport are #14. Actual tenant runtime, permissions and rollback
   to the previous verified schema 2 release are #15.

## On-demand reads

1. In the scratch website above, capture `/api/v1/resources` requests in
   DevTools. Home only calls the resource list. Enter Graph and expect
   `categories` and `families`. Enter Exchange, type a keyword, and change the
   type, consent, family and disabled filters. Each change queries the scoped
   list, and the family options stay fixed within Exchange. Power BI and
   SharePoint each load their own permission list and family metadata. Graph's
   unfiltered family endpoint returns 406 pairs.
2. Query Graph detail `User.Read?permissionType=Delegated` and compare against
   the previous PR head [668cbe0](https://github.com/VigilanteWang/graphpermlist/commit/668cbe01c24b70c3819e06b6fc561eb4b56a6057) with the same imported database. The body is
   equivalent and SQLite uses `catalog_definition_value` for version/value.
   Query Exchange and Exchange + Mail. Their candidate reads contain 73 and
   13 definitions respectively, along with a separate lookup for the activity
   pointer. Check that detail `allDefinitions` keeps hidden definitions while
   `item.definitions` follows the active filters.
3. Run `node --test tests/catalog.test.mjs tests/client.test.mjs tests/json-client.test.mjs`
   after building. Expect version pinning across a second connection's commit,
   same-type definition order, disabled-only family pairs, explicit empty
   filters, direct family route errors and cancellation to pass. The Chromium
   suite compares the same ExplorerShell using HTTP and a published schema 2
   snapshot.

Record `pass`, `change-needed` or `blocked` on [#18](https://github.com/VigilanteWang/graphpermlist/issues/18)
with the step, expected/observed result and sanitized evidence.
