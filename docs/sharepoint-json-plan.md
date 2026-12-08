# SharePoint JSON increment

Parent: [#11](https://github.com/VigilanteWang/graphpermlist/issues/11).
Latest issue bodies are authoritative; this file records decisions and evidence.
The [V1 plan](implementation-plan.md) remains historical. No previous SharePoint
runtime gap is reclassified as passed by this increment.

## Sequential stages

1. [#12](https://github.com/VigilanteWang/graphpermlist/issues/12): neutral client,
   snapshot contracts, pure query core and existing-entry regression.
   [PR #16](https://github.com/VigilanteWang/graphpermlist/pull/16) merged into main.
2. [#13](https://github.com/VigilanteWang/graphpermlist/issues/13): offline export,
   validation, publication files and browser JSON client. See the
   [stage 2 handoff](#stage-2-delivery-and-verification).
3. [#18](https://github.com/VigilanteWang/graphpermlist/issues/18): module migration,
   CatalogReader and configurable multi-resource catalogs with schema 2. Starts from
   PR #17 merged into main at `c5e4132`.
4. [#14](https://github.com/VigilanteWang/graphpermlist/issues/14): website and existing
   SPFx configuration for API or JSON and SharePoint file transport.
5. [#15](https://github.com/VigilanteWang/graphpermlist/issues/15): independent review,
   clean reproduction and actual SharePoint runtime acceptance across both modes.

Each stage starts from verified latest main after its predecessor PR merges. Use
one codex/ branch and PR per stage. No merge, issue closure, tenant upload, permission
change or deployment is authorized by successful checks. Stop after each stage.

## Product and code boundaries

The website and existing SPFx use the same `common/ui` and inject a neutral
`CatalogClient`. The final delivery keeps one solution, Web Part and sppkg with
existing IDs and package name. #14 owns website build-time selection and SPFx
initialization from a SharePoint configuration file, including existing API property
compatibility. #15 owns actual SharePoint runtime acceptance.

- `common/contracts` exposes type-only client, query, model, HTTP and JSON contracts.
- `catalog/query` provides pure filtering, merging, counts and details through
  `@graph/catalog-core`. The Node API and JSON client share this package.
- `catalog/api-client` provides `createApiCatalogClient()` and its compatible
  `createCatalogClient()` alias. `catalog/json-client` provides `JsonCatalogClient`.
- `catalog/json-format` validates schema 3 manifests and snapshots via
  `@graph/catalog-json/validation`. The offline CLI manages file I/O under
  `catalog/etl/src/export`, using the same validation as the browser.
- `catalog/etl/src/extract` retains the Node-only `@graph/catalog-source` entry for
  resource manifests, source validation and sanitization. `catalog/etl/src/transform`
  provides pure modeling and classification through `@graph/catalog-ingest`.
  The JSON exporter and the SQLite writer in `apps/api/src/catalog/load` consume
  the same transform output. Browser paths use the query and format packages.
  JSON runtime requires no Nest, SQLite or customer Azure resources.

All query filters act on the same definition before value merging. Same-type,
same-value definitions with different GUIDs survive. Counts and visibleTypes use
matching definitions; detail.allDefinitions retains all definitions of the exact
case-sensitive value. Disabled is hidden by default; upstream validation/import
excludes RSC. Unknown category/family yields no matches. Text sorting remains JS
lexical ordering; definitions sort by type, with stable input order within a type.

## JSON publication contract

The [JSON contract](../common/contracts/src/catalog-json-model.ts) describes the static
schema. The current definition records the admin consent result and omits the
derived rule label. Schema 1 and schema 2 publications require regeneration
for the current reader.

- CatalogJsonManifest: schemaVersion: 3, version, snapshot, artifactSha256.
  snapshot is a filename relative to the configured manifest directory, such as
  catalog-<version>.json. Version/path validation must reject absolute URLs,
  schemes, encoded separators, dot segments and directory escape. The host can
  configure a different site path on its own origin with real file access.
- CatalogJsonSnapshot: schemaVersion: 3, version, generatedAt, resources.
  Each resource includes its own source, classificationHash, browseMode,
  resourceId (Resource App ID), displayName, categories, category/family pairs
  and definitions. Each definition has value/category/family,
  the current PermissionDefinition and safe rawDefinition fields (Application
  allowedMemberTypes/origin/displayName/description; Delegated type/admin/user
  consent fields). Do not retain tenant/object/credential fields. Validation must
  check raw/normalized field agreement, type/consent/enabled rules and references.
- Definition identity is resourceId + permissionType + GUID. Display row identity
  is resourceId + value. Same value must have consistent category/family. Distinct
  GUIDs must never be deduplicated by value. Resource/category/family identifiers
  and references must be validated before any core query.
- source.sha256 hashes original input bytes; source.fileName is a safe logical
  name, never a private input path. source.classificationVersion and per-resource
  classificationHash identify classification; source.excludedRscCount traces RSC.
- generatedAt is the actual offline generation timestamp (UTC ISO 8601). The JSON
  client includes it in query source metadata. CatalogImportSource.importedAt is the
  actual database import time. Reproduce an artifact with the same inputs,
  classification rules and explicit generation timestamp.
- manifest.artifactSha256 is lowercase SHA256 over the exact snapshot file bytes,
  not the parsed/re-serialized object. Keep it outside the snapshot to avoid a
  circular self-digest. The client adds optional CatalogQueryMetadata.artifact with
  schemaVersion/version/sha256 only after validation; API need not emit it.
- Manifest and snapshot schema/version must agree. An unsupported schema, invalid
  shape, duplicate identity, inconsistent reference/raw fields or digest mismatch
  rejects the candidate. No fallback to empty directory on corrupt/missing data.
  Static types do not establish runtime trust; unknown fields also need policy.
- Publication limits are defined in [catalog operations](catalog-operations.md#offline-json-publication).
  The current resource counts are acceptance evidence. A valid publication
  contains at least one resource, each with at least one ordinary definition.

CatalogJsonError.code defines load-failed (network, other unsuccessful status
or login HTML), permission-denied (401/403), file-not-found (404), invalid-snapshot
(format, reference, digest, version or limits), unsupported-schema and not-found
(resource or detail query). JSON errors reject promises. Cancellation uses
AbortError and stale requests cannot publish state. HTTP retains CatalogApiError
with original status/body.
not-imported is the existing API's migrated/unimported database state; it is not a
JSON read-failure fallback. A valid zero-result query is ready with empty items.

A session pins one fully validated snapshot. Search/filter/detail reuse it without
new downloads. Explicit refresh rereads manifest, loads/verifies a candidate and
atomically replaces only in-memory state on success; failure keeps the last valid
snapshot with an observable error. Concurrent loads, cancel/retry and stale results
must not mix versions. Initially no persistent/offline cache is required.

Offline publication order: validate -> upload immutable snapshot -> confirm readable
-> switch current.json last. Rollback switches to a previously verified schema 3 version. No
SharePoint multi-file transaction is assumed. Digest checks integrity, not publisher
trust or authorization. Upload/permission/runtime testing still needs separate user
authorization and an actual designated test environment.

## Module and build decisions

catalog-core compiles one source twice: ESM under dist/esm and CommonJS under
dist/cjs with a generated package marker. Conditional exports select import/require
and corresponding declarations. main/module/types also support the current SPFx
node-resolution tooling. There is no handwritten second query implementation.
Node API remains CommonJS; contracts remain type-only imports; no sync require(ESM)
feature or top-level await assumption is needed. Browser core is compiled with
ES2020/DOM and types: [] so Node ambient types are unavailable. Other hosts retain
their existing TS configurations. No global toolchain override or dependency upgrade.
Root npm ci still installs the entire workspace, including backend/tooling packages.

Checks recurse through shared source ASTs and runtime manifests, rejecting
unapproved packages, Node builtins, host/identity imports and relative escapes.
Both compiled core exports must be runtime-dependency-free. React remains a UI peer
provided by each host. Existing SPFx package and React manifest checks still apply.
[Microsoft compatibility reference](https://learn.microsoft.com/en-us/sharepoint/dev/spfx/compatibility)
was rechecked: retain SPFx 1.24.1, React 18.3.1 and pinned Node 22.16.0/TS 5.8.3.
This stage does not add a JSON Web Part or claim a second package already exists.

## Stage 1 baseline and verification — 2026-11-17

Fetched live #11/#12, related #2/#6 and PR #10 metadata. git fetch origin confirmed
HEAD = origin/main = c6310f38e138138901966a219b94b2f3948f2f1f, the #10 merge.
Only one worktree existed. The pre-existing implementation-plan research/planning
appendices were retained, then codex/spfx-json-1-query-core was created from main.
No source/database/service changes existed at start. Current AGENTS.md reflects #11
without overwriting V1 history. Main model cannot be independently verified/switched
through current tools; no global settings changed. A bounded Sol/medium test author
and read-only reviewer was explicitly launched; main owns integration/manifests/Git.

Verification results and publication identifiers will be appended below after checks.

### Stage 1 results

Node 22.16.0 / npm 10.9.2, macOS arm64; commands run at repository root:

| Command/check                                                              | Verified result                                                                                                                                                                                                |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm ci                                                                     | Passed initially and after local workspace lock update; final 1,425 packages. No registry version changes.                                                                                                     |
| npm run verify:data                                                        | Passed pinned source SHA256; Application 788, Delegated 876, disabled 4, excluded RSC 60.                                                                                                                      |
| npm run typecheck                                                          | Passed all packages and fixtures; new snapshot/legacy-client fixture also passed `npx tsc -p tsconfig.tests.json`.                                                                                             |
| npm test                                                                   | 26 passed, 0 failed. Existing real-source HTTP oracle, transaction/CLI tests plus 12 explicit ESM/CJS synthetic query tests.                                                                                   |
| npm run build                                                              | Passed shared/API/Vite and existing SPFx production lint/build/package. Existing host IDs/properties and build configurations unchanged.                                                                       |
| npm run check:react                                                        | Passed React 18.3.1/manifest and recursive shared dependency checks; both core outputs have no runtime imports.                                                                                                |
| Boundary negative probes                                                   | Four nested temporary probes rejected Node builtin, Nest import, relative escape and dynamic nonliteral import; probes removed and clean check passed.                                                         |
| node docs/verification/spfx-json-1/runtime-check.mjs                       | Passed isolated file SQLite migration/import/reuse plus new real CommonJS API process. All four routes, original source shape, counts/GUID/consent/400/404/CORS/OPTIONS verified. Process/database cleaned up. |
| CATALOG_TEST_API_PORT=3216 CATALOG_TEST_WEB_PORT=5316 npm run test:browser | 26/26 Chromium passed (29.8s), including real browser core ESM and neutral generation-time metadata. Existing services and local database were not used or stopped.                                            |
| Chinese comment / diff checks                                              | 8 changed source modules, 78/78 named declarations have Chinese TSDoc/JSDoc plus headers. Manual purpose/rules/data-flow/domain-term accuracy review and git diff --check passed.                              |

[Sanitized command logs, runtime helper and package hash](verification/spfx-json-1/).
[Actionable human-review checklist](verification/spfx-json-1-human-review.md).
The core test author also performed a bounded read-only final review of contracts,
core/provider and UI compatibility; no concrete remaining issue found. Main agent
reviewed integration, lock changes, source comments and retained artifact hygiene.
The only post-build source edit was clarification of Chinese type comments; no
runtime/type behavior changed, so unrelated checks were not repeated.

Initial added browser test collection failed because import.meta.url interacted with
Playwright's CommonJS transformation; fixed the test-only path derivation. Chromium
then could not initialize under macOS sandbox MachPort restrictions; an approved
full rerun passed. See execution-limitations.txt. Upstream install deprecations,
Vite chunk-size warning and Heft zero Web Part Jest suites persist. Browser baseline
versions beyond installed Chromium, other OS/platforms and hosted CI are unverified.
SPFx packaging is successful, but actual SharePoint runtime remains unverified.

This stage deliberately delivers one existing API SPFx package, not a second/JSON
package; those #11 deliverables belong to #14. JSON validators/export/loader/refresh,
file permissions/HTML/digest failure handling and publication/rollback are contracts
only here and require implementation in #13. No tenant access, uploads, permissions,
app registrations, deployment, merge, issue closure or next-stage work performed.

### Stage 1 publication and stop

Implementation/evidence commit:
[ac70855](https://github.com/VigilanteWang/graphpermlist/commit/ac70855115ed9dc53668e4e265bffaf6bd0d78c2).
[PR #16](https://github.com/VigilanteWang/graphpermlist/pull/16) targets main from
codex/spfx-json-1-query-core and is Ready for review. Published the actionable
[#12 human-review checklist](https://github.com/VigilanteWang/graphpermlist/issues/12#issuecomment-6951418159),
including prerequisites, exact commands/actions, expected counts/behavior, isolated
data handling, pending runtime scope and pass/change-needed/blocked reporting.
The same checklist is retained locally above. Pre-existing research/planning notes
in the V1 plan were preserved in the implementation commit.

This publication follow-up changes documentation only. Relative links, retained
path/privacy scan and full commit-range whitespace checks pass; no runtime rerun
is warranted. The implementation, required local verification and #12 handoff are
complete. #11 remains an ongoing increment and actual SharePoint is still pending.
User review and merge are next; after that, verify updated main and start #13 in a
new chat. No automatic merge, closure, tenant upload/deployment or #13 work. Stop here.

### #12 follow-up: shared UI organization — 2026-11-17

User-requested maintenance of the current shared UI on the existing #12 branch;
this is not the start of #13. Split rendering, request orchestration and sizeable
style sets by responsibility. The public package entry remains ExplorerShell and
ExplorerShellProps; host callers, manifests, dependencies and contracts are unchanged.

- `packages/ui/src/explorer/`: shell with shared state/focus, Home, controlled
  toolbar and useExplorerCatalog. Resource/family requests remain in the shell's
  lifecycle even when Home unmounts. Category navigation and search keep existing
  criteria and separate ordinary/search expansion state.
- `packages/ui/src/permissions/`: grid, drawer, their styles, a genuinely shared
  DefinitionLabel and usePermissionDetails. Small private detail/clipboard helpers
  stay in the drawer file. The original stable query key, cancellation, Retry and
  stale-response isolation are retained.
- `src/components/RequestError.tsx` and `src/hooks/useCatalogRequest.ts` hold the
  two cross-feature building blocks. HTTP transport remains outside UI behind
  CatalogClient; no redundant service/store/Context layer was introduced.
- [Local UI rules](../common/ui/AGENTS.md) record the durable convention and
  official React sources; [UI development](ui-development.md#source-organization)
  provides the source map. Feature folders, colocated styles and no arbitrary line
  threshold are project decisions, not an official React folder-template mandate.

Verification with Node 22.16.0 / npm 10.9.2, from repository root:

| Command/check                                                              | Result                                                                                                                                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| npm run verify:data                                                        | Passed unchanged source digest and 788/876/60 collections.                                                                                                                                 |
| npm run typecheck                                                          | Passed all shared packages, hosts, API and type fixtures.                                                                                                                                  |
| npm test                                                                   | 26 passed, 0 failed; real-source HTTP/SQLite/CLI and core tests unchanged.                                                                                                                 |
| npm run build                                                              | Passed shared/API/Vite and existing API SPFx production build/package.                                                                                                                     |
| npm run check:react                                                        | Passed React 18.3.1 and recursive shared dependency/host boundaries.                                                                                                                       |
| CATALOG_TEST_API_PORT=3226 CATALOG_TEST_WEB_PORT=5326 npm run test:browser | 26/26 Chromium passed, 0 failed (30.0s), after the sandbox launch retry.                                                                                                                   |
| Source review                                                              | 16 Chinese file headers; 32/32 named function/interface/type/style declarations have Chinese TSDoc. Manually checked purpose, key rules, Graph terms and English product/official wording. |
| Extraction comparison                                                      | Temporary AST comparison confirmed original style property values and normalized JSX English text multiset unchanged. Diff whitespace check passed.                                        |

The existing dependency installation was reused because dependencies/lockfile did
not change. An ephemeral pinned Prettier 3.6.2 invocation formatted only UI source;
no formatter dependency or repository-wide configuration was added. Its first
attempt could not write the sandboxed default npm cache; a temporary cache worked.
The first Chromium run was blocked before page execution by macOS sandbox MachPort
permissions; the same full suite was rerun with permission to start Chromium.
Build retains the existing Vite chunk-size warning and no SPFx Web Part Jest suites.
Tests use their own API/Vite ports and migrated/imported in-memory SQLite, leaving
the reviewer's database and services alone. No standalone migration/import or API
provider changes required a separate persistent-database run for this UI refactor.

Manual review for this follow-up: read the local rules and source map, then use the
existing [#12 checklist](verification/spfx-json-1-human-review.md). Review Home ->
Graph -> category -> details, shared criteria on return, temporary search expansion,
keyboard/Close focus, Clipboard failure, Retry, narrow containers, sidebar scrolling
and reduced motion; expect prior behavior with the new file boundaries. Record
pass/change-needed/blocked and sanitized reproduction details. The original stage
issue checklist remains linked above; this user-requested follow-up is recorded
locally and does not publish another stage-completion announcement.

Actual SharePoint runtime remains unverified. No new SPFx/JSON product, tenant
access, upload, deployment, merge, issue closure or next-stage work occurred.
Changes are left in the current working tree for review; no commit/push was requested.
The effective main model cannot be independently switched/verified with current
tools; global settings were not changed. This small, cohesive refactor was handled
directly to avoid parallel edits and redundant coordination.

### #12 follow-up: component-local folders and Fluent UI — 2026-11-18

The user requested a deeper shared-UI refactor and an audit of native presentation
and interaction elements. This continues the local maintenance above on the current
stage branch; no #13 functionality, host identity or transport behavior was added.

#### Final organization and behavior

Each substantial component now has its own directory with an entry/style pair and
internal `components/` and/or `hooks/` as needed. There are no empty placeholder
folders or per-directory barrel files. The package still exposes only ExplorerShell
and ExplorerShellProps; existing web/SPFx callers and manifests are unchanged.

- `src/explorer/ExplorerShell/`: 123-line composition entry; ResourceNavigation,
  CatalogContent, CategoryCards and FamilyPermissions render focused UI sections.
  useExplorerController coordinates navigation/shared conditions/focus;
  useExplorerCatalog orchestrates requests; useFamilyBrowse preserves ordinary vs
  search expansion; useExplorerLayout observes actual container width. These Hooks
  are called by the shell, so child unmounts do not destroy their state.
- `src/explorer/HomePage/`: composition entry plus statistics, resource actions,
  glossary and source details. The shared toolbar is under explorer/components.
- `src/permissions/DetailsPanel/`: drawer composition, DefinitionDetails/CopyValue
  children, usePermissionDetails/useCopyValue Hooks. `PermissionGrid/` contains its
  field renderer and styles. Shared DefinitionLabel lives in permissions/components.
- `src/components/MetadataTable.tsx`: shared readonly field/value presentation,
  alongside RequestError. The generic request Hook stays in src/hooks.

The [local rules](../common/ui/AGENTS.md) and
[source map](ui-development.md#source-organization) reflect this final structure,
including the user's component-local folder preference and lifecycle ownership.

#### Fluent UI audit and sources

The Microsoft code-reference skill was applied. The requested
[Nav Storybook](https://storybooks.fluentui.dev/react/?path=/docs/components-nav--docs)
is a client-rendered page with no readable static content in the web tool, so the
[official Nav guidance](https://fluent2.microsoft.design/components/web/react/core/nav/usage),
[official Nav contract source](https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-nav/library/src/components/Nav/Nav.types.ts)
and installed `@fluentui/react-components` 9.75.2 / `@fluentui/react-nav` 9.4.10 types
and implementation were checked. Microsoft Learn search primarily returned other
Fluent product families, so those APIs were not applied to React v9. The Nav usage
page labels the component Preview; this change uses the already pinned package
rather than upgrading dependencies or making a production-runtime claim.

| Previous presentation                          | Current component and preserved behavior                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Native nav with manually styled action buttons | Controlled Fluent Nav/NavItem, selectedValue, native disabled items and aria-current; same Home/Graph navigation, keyboard activation and Coming soon items.                   |
| Home and detail dl/dt/dd                       | Shared Fluent Table/TableBody/TableRow/TableHeaderCell/TableCell and Text; accessible rowheader + scope=row, all field names/official values and Clipboard controls preserved. |
| Native source details/summary                  | Fluent Accordion with default collapsed state, keyboard activation and aria-expanded.                                                                                          |
| Bare p/span/strong/h1 presentation             | Fluent Body1/Text/heading presets with supported semantic as values; focusable catalog heading uses ref-capable Text as h1.                                                    |
| Statistics div and definition section surfaces | Fluent Card, with existing layout and unique definition region labels.                                                                                                         |
| Native layout wrappers and Select options      | Retained main landmark, Grid/scroll/spacing divs and Select's required option children; these provide semantics/layout rather than competing styled controls.                  |

All TSX components were inspected. No native nav/dl/dt/dd/details/summary/p/span/
strong/heading/section presentation remains. Existing Fluent Button/Field/Input/
Select/Checkbox/DataGrid/Drawer/Badge/Spinner/MessageBar controls continue to use
Fluent UI. There is no Fluent definition-list export in the installed suite;
Text's supported as union excludes dt/dd, so no unsupported type assertion was used.

Additional official references: [Text](https://fluent2.microsoft.design/components/web/react/core/text/usage),
[Accordion](https://fluent2.microsoft.design/components/web/react/core/accordion/usage),
[Card](https://fluent2.microsoft.design/components/web/react/core/card/usage),
and [Table example](https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-table/stories/src/Table/Default.stories.tsx).
Directory decisions and the shared metadata table are project choices based on
these component contracts, not prescribed universal Fluent/React folder templates.

#### Verification and handoff

Node 22.16.0 / npm 10.9.2; all commands run from root. Dependencies and lockfile did
not change, so the existing installation was reused; no registry upgrades or new
runtime packages. No persistent local database was migrated/imported for this UI
change; real-source Node/browser integration tests create their own isolated data.

| Command/check                                                              | Result                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run verify:data                                                        | Passed unchanged source digest and 788/876/60 collections.                                                                                                                                                                                     |
| npm run typecheck                                                          | Passed all packages/hosts/type fixtures after final integration.                                                                                                                                                                               |
| npm test                                                                   | 26 passed, 0 failed.                                                                                                                                                                                                                           |
| npm run build                                                              | Passed shared/API/Vite plus existing API SPFx production lint/build/package.                                                                                                                                                                   |
| npm run check:react                                                        | Passed React 18.3.1, SPFx externals and recursive dependency boundaries.                                                                                                                                                                       |
| CATALOG_TEST_API_PORT=3227 CATALOG_TEST_WEB_PORT=5327 npm run test:browser | 28 passed, 0 failed (30.0s). Known MachPort sandbox restriction was handled by using the permitted Chromium execution environment directly.                                                                                                    |
| Comment and source audit                                                   | 38 source headers and 66/66 named declarations/style Hooks have Chinese TSDoc; purpose/rules/Graph terms checked manually. All native JSX elements reviewed by actual role.                                                                    |
| Visual review                                                              | Inspected browser-produced Home and 320px detail PNGs; Nav selection/Card surfaces/field table render correctly and the long real permission detail remains within the viewport. Browser checks also cover 320/360px and embedded-host widths. |
| Review and hygiene                                                         | Bounded independent read-only review found no concrete controller/expansion/lifecycle/focus/metadata-HTML regression. git diff --check and local doc links pass.                                                                               |

Two bounded subagents used explicit GPT-6.1 Sol/medium settings for disjoint Home
and permission files; main owned shell, shared MetadataTable, imports, tests, docs
and integration. The permission agent also reviewed the shell read-only. No shared
file writes, branch switching or global settings changes. Main effective model
cannot be independently switched/verified through current tools. Early package-only
typechecks during moves exposed temporary unresolved imports; final integrated
checks passed. A heading preset lacked a forwarded ref in installed types, so the
focusable h1 uses the supported Text component instead. No unsafe type cast was added.

The existing Vite chunk-size warning and absence of SPFx-specific Jest suites
remain. Actual SharePoint, screen-reader testing, other browser engines and hosted
CI are unverified. Production packaging does not establish SharePoint acceptance.

[Follow-up human-review steps](verification/spfx-json-1-human-review.md#ui-maintenance-follow-up--2026-11-18)
include the new structure, Nav selection/disabled states, source Accordion and
metadata row headers. The original stage issue checklist remains linked above;
this local maintenance does not publish another stage-completion announcement.
Changes remain in the working tree for user review. No commit/push, merge, issue
closure, tenant access/upload/deployment or next-stage work was performed.

### UI instruction cleanup — 2026-11-18

At the user's request, shortened packages/ui/AGENTS.md to durable UI-specific rules,
following OpenAI's [Codex best practices](https://learn.chatgpt.com/guides/best-practices).
Removed repeated root policy and moved official references/implementation examples
to [UI development](ui-development.md#design-references). Component folders, shared
state lifetime, neutral client, Fluent preference, style boundaries and verification
remain covered. Documentation only: local link checks and git diff --check passed;
no runtime tests were rerun. Earlier UI implementation/test results remain unchanged.

The user subsequently requested English for packages/ui/AGENTS.md. Translated the
same eight rules without changing their scope; link and whitespace checks passed.

### Shared UI follow-up publication — 2026-11-18

The user authorized committing/pushing this conversation's changes and updating the
existing [PR #16](https://github.com/VigilanteWang/graphpermlist/pull/16) and related
handoff documents. This publication supersedes the earlier working-tree-only stop
notes. It includes component-local source organization, controlled Fluent Nav,
shared field Tables, source Accordion, Card/typography, two additional browser
cases and the concise English UI AGENTS.md. Existing document and PR languages
are preserved; program comments remain Chinese under the repository rules.

Remote PR metadata and git fetch confirmed the same open, non-draft stage PR and
unchanged main/predecessor; the local stage branch matched its remote before
submission. Final Node/browser/build logs were checked against source/test file
modification times: no subsequent source/test edits. The only edits after the
full typecheck were unused style imports, already covered by the later complete
build. No unnecessary runtime rerun was added for subsequent documentation edits.
Pre-submit whitespace, source-comment, native-element and local-link checks pass.
The complete verification table and remaining SharePoint/runtime limits above
continue to apply. Publication identifiers and the issue review link follow below.

Implementation and UI/documentation submission:
[908c31a](https://github.com/VigilanteWang/graphpermlist/commit/908c31a6246e8628cbd0b0e1bf7f012ffad762f5)
was pushed to codex/spfx-json-1-query-core. PR #16 remains open and Ready for review;
its Chinese title/body now describe the neutral core plus final component/Fluent UI
scope and 26 Node / 28 Chromium verification. Published and read back the
[#12 follow-up review checklist](https://github.com/VigilanteWang/graphpermlist/issues/12#issuecomment-6954582535),
with prerequisites, exact commands, expected interaction/metadata behavior,
isolated-data handling and unverified scope. The local checklist links the same
review thread. This final record is documentation only; link/whitespace checks pass.
No merge, issue closure, tenant upload/deployment or #13 work was performed.

### #12 follow-up: contract modules and names

`packages/contracts/src/index.ts` re-exports the three contract modules using
`export type`. UI and catalog-core use query models such as `PermissionQueryOptions`,
`MergedPermissionRow`, and `PermissionDetailResult`. The HTTP client decodes
`CatalogApi…Response` and exposes `CatalogClient` to hosts. The API and the JSON
schema use their respective source types, `CatalogImportSource` and
`CatalogJsonSnapshotSource`. The shared source fields refer to the original input
file. The JSON artifact digest refers to the generated snapshot.
[TypeScript module reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html#type-only-imports-and-exports).

The existing `@graph/contracts` entry remains the import path for consumers.
Repository callers and fixtures use the new names. The HTTP payload and schema 1
file shapes are compatible with the prior definitions. The contract split adds
no runtime dependency.

Verification on Node 22.16.0 and npm 10.9.2:

- `npm run verify:data`, `npm run typecheck`, `npm test` (26 passed),
  `npm run build` (including API SPFx packaging), and `npm run check:react` passed.
- `node docs/verification/spfx-json-1/runtime-check.mjs` verified migration/import
  reuse and the four HTTP routes with isolated SQLite. The response source still
  contains `importedAt` and its original field set.
- `CATALOG_TEST_API_PORT=3216 CATALOG_TEST_WEB_PORT=5316 npm run test:browser`
  passed all 28 Chromium cases outside the macOS sandbox after a Mach port
  restriction blocked browser startup inside the sandbox.
- Compile-time comparison confirmed shape compatibility for the neutral client,
  query results, sources, HTTP error body and schema 1 types. All four emitted
  contracts modules contain only an empty export. Chinese TSDoc covers all 44
  contract declarations and method signatures. `git diff --check` passed.

For review, compare the `source` fields in the HTTP and JSON contracts and run
the isolated HTTP check above. Confirm that the API emits the import timestamp
and the JSON source type declares the generation timestamp. Actual SharePoint
runtime acceptance remains pending. The refactor is in the existing #12 working tree.

## Stage 2 delivery and verification

The following #13 record preserves its original paths and handoff. The current
host and stage decisions are listed above.

[#13](https://github.com/VigilanteWang/graphpermlist/issues/13) started on 2026-11-20
from refreshed `origin/main` at `82aeaaebe9558d93f33b14c6e4f3c7c8c83cb56f`,
the verified merge of [PR #16](https://github.com/VigilanteWang/graphpermlist/pull/16).
Its final head `9811c91` is an ancestor of that commit and has the same tree.
The only local worktree was clean. Stage 1 local evidence is linked below its
handoff. GitHub returned no hosted PR workflow runs for the final #16 head.

### Implementation

- [Pure catalog model](https://github.com/VigilanteWang/graphpermlist/blob/c5e4132bf00fd6f9b09bc67d77704af6afb8d8f5/packages/catalog-core/src/model.ts) is called by both
  the [SQLite importer](https://github.com/VigilanteWang/graphpermlist/blob/c5e4132bf00fd6f9b09bc67d77704af6afb8d8f5/apps/api/src/catalog/catalog-import.service.ts) and
  [offline CLI](https://github.com/VigilanteWang/graphpermlist/blob/c5e4132bf00fd6f9b09bc67d77704af6afb8d8f5/scripts/catalog-json.mjs). The inputs to the SQLite classification
  hash retain their previous byte order so unchanged active imports can be reused.
  Both stores preserve official fields, identity and navigation assignments.
- [Shared validator](https://github.com/VigilanteWang/graphpermlist/blob/c5e4132bf00fd6f9b09bc67d77704af6afb8d8f5/packages/catalog-core/src/json-validation.ts) rejects
  unknown fields, unsafe filenames, invalid sizes and references, conflicting
  identities/raw fields, unsupported schema, corrupt bytes and version mismatches.
  Limits and operation steps are documented in [offline publication](catalog-operations.md#offline-json-publication).
  The accepted document has at most seven object/array levels, counting
  the snapshot root and the deepest appRole member array.
- [JSON client](https://github.com/VigilanteWang/graphpermlist/blob/c5e4132bf00fd6f9b09bc67d77704af6afb8d8f5/packages/catalog-core/src/json-client.ts) exposes a
  `CatalogClient`, `state`, `load()` and `refresh()`. Concurrent initial callers
  share a download. During refresh, queries use the most recent verified snapshot
  already in memory. A failed refresh rejects and preserves it. Canceling one
  waiter releases that waiter. Canceling the last waiter abandons the flight and
  aborts the underlying download. A later call can retry immediately. Only the
  current flight can publish a replacement.
- Query, model, validation and client compile to ESM/CommonJS. The browser client
  reaches only the query and validation runtime entries. The existing web and API
  SPFx hosts still inject the HTTP client.

### Commands and results

Node 22.16.0 and npm 10.9.2 on macOS arm64, from the repository root.

| Command or check                                                                                                                                                      | Verified result                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci --cache /private/tmp/graphpermlist-stage13-npm-cache --no-audit --no-fund`                                                                                    | Installed 1,425 locked packages. Existing upstream deprecation notices remain.                                                                                                                                                                                                                                         |
| `npm run verify:data`                                                                                                                                                 | Pinned input digest and counts pass. Source bytes and package lock are unchanged.                                                                                                                                                                                                                                      |
| `npm run export:json -- --output ./release/stage-13-catalog --generated-at 2026-11-20T00:00:00.000Z` and `npm run verify:json -- --output ./release/stage-13-catalog` | Produced and verified the local pair. Snapshot is 1,844,873 bytes, version `c487c38d18601335d3bfecef2ba89d99201361c68e80b905429827288463247b`, artifact SHA-256 `c36f834e8c98d9cd14eda29878c2ab9f646fa161284dc7a99ae569c37294d409`. Source SHA-256 `d566bed3c4d7a4cf09ec54d35c25aee7b232df5b46c765af7a377dd9fe0b96a0`. |
| `npm run typecheck` and strict standalone TypeScript check of `tests/browser/json-client.spec.ts`                                                                     | Passed. The JSON client declarations also resolve under TypeScript Bundler and legacy Node resolution.                                                                                                                                                                                                                 |
| `npm test`                                                                                                                                                            | 89 pass, 0 fail. Real-source SQLite and HTTP parity across all four routes, independent filter/count/identity expectations, immutable publication, digest and strict schema rejection, session refresh/rollback/retry/cancellation and stale responses.                                                                |
| `npm run build` and `npm run check:react`                                                                                                                             | Passed API, Vite, existing API SPFx production build and package, React 18.3.1 and emitted dependency checks. Package `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg` is 124,464 bytes. Existing Vite size warning and Heft zero Web Part Jest suites remain.                                         |
| `node docs/verification/spfx-json-1/runtime-check.mjs`                                                                                                                | Standalone CommonJS API with isolated file SQLite. Migration and first import pass, repeat import reuses the version. All four routes, CORS, errors and counts pass. The verification process and temporary database were cleaned up.                                                                                  |
| `CATALOG_TEST_API_PORT=3217 CATALOG_TEST_WEB_PORT=5317 npm run test:browser`                                                                                          | Chromium 29/29 passed. One new test streams real generated bytes into the compiled ESM JSON client using a local test route, checks browser SHA-256, queries the result and observes exactly two file requests. The other cases exercise existing website/UI behavior.                                                 |
| Chinese source comments                                                                                                                                               | AST check passed 11 headers and 84 named declarations. Manual review covered purpose-first wording, key rules, data flow and English domain terms. Configuration, tests and generated files are outside the comment scope.                                                                                             |

Standalone browser test type check used
`./node_modules/.bin/tsc --noEmit --module NodeNext --moduleResolution NodeNext --target ES2022 --strict --skipLibCheck tests/browser/json-client.spec.ts`.

The actual input accounts for 788 Application and 876 Delegated definitions.
Four are disabled, leaving 1,660 visible by default. All 60 RSC entries are excluded.
These totals are acceptance data for the pinned source. CLI outputs and test
results are local and gitignored. The bounded test authors verified client behavior
and real HTTP parity independently. The selected subagent model and effort were
GPT-6.2 Sol / medium. This session did not expose a main model override.

### Stage 2 human review

- [ ] Check out this stage PR. Use Node 22.16.0 and npm 10.9.2. Run `npm ci`,
      `npm run verify:data`, `npm run typecheck`, `npm test`, `npm run build` and
      `npm run check:react`. Expect 89 Node passes, a website build and the existing
      API SPFx package with its original identity.
- [ ] Generate twice in two fresh directories using the same timestamp in the
      command table. Verify each directory and compare both `current.json` files and
      the two referenced snapshots byte for byte. Expect the recorded size and
      digest, 1,664 ordinary definitions, 4 disabled and 60 RSC excluded. In one
      scratch copy append a newline to the snapshot. Expect `verify:json` to exit 1
      for the digest mismatch. Re-export into that copy with the original timestamp.
      Expect exit 1 and an unchanged `current.json` and versioned file.
- [ ] Run `node --test tests/json-client.test.mjs tests/json-parity.test.mjs` after
      the build. Expect isolated API/JSON parity, `Mail.Read` with both types and full
      detail, `User.Read` with Delegated only, same-type GUID retention and an empty
      result when conditions match different definitions. Check valid empty data,
      denied/missing/invalid files, cancellation while another waiter remains, retry,
      and explicit refresh/rollback with the previous version still readable on failure.
- [ ] With Playwright Chromium installed, reserve 3217/5317 and run the browser
      command above. Expect all 29 cases to pass. When reviewing the file loader
      interface, check that authentication and URL/redirect policy can remain in the
      host and that refreshing can reread the current manifest.
- [ ] Record `pass`, `change-needed` or `blocked` against each step. For anything
      other than a pass, include the step, expected/observed result and sanitized
      evidence. Mark actual SharePoint file permissions, expiry/redirect behavior,
      publication, rollback, performance and page lifecycle as pending in this stage.

### Stage 2 scope and handoff

Implementation [`403fa66`](https://github.com/VigilanteWang/graphpermlist/commit/403fa662858628b6befd1effa039627de4c10d02)
was pushed in [PR #17](https://github.com/VigilanteWang/graphpermlist/pull/17) with
base `main`, head `codex/spfx-json-2-publication-client` and refs #11/#13. The
[#13 human-review comment](https://github.com/VigilanteWang/graphpermlist/issues/13#issuecomment-7015149708)
was posted and read back. Verification covers the implementation commit. This
publication record is documentation only. Check the live PR for review status.

The second independent JSON SPFx solution, its `.sppkg`, site loader and three-entry
integration belong to [#14](https://github.com/VigilanteWang/graphpermlist/issues/14).
Actual SharePoint transport, tenant upload, runtime and dual-package acceptance are
pending. Hosted CI, other browsers and deployment platforms were outside local
verification. Stage 2 stops at user review and merge of its own PR. Launch #14 in
a separate chat after verifying that merge on main.

## Stage 3 delivery and verification — #18

Started from verified remote/local `main` at `c5e4132`, the merge of
[PR #17](https://github.com/VigilanteWang/graphpermlist/pull/17) for #13.
Node 22.16.0 and npm 10.9.2 on macOS arm64. The ordered commits are:

1. `cf73b95` moved workspace packages into `common/` and `catalog/`, separated
   contracts, preserved the root query entry and HTTP factory alias, split CLI
   and publication, and aligned the current #11 host scope. A clean `npm ci`
   installed 1,429 packages. Data, typecheck, full build, React/artifact
   dependency checks, 90 Node tests and 29 Chromium tests passed.
2. `146713c` injected `CatalogReader` and isolated the TypeORM reader. A test
   switches the active version during a real SQLite read and verifies version
   pinning and plain entity mapping. API build, 91 Node tests, standalone
   migration/import/reimport/HTTP smoke, and 29 Chromium tests passed.
3. `740ddb0` extends import, publication and shared UI.
   Source App IDs, optional classification and input digests come from the same
   manifest for verification, SQLite and offline publication.

For the first two commits, fixed-time Graph manifest and snapshot bytes matched
#13. The snapshot is 1,844,873 bytes with SHA-256
`c36f834e8c98d9cd14eda29878c2ab9f646fa161284dc7a99ae569c37294d409`.
Real isolated SQLite HTTP covered resource list, categories, permissions and
details. Results compared equal against `main` after checking and normalizing
the actual import timestamp. Tests covered unimported/404, invalid 400, enabled
filters and an unchanged active version ID on repeat import.

### Dependency graph

```mermaid
flowchart LR
    Hosts["Website and API SPFx"] --> UI["common/ui"]
    Hosts --> HTTP["catalog/api-client"]
    UI --> Contracts["common/contracts"]
    HTTP --> Contracts
    HTTP --> Service["Nest CatalogService"]
    Service --> Reader["CatalogReader"]
    Reader --> Adapter["TypeOrmCatalogReader"]
    Adapter --> SQLite
    Service --> Query["catalog/query"]
    JSONClient["catalog/json-client"] --> Query
    JSONClient --> Validation["catalog/json-format"]
    Query --> Contracts
    Validation --> Contracts
    Import["apps/api/src/catalog/load"] --> SQLite
    Import --> Source["catalog/etl/src/extract (Node)"]
    Import --> Transform["catalog/etl/src/transform"]
    Publication["catalog/etl/src/export (Node)"] --> Source
    Publication --> Transform
    Publication --> Validation
    Transform --> Contracts
```

### Results

| Command or check                                                                                                                       | Result                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify:data`                                                                                                                  | Three reviewed SHA-256 values matched. Power BI and SharePoint retained the public resource fields and official definitions. Their local exports were preserved; earlier Git history contains the pre-sanitization files.                     |
| Isolated `npm run db:migrate` and `npm run import:data` twice                                                                          | Original and additive migrations applied. First import stored 1,917 ordinary definitions. Repeat kept each resource's version ID. An existing Graph snapshot also retains its ID across the migration.                                        |
| `npm run export:json` and `npm run verify:json` with fixed `--generated-at 2026-11-20T00:00:00.000Z` on export                         | Schema 2 reproduced across directories. Artifact is 2,091,756 bytes, SHA-256 `f03b0daffb23e8dccaf55c2fc6158fafb2905c0961d3cdde8af325efa9cf2f47`. Explicit `PERMISSIONS_SOURCE` reproduced schema 1 bytes.                                     |
| `npm test`                                                                                                                             | 94 passed. Real HTTP and JSON parity with independent raw field, GUID, consent, disabled, and counts checks. Covered invalid App ID/digest, database failure during a batch, duplicate identifiers, invalid schema 2, switching and rollback. |
| `npm run typecheck`, standalone strict TypeScript check for the two browser verification files, `npm run build`, `npm run check:react` | Passed. Actual ESM and CommonJS execution exercised the public entries. The existing API SPFx output and React 18.3.1 checks passed.                                                                                                          |
| `CATALOG_TEST_API_PORT=3229 CATALOG_TEST_WEB_PORT=5329 npm run test:browser`                                                           | 33 passed in Chromium. The synthetic-only case was run separately with its verification manifest. Chromium needed execution outside the macOS sandbox due to its Mach port registration.                                                      |
| `CATALOG_TEST_RESOURCE_CONFIG` test manifest and `npm run test:browser -- tests/browser/multi-resource.spec.ts`                        | 4 passed. A temporary data file and its manifest entry made a fourth resource available. Covered direct family browse, source/counts, cross-resource filters and isolated expansion, detail and focus state.                                  |
| Chinese source comments and diff checks                                                                                                | Reviewed 37 changed handwritten module headers and 191 named declarations for purpose-first descriptions, placement, and scope. Checked key rules, flow, and English domain terms. `git diff --check` passed.                                 |

[Manual review checklist](verification/spfx-json-3-human-review.md) records commands,
expected observations and scratch-data setup. The shipped hosts continue using
HTTP. #14 owns host selection and SharePoint transport. Actual SharePoint
runtime and tenant publication/rollback acceptance remain for #15.

### Handoff

[PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19) targets `main`
from `codex/spfx-json-3-multi-resource` and is open for review. The
[#18 issue checklist](https://github.com/VigilanteWang/graphpermlist/issues/18#issuecomment-7210533618)
was published and verified on the issue. The main conversation did not expose
a model override. Bounded data review used GPT-6.2 Sol / low and shared UI work
used GPT-6.2 Sol / high. Stage #14 starts after separate authorization and
verification of the #18 merge.

## Stage 3 review follow-up — #18

The existing [PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19)
includes the ETL and JSON format moves shown above. The two existing internal
workspace packages retain their Node entry points. The root npm CLI names and
arguments, `@graph/catalog-json/validation`, shared contracts and app entry points
stay compatible. The transform receives validated input and performs pure
modeling. SQLite load owns the TypeORM write and transaction, and JSON export
owns offline serialization, validation and publication.

Node 22.16.0 and npm 10.9.2, run from the repository root:

| Command or check                                                             | Result                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`, `npm ls --workspaces --depth=0`                                    | Installed 1,429 packages. The lock changed only workspace locations; source, transform and format resolved to the new directories.                                                                                                                                |
| `npm run verify:data`, `npm run sanitize:data`                               | All three pinned digests matched. A temporary sanitized Graph copy passed explicit-source verification; repeat sanitization rejected the existing destination.                                                                                                    |
| `npm run typecheck`, `npm test`                                              | Passed. All 94 Node tests passed, including real HTTP/JSON parity, failed SQLite batch rollback and CLI verification plus client rollback between two schema 2 snapshots.                                                                                         |
| `npm run db:migrate`, `npm run import:data` twice                            | Used scratch SQLite. Imported 1,917 definitions and reused all three version IDs on repeat.                                                                                                                                                                       |
| `npm run export:json`, `npm run verify:json`                                 | Both schemas matched the fixed-time SHA-256 baselines above.                                                                                                                                                                                                      |
| `npm run build`, `npm run check:react`                                       | Passed Vite and SPFx production builds, React 18.3.1 and shared dependency checks. Direct Node import/require of transform and JSON validation worked.                                                                                                            |
| `CATALOG_TEST_API_PORT=3238 CATALOG_TEST_WEB_PORT=5338 npm run test:browser` | 33 passed; the synthetic-only case was skipped as expected. A second run of `tests/browser/multi-resource.spec.ts` with the fourth-resource manifest passed all 4 cases. Chromium required a retry outside the macOS sandbox after Mach port registration failed. |
| Source and diff review                                                       | Build and workspace changes preserve Chinese module headers and purpose-first declaration comments. Reviewed path changes, transform/format browser boundaries and unchanged English product text. `git diff --check` passed.                                     |

Both existing host entry points still use HTTP. The ETL follow-up preceded
schema 1 retirement. Its two-format results above record that earlier
revision. Current publication and retirement checks are below.

The [manual review checklist](verification/spfx-json-3-human-review.md) and
[#18 issue checklist](https://github.com/VigilanteWang/graphpermlist/issues/18#issuecomment-7210533618)
cover the revised layout. The main model settings could not be changed from this
chat. The next implementation stage starts after #18 merges and is verified.

## Schema 1 retirement — #18

The user confirmed that schema 1 is no longer needed. The repository scan covered
contracts, validator, client, CLI, both host entry points, tests, documentation
and local publication files. Website and SPFx still initialize the HTTP client.
The gitignored `release/stage-13-catalog` pair is a historical #13 artifact with
no application or script reference. It was kept as a local record.

The exporter, validator and browser reader now use schema 2. A custom JSON
publication uses `PERMISSIONS_CONFIG`. A one-entry Graph manifest produces a
Graph-only schema 2 release. The exporter rejects `PERMISSIONS_SOURCE` with a
migration message. SQLite import and `verify:data` retain their explicit Graph
input and output shapes at this revision. The rollback target is the previous
verified schema 2 manifest and snapshot. The follow-up below supersedes the
explicit Graph input.

| Command or check                                                                                 | Result                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify:data` with default and explicit Graph inputs                                     | Passed, retaining their batch and single-source shapes. Existing installation reused. Manifests and lockfile are unchanged.                                                                                                                                     |
| `npm run typecheck`, strict standalone browser-spec typecheck, `npm test`                        | Final run passed. 98 Node tests cover schema 1 rejection at the manifest and snapshot, required schema 2 collections, Graph-only JSON and real HTTP parity, publication failure and rollback. The first run caught a fixture syntax error, which was corrected. |
| `npm run db:migrate`, `npm run import:data`                                                      | Scratch SQLite received 1,917 definitions from the default manifest, with all three versions reused on repeat. The explicit Graph import in a separate database reported one version and 1,664 definitions.                                                     |
| `npm --ignore-scripts run export:json` and `npm --ignore-scripts run verify:json` after building | The default publication kept the fixed-time schema 2 digest above. Verification rejected the actual #13 manifest. The shared validator also rejected its snapshot with `unsupported-schema` after matching the snapshot digest.                                 |
| `npm run build`, `npm run check:react`                                                           | Passed Vite, SPFx packaging and browser dependency checks for the CommonJS and ESM outputs.                                                                                                                                                                     |
| `CATALOG_TEST_API_PORT=3239 CATALOG_TEST_WEB_PORT=5339 npm run test:browser`                     | 33 passed, including loading verified bytes and rolling back to a previous schema 2 publication. The fourth-resource case was skipped in the default run and passed with the three other cases in the separate fixture run.                                     |
| Source and diff review                                                                           | Reviewed updated Chinese comments and English error text. Remaining schema 1 references describe historical evidence or rejection. `git diff --check` passed.                                                                                                   |

The revised [#18 issue checklist](https://github.com/VigilanteWang/graphpermlist/issues/18#issuecomment-7210533618)
tracks review of [PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19).
[#14](https://github.com/VigilanteWang/graphpermlist/issues/14) integrates schema 2
into both hosts. Actual SharePoint file access and rollback are pending under
[#15](https://github.com/VigilanteWang/graphpermlist/issues/15).

## Manifest-only catalog input — #18

SQLite import, source verification and JSON export use the same resource manifest
loader. `PERMISSIONS_CONFIG` selects a custom file and each manifest entry pins
the source filename and SHA-256. A one-entry manifest follows the same path and
has the same `resources` result shape as the default three-entry manifest.
The per-resource Graph classification is part of its manifest entry. The
subsequent development cleanup removed the old-settings check introduced in
this revision. Current commands read only the manifest configuration.

| Command or check                                                                                      | Result                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm test`                                                                       | Passed with Node 22.16.0 and npm 10.9.2. All 99 Node tests passed after updating the per-resource reuse assertion. Covers one-entry results, retired settings, malformed input and transaction rollback. Existing locked dependencies reused.                                                                    |
| `npm run verify:data`, `npm run db:migrate`, `npm run import:data`                                    | Separate scratch databases accepted the default manifest with 1,917 ordinary definitions and a Graph-only manifest with 1,664. Import and verification both returned a `resources` array. A second import reused all IDs. An old setting supplied through an isolated API `.env` produced the migration message. |
| `npm --ignore-scripts run export:json`, `npm --ignore-scripts run verify:json` after the shared build | Both manifests published and verified schema 2. The fixed-time default artifact matched the recorded SHA-256.                                                                                                                                                                                                    |
| `npm run build`, `npm run check:react`                                                                | Passed Vite and SPFx production builds and shared dependency checks.                                                                                                                                                                                                                                             |
| `CATALOG_TEST_API_PORT=3240 CATALOG_TEST_WEB_PORT=5340 npm run test:browser`                          | 33 Chromium tests passed. The fourth-resource case was skipped in the default run and passed with all four cases in the separate `CATALOG_TEST_RESOURCE_CONFIG` run.                                                                                                                                             |
| Source and diff review                                                                                | Reviewed changed Chinese comments, declaration coverage, manifest digest and transaction rules, and the English configuration error. `git diff --check` passed.                                                                                                                                                  |

The [current human review steps](verification/spfx-json-3-human-review.md) and
[#18 issue checklist](https://github.com/VigilanteWang/graphpermlist/issues/18#issuecomment-7210533618)
cover the unified input in [PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19).
Host integration begins in #14 after #18 is merged and verified. Actual
SharePoint runtime acceptance remains in #15.

### Input configuration cleanup

Source verification, SQLite import and JSON export read `PERMISSIONS_CONFIG`
or the default resource manifest directly. The obsolete-settings error,
configuration check and migration messages were removed from all three commands.
Schema 2 validation and manifest-based digest checks apply as before.

`npm run verify:data`, `npm run typecheck`, `npm test` (99 tests),
`npm run build` and `npm run check:react` passed. The standalone CommonJS API
check passed with scratch SQLite, including migration, repeated import, all four
routes and CORS. A scratch run with leftover environment settings confirmed
that source verification, import and publication still read the default three
resources. The fixed-time schema 2 publication matched the recorded SHA-256.
Chromium passed 33 tests on loopback ports 3241/5341 and four additional checks
with the fourth-resource manifest.
Source scan and `git diff --check` passed. The [current checklist](verification/spfx-json-3-human-review.md)
shows only the supported configuration. Actual SharePoint remains for #15.

## On-demand catalog reads — #18

[PR #19](https://github.com/VigilanteWang/graphpermlist/pull/19) continues from
`668cbe0`. Each HTTP request pins the activity pointer or pointer set before
read-side SQL. Details use the version/value index and lists retrieve only the
four fields needed by the query core. Home and keyword-free categories use SQL
counts. Keyword categories apply exact filters in SQLite and use the shared
JavaScript matcher and counters for text. JSON uses the same query rules and
builds its referenced family index from each verified schema 2 release.

The shared UI loads family metadata once per resource visit and scopes the
dropdown locally. Single-entry and multi-entry manifests use the same Home
layout and request flow. Each resource summary supplies the total, browse
mode and source. The [API contract](api-contract.md) and
[manual checks](verification/spfx-json-3-human-review.md#on-demand-reads)
describe the five queries, error behavior and navigation.

### Default catalog measurements

Both builds use the same locally imported SQLite snapshot and Node 22.16.0.
The independent client measures from request to receipt of the uncompressed
body on loopback, with 120 requests per route and concurrency after warm-up.
Rows count SQLite driver output including version lookups and metadata.
Thirty HTTP comparisons passed, including validation errors and source fields.
The family comparison uses the old unfiltered permissions response projected
to unique category/family pairs.

| Query                                                              | SQL statements / driver rows before → after | Body bytes before → after | Concurrent 1 p95 ms | Concurrent 8 p95 ms |
| ------------------------------------------------------------------ | ------------------------------------------- | ------------------------- | ------------------: | ------------------: |
| Home                                                               | 10 / 2,421 → 2 / 6                          | 1,289 → 1,289             |         8.56 → 2.27 |      110.75 → 27.93 |
| Graph categories, no keyword                                       | 4 / 2,088 → 3 / 35                          | 3,383 → 3,383             |         7.64 → 4.23 |       97.30 → 44.19 |
| Graph categories, `q=read`                                         | 4 / 2,088 → 3 / 1,678                       | 3,381 → 3,381             |         8.40 → 5.91 |      109.10 → 67.28 |
| Graph categories, `q=read` + Exchange/Mail/Delegated/false consent | 4 / 2,088 → 3 / 26                          | 478 → 478                 |         8.53 → 0.79 |       88.70 → 10.94 |
| Graph family options                                               | 4 / 2,088 → 2 / 407                         | 1,028,130 → 22,756        |        11.30 → 0.69 |       131.04 → 4.92 |
| Exchange permissions                                               | 4 / 2,088 → 2 / 74                          | 44,760 → 44,760           |         6.05 → 1.08 |       82.79 → 11.16 |
| Exchange + Mail with the same filters                              | 4 / 2,088 → 2 / 14                          | 4,609 → 4,609             |         6.53 → 0.71 |        81.98 → 7.02 |
| Graph `User.Read` with Delegated                                   | 4 / 2,088 → 2 / 2                           | 1,743 → 1,743             |         5.89 → 0.40 |        79.51 → 2.56 |

`EXPLAIN QUERY PLAN` shows `catalog_definition_value(versionId,value)` for
detail and the family covering index for metadata. Scoped lists search within
the version, filter category/family there and explicitly sort by rowid to
preserve the imported definition order. Driver rows measure projected data
returned to Node. The scope predicates can still scan the selected version
using the existing indexes.

### Growth sample and next-stage measurements

A separate graph sample has 16,640 active definitions and 1,664 historical.
Each representative route used 48 requests per concurrency after warm-up.
`q=read` categories reads 16,600 candidates after the enabled gate and
matches 15,090. Its concurrent-1 p95 fell from 102.78 to 66.21 ms. The
shared matching/counting function p95 was 6.58 ms, compared with 14.40 ms
for the original permission merge function alone. The same query with
Exchange, Mail, Delegated and false consent reduced driver rows from 17,064
to 98 and p95 from 90.73 to 4.13 ms. Detail used two driver rows and its
p95 fell from 118.06 to 0.55 ms.

A temporary `(versionId,category,family)` index on a copy of that database
reduced concurrent-32 p95 from 677 to 198 ms for Exchange and from 107 to
18 ms for the scoped keyword. The unscoped keyword remained about 2.60 s.
The index added 1,355,776 bytes and took about 18 ms to create. This
read benchmark copied synthetic rows directly in SQLite. Import overhead,
family-only indexing, other growth dimensions and compression remain for
load testing against a deployment budget. This PR uses the existing schema.

#14 consumes the five-query client in both host configurations. #15 checks the
same request boundaries in each host, measures actual SharePoint cold loading,
and reviews performance under the target workload. A schema change, caching,
pagination or JSON sharding depends on measured bottlenecks and a separate
scope decision.

### Initial verification

| Command or check                                                                                 | Result                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`, `npm run verify:data`, `npm run typecheck`                                             | Passed with Node 22.16.0 and npm 10.9.2. Strict TypeScript checking of the changed Chromium specs and test host also passed.                                                                                                                                   |
| `npm run build:api`, `npm run db:migrate`, two runs of `npm run import:data`                     | Scratch SQLite held 1,917 ordinary definitions. The repeat reused all three active versions.                                                                                                                                                                   |
| `npm --ignore-scripts run export:json` and `npm --ignore-scripts run verify:json` after building | The fixed-time schema 2 publication was 2,091,756 bytes and kept the SHA-256 from the manifest-only baseline.                                                                                                                                                  |
| `npm test`                                                                                       | 103 passed. Includes same-type GUID order, disabled-only family, empty filters, legacy HTTP errors and fallback, family parity for all three resources, JSON refresh/cancellation and a second SQLite connection committing across six in-flight HTTP queries. |
| `npm run build`, `npm run check:react`                                                           | Vite and one SPFx `.sppkg` built with existing identities. React and dependency checks passed.                                                                                                                                                                 |
| `CATALOG_TEST_API_PORT=3267 CATALOG_TEST_WEB_PORT=5367 npm run test:browser`                     | 35 passed and one fourth-resource case skipped as expected. The separate fourth-resource run of `tests/browser/multi-resource.spec.ts` passed all six. Chromium required local execution outside the macOS sandbox for Mach port registration.                 |
| Source and diff review                                                                           | Checked Chinese declaration/logic comments, English wire contract and read-side dependency boundaries. `git diff --check` passed.                                                                                                                              |

Review [the #18 issue](https://github.com/VigilanteWang/graphpermlist/issues/18)
and the [manual checks](verification/spfx-json-3-human-review.md#on-demand-reads).
The SPFx package was generated locally. Actual SharePoint runtime and transport
measurements remain part of #15.

### Manifest-only UI follow-up

The Home cards and source details read the same required summary fields for all
manifest sizes. The Home title and per-resource source labels use one layout.
The HTTP client uses the family endpoint directly, and a missing route surfaces
as an HTTP error. The browser fixture now loads a real single-entry Graph
manifest. It verifies one Home request with 1,664 definitions and the resource
source, followed by only category and family requests on entry to Graph.

Typecheck, 102 Node tests, the website and SPFx production builds, and
`check:react` passed. Chromium passed 34 default cases, the single-entry
case and five fourth-resource cases. See the
[manifest setup and commands](verification/spfx-json-3-human-review.md).

### Standalone source commands removed

SQLite import and schema 2 JSON export validate the resource manifest, SHA-256,
Resource App ID, permission fields and duplicate IDs through the shared source
loader. The standalone source verification and sanitization commands have been
removed. The Node-only source module exports `sanitizePermissionsData` for
preparing a new input. Supply reviewed, already sanitized files as described in
the [source guide](../data/README.md). Use `verify:json` to check a generated release.
Earlier command logs record the checks performed at the time.

`npm test` built the shared packages and API and passed all 102 tests with
loopback access. Coverage includes single-entry and default source manifests,
invalid App IDs and digests, SQLite import and schema 2 publication rollback.
The [current checklist](verification/spfx-json-3-human-review.md) exercises
source validation through import and export. SharePoint runtime acceptance
remains in #15.

#### ETL source names and sanitizer

ETL source names use two words. `load-sources`, `load-manifest`,
`build-model`, `publish-catalog` and `run-publication` name operations.
`graph-classification` and `resource-classification` name the classification
rules. Workspace package names and npm publication commands keep their existing
names.

`npm run typecheck`, `npm test` (102 tests), `npm run build` and
`npm run check:react` passed. The Node tests confirmed that sanitization
removes synthetic credential and extra permission fields, retains public
fields, and rejects an unexpected Resource App ID. Both CommonJS and ESM
resolved the sanitizer through `@graph/catalog-source`. The two targeted
Chromium tests in `tests/browser/json-client.spec.ts` passed, covering
publication, HTTP/JSON browsing parity and schema 2 rollback.
With packages already built, the root `export:json` and `verify:json` scripts
ran in a temporary directory using the checklist timestamp. The publication
contained 1,917 ordinary definitions and matched the checklist SHA-256.

After shortening the filenames, `npm test` (102 tests) and
`npm run check:react` passed again. The root export and verification scripts
produced and verified the same fixed-time publication digest.

#### Extract validator naming follow-up

`extract-tools.cjs` now calls its private field allowlist assertion
`allowedFields`. Its Chinese comment explains that callers check
required fields separately. `node --check` and `git diff --check` passed.
The input guide in `data/README.md` is now in Simplified Chinese. Its JSON
example and relative link targets were preserved.
Temporary manifest checks accepted valid categories and rejected extra fields
and duplicate families. In `node --test tests/data.test.mjs`, the single-source
validation test passed and the default-source load failed at SHA-256 validation.
The loader from `HEAD` reproduced the failure, and the three tracked source
files returned digests that differed from the manifest. Default import and
export verification require reconciling the reviewed inputs and their digests.

The source loader now uses `errorLabel` for the indexed permission field in
validation messages and `expectedHash` for the manifest digest. `node --check`
and `git diff --check` passed. An isolated single-source manifest verified the
returned data and metadata, uppercase digest matching, digest rejection, and
the indexed error message for an invalid `isEnabled` field.

The source and schema 2 snapshot validators now accept `allowedMemberTypes`
arrays of any length within the existing snapshot file budget. Both still reject
invalid member types and empty arrays. `npm run build:catalog-core` and
`node --test tests/json-client.test.mjs` passed (66 tests). An isolated source
with 33 entries loaded and published successfully, and the schema 2 verifier
preserved the full list. Both validators rejected empty arrays, non-array
values, and unknown member types in the same check.

#### Type narrowing at catalog boundaries

The CommonJS source package now participates in `npm run typecheck` with
`checkJs`. Its JSON reader returns `unknown`, and manifest and permission
validation expose typed values after checking their contents. The HTTP client
validates all five response shapes and preserves both supported source timestamp
forms. The SQLite reader validates normalized definitions after parsing their
stored JSON. The JSON reader retains its existing checks and now constructs
typed output from validated resources. The browser loader carries the checked
body stream into the reader. The shared UI uses typed query values and checks
DOM and event values at the point of use.

`npm run typecheck`, `npm run check:react`, `npm run build:web`, and
`npm run build:spfx` passed. The eight HTTP client tests passed. A temporary
manifest exercised invalid top-level values, invalid resource entries, single
and multiple inputs, and schema 2 export and verification with 33 member type
entries. An isolated SQLite database verified both permission types after
reopening and rejected a stored definition with a missing field. The local
Chromium catalog, shell and multi-resource cases passed across the initial run
and targeted reruns with matching one-, three- and four-resource test manifests.
`npm test` with loopback access passed 99 of 105 checks. Six reported failures
are attributable to the existing source-digest mismatch, including the parent
failure of a digest assertion subtest. The committed manifest and source files
were left as-is. Production package validation was local. SharePoint runtime
acceptance remains in #15.

The review follow-up removed the `isArray` wrapper and the intermediate
permission result wrapper. ID checks reuse the string validated in the field
loop. The manifest and snapshot readers return explicit fields, preserving the
omission of optional manifest fields. The source package typecheck, JSON format
build, 74 client tests, and the targeted source loader test passed. A temporary
manifest also verified ID diagnostics, case-insensitive duplicates, sanitization,
and the schema 2 snapshot fields.

The source review removed the standalone `validatePermissionsData` export and
its declaration. The two callers were tests and now exercise the same checks
through `loadPermissionsSources`, with each temporary source registered using
its own digest. The source package typecheck, both targeted tests, and
`git diff --check` passed.

The [extract module README](../catalog/etl/src/extract/README.md) traces one
Microsoft Graph resource through the loader, with file labels on each example.
A temporary manifest with the complete digest and IDs verified the illustrated
counts for one Application and one Delegated definition.

## Stage 4 host configuration — #14

PR #19 merged into main at `b03993c`. The merged tree still failed the default
SQLite import and JSON export. All three file digests differed from the manifest.
The user authorized the prerequisite repair in the first commit on
`codex/spfx-json-4-host-config`. Commit `25a6385` restored the reviewed bytes
from before `cc138c6` after comparing parsed data and verifying all three
original digests. Prettier now skips those byte-pinned inputs.

### Host implementation

- The [website](../apps/web/src/catalog-client.ts) selects the public API factory
  or JSON client from Vite build variables. The [Web Part](../apps/spfx/src/webparts/permissionsExplorer/PermissionsExplorerWebPart.ts)
  gives each instance its own root and reads the optional source configuration in
  [SharePointCatalogHost](../apps/spfx/src/catalog/SharePointCatalogHost.tsx).
  An empty path preserves the existing API property. Both hosts inject the
  neutral CatalogClient into ExplorerShell. Its five query methods are unchanged.
  Its optional refresh method enables the JSON Home action.
- [SharePoint file transport](../apps/spfx/src/catalog/sharePointFileReader.ts)
  uses SPHttpClient 1.24.1 with the current session, AbortSignal, same-origin
  credentials, redirect rejection and no-store. A source configuration can be
  web-relative or explicitly server-relative on the same origin. Manifest and
  snapshot requests are confined to the selected configuration and manifest
  directories, respectively. API requests omit credentials.
- [Host operations](catalog-hosts.md) covers install/upgrade, both configurations,
  scope of changes, error recovery, configuration rollback and publication rollback.
  [Manual acceptance](verification/spfx-json-4-human-review.md) includes commands,
  network expectations and the remaining tenant checks.

### Verification on 2026-12-04

All commands ran from the repository root with Node 22.16.0 and npm 10.9.2,
on macOS arm64. Paths below use temporary directories. No default/local database
or existing service was used for acceptance.

| Execution | Observed result |
| --- | --- |
| `npm ci` | Installed 1,430 packages. Workspace dependency changes only. |
| `npm run db:migrate`, `npm run import:data` twice with isolated SQLITE_PATH and default manifest | Both migrations applied. Three resources, 1,664 / 204 / 49 definitions. Second import reused all three versions. |
| Fixed-time `export:json` and `verify:json` | Both schema 2 pairs verified, 2,091,756 snapshot bytes each, 1,917 ordinary definitions, four disabled, 60 RSC excluded. Fixed timestamps and byte digests below. |
| `npm run typecheck`, `npm test` | Workspace and fixture types passed. 105 Node checks passed with local HTTP access. |
| `npm run build`, `npm run check:react` | Production API, website and single SPFx package built. React / ReactDOM externals 18.3.1. Both client implementations present, host and shared source import boundaries passed. Heft ran zero Jest suites. Vite emitted its large-chunk notice. |
| `CATALOG_TEST_API_PORT=3241 CATALOG_TEST_WEB_PORT=5341 npm run test:browser` | Chromium 141.0.7390.37, 43 passed in 57.6 s. Two manifest-specific cases skipped by design and exercised separately. |
| Browser runs with `CATALOG_TEST_RESOURCE_CONFIG` | Graph-only `multi-resource.spec.ts --grep 'single-entry manifest'` passed. A four-resource fixture run of that spec passed five tests, skipping the one-entry case. |
| Production website and static-only smoke | Six Vite configurations covered API, JSON and invalid inputs. HTTP and JSON matched counts, full Mail.Read details and source digest. With only static files served, Chromium reached Mail.Read detail with two publication requests and zero API calls. |
| Production Web Part in Chromium | The real AMD Web Part ran with simulated SPFx externals. Legacy API, configured API/JSON, concurrently mounted instances, theme rerender, page reload, scoped family queries, retry, stale requests and disposal passed. A failed schema 1 refresh preserved the previous Home. Refreshing the previous schema 2 pointer restored its generation date. |
| Package inspection and source review | ZIP integrity, one Web Part XML, one JS asset and byte equality with the browser-tested bundle passed. Reviewed Chinese module headers, declaration documentation, URL resolution, identity, cancellation and Graph terminology. `git diff --check` passed. |

The full Chromium run uses loopback access and a browser process outside the
macOS sandbox. A synthetic intercepted test document triggered Chromium's local
network restriction on the legacy API call. Serving the test HTML from the local
Vite server exercised the real legacy request. Browser security settings were
unchanged.

| Verified publication (UTC) | Snapshot version | SHA-256 over actual snapshot bytes |
| --- | --- | --- |
| 2026-11-20T00:00:00.000Z | `9d49f00e01427dcd5530b40d4cc233b45607399dc91ff5742f6e8f3744f3a759` | `f03b0daffb23e8dccaf55c2fc6158fafb2905c0961d3cdde8af325efa9cf2f47` |
| 2026-11-19T00:00:00.000Z (rollback) | `91c4030bd7cf30a63c69483260e55b1dd7516d0d2b84a0d4f818d433a8993a1f` | `79f5d98cb0a34856bcd0cdbbb1f9dc2b9314112c1eb27957206b4cdd467f93cf` |

The single output is `apps/spfx/sharepoint/solution/graph-permissions-explorer.sppkg`.
The inspected ZIP was 131,630 bytes, SHA-256
`32e013fbc579c023bd5e598a2e9aa7c1dac4046ef11b1bafeedf2667e33ad94c`.
Solution `graph-permissions-explorer-client-side-solution` retains ID
`6b548792-d67e-40d6-8bea-9050d4a80656`, upgraded to `1.1.0.0`.
Web Part `125b85bf-862e-4c47-b499-c56fc875169c` is version `0.2.0`.
The packaged JS was 442,225 bytes, SHA-256
`93ea41abc91ee8e6e86e3a86dcbde7d24d5f75d075d67734014cb7b7caff8d8e`.
Archive timestamps can change the ZIP digest across builds.

### Tenant acceptance boundary

SPFx 1.24.1 wraps the browser Response. Its installed runtime exposes the native
body stream through a getter, while the public SDK typings omit this preview
member. The adapter checks for a readable stream and fails visibly if absent.
The release uses no protected SDK fields. The SDK may refresh a session before
returning a 401. Tenant runtime must verify both behaviors, file access and
redirection, cache behavior, actual package upgrade, TLS/CORS, layout, keyboard
interaction and performance. See the [SDK response reference](https://learn.microsoft.com/en-us/javascript/api/sp-http-base/httpclientresponse?view=sp-typescript-latest).

[Implementation commit 9e831c0](https://github.com/VigilanteWang/graphpermlist/commit/9e831c06756c176de1e020ef7a81fa32b2742148)
is submitted in [PR #21](https://github.com/VigilanteWang/graphpermlist/pull/21),
targeting main. The [#14 human-review checklist](https://github.com/VigilanteWang/graphpermlist/issues/14#issuecomment-7384757877)
was posted and read back on the stage issue. The user's next decision is review and merge.

### Navigation footer follow-up

Both hosts pass the root environment's `PERMISSIONS_OUTPUT_NAME` to
`ExplorerShell` at build time. The shared navigation omits the label when the
value is blank. The host setup guide describes how to refresh the build.

`PERMISSIONS_OUTPUT_NAME=21v npm run build` passed, including SPFx packaging
and the shared dependency checks. Chromium showed `21v` in the website and
the local SPFx simulation and verified the empty-label behavior on the website.
Rebuilding with the local environment inserted an empty value into both
production bundles. `git diff --check` passed.
For manual review, set the variable, restart the website or rebuild the
Web Part, and confirm the name appears between the host label and
`Read-only`. Actual SharePoint runtime remains part of #15.
