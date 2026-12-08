# Local catalog operations

Run from the repository root with the Node version in `.nvmrc` and npm 10.9.2.
The local catalog runs with SQLite and sanitized source files.

## Local setup

On a clean checkout, install dependencies and build the shared packages and API
before migration, import or startup. These commands run the compiled API from `dist`.

```sh
npm ci
npm run build:shared
npm run build:api
npm run db:migrate
npm run import:data
npm run start:api
```

Keep the API terminal running. In a second terminal run `npm run dev:web` and
open `http://localhost:5173`. The API listens at `127.0.0.1:3000` and the website
requests `http://localhost:3000/api/v1` with the default settings. API CORS allows
`http://localhost:5173` by default. Use the same `SQLITE_PATH` for migration,
import and startup. Import runs explicitly. See [host configuration](catalog-hosts.md)
for JSON mode and VS Code debugging.

The root `.env.example` documents HTTP, SQLite, and catalog input settings.
Copy it to `.env` for local settings. SQLite import and JSON export read
`PERMISSIONS_CONFIG` from the root `.env` when run from the repository root.
An exported variable takes precedence. Relative paths resolve from the working
directory. The [default manifest](../data/commercial/catalog-resources.json)
selects Microsoft Graph, Power BI Service and SharePoint Online.
Use [`npm run prepare:data`](../data/README.md#准备并审查源文件) to sanitize raw
exports, generate a manifest, and select it in `.env`. Keep original exports
and SQLite databases local. Use a separate `SQLITE_PATH` for isolated verification.

## Migration and import

- `npm run db:migrate` applies versioned SQLite migrations. The #18 migration
  adds a browse mode to existing snapshots with a category default. Running it
  again applies only pending migrations. The API still uses `synchronize: false`
  and explicit migrations.
- `npm run import:data` validates and models every configured input before one
  SQLite transaction writes the batch. The default manifest pins Microsoft
  Graph, Power BI Service and SharePoint Online. Supply `PERMISSIONS_CONFIG`
  to use a different manifest. See [source documentation](../data/README.md).
- For a single resource, use a one-entry manifest. Use a fresh database if you
  want the API to display only that resource. Each import updates the named
  resources and leaves other active resources available.
- The importer keeps original official fields and disabled definitions.
  It excludes user-only appRoles and counts RSC separately. An unchanged
  active resource retains its version ID and import timestamp, while changed
  resources receive new versions. A failed batch leaves previous active
  versions available. In-process writes are serialized per connection.
- Import results report a version ID and reuse flag for each entry in
  `resources`. The command closes its connection on success or failure.
  Source metadata uses the configured filename.

`TypeOrmCatalogReader` captures the activity pointers before reading definitions,
navigation or counts for those versions. Detail uses the version/value index,
scoped lists project matching candidates, and Home and keyword-free category
views read SQL counts. The shared query package applies text matching, merges
lists and formats categories. SQLite DDL remains in `apps/api/src/database/`.

## Read-only API examples

```sh
curl http://localhost:3000/api/v1/resources
curl http://localhost:3000/api/v1/resources/00000003-0000-0000-c000-000000000000/categories
curl 'http://localhost:3000/api/v1/resources/00000003-0000-0000-c000-000000000000/families?category=exchange'
curl 'http://localhost:3000/api/v1/resources/00000003-0000-0000-c000-000000000000/permissions?q=Mail.Read&showDisabled=false'
curl http://localhost:3000/api/v1/resources/00000003-0000-0000-c000-000000000000/permissions/Mail.Read
```

These examples exercise all five catalog routes. For upgrade or rollback,
check the responses through each candidate website or Web Part HTTP client
as well. See the [host compatibility steps](catalog-hosts.md#api-客户端与服务端的升级和回退).

Use `permissionType=Application&adminConsentRequired=false` to verify an empty
result rather than accidentally matching a delegated definition's consent rule.
Search a permission GUID to match just that definition, then fetch the same detail
with that query: `item.definitions` is the matching subset and `allDefinitions`
retains all types, GUIDs, official text and enabled states.

A migrated database without an import returns `not-imported` from `/resources`;
per-resource routes return 404. Imported searches with no results return `ready`
with zero counts. An unmigrated or broken database returns a normal 500 response,
not an empty success. See [API contract](api-contract.md) for full semantics and
[classification](classification.md) for editorial rules and unresolved families.

Application admin consent always maps to required. Delegated `Admin`/`User` maps
to required/not required, retaining user consent text. Tenant policies can restrict
user consent further; this offline catalog cannot establish actual consentability.

## Offline JSON publication

After installing dependencies, run from the repository root. The export builds the
shared catalog code, checks React and shared dependency boundaries, and validates
the same sanitized source as SQLite import. It verifies the manifest and snapshot
before publishing them to `release/permissions/catalog/` by default. The same
command generates the SharePoint configuration at `release/permissions/source.json`.
For a catalog-only export, pass `-- --output <directory>` to write the manifest
and snapshot directly to that directory.
API, SQLite and SharePoint are unnecessary for generating or verifying files.

```sh
npm run export:json
npm run verify:json -- --output ./release/permissions/catalog
```

Pass `--output` to `verify:json` for every release directory, including the default
export location. Record the snapshot filename, size, and SHA-256 printed by
verification and the generation time stored in the snapshot.

JSON publication uses a resource manifest and `schemaVersion: 3` in both the
published pointer and snapshot. A snapshot's
`generatedAt` applies to the entire release. Each resource supplies its browse
mode, source file SHA-256, classification version/hash, and excluded RSC count.
SQLite reports a separate `importedAt` for each resource.

To publish only Graph, copy its entry into a manifest with a single resource
and place the manifest beside the sanitized Graph source.

```sh
PERMISSIONS_CONFIG=./release/graph-resources.json \
  npm run export:json -- --output ./release/graph-only --generated-at 2026-11-20T00:00:00.000Z
```

The version is derived from the snapshot content.
`current.json` points to the versioned basename and records the separate
SHA-256 over the exact snapshot file bytes. For reproducible output, use fixed
inputs, classification and `--generated-at`.

Local export stages and verifies both files, publishes the immutable snapshot,
then replaces `current.json`. Identical version files can be reused. A collision
with different bytes fails and preserves the previous pointer. Keep verified
schema 3 version files and manifests for rollback. Readers return
`unsupported-schema` for retired or unknown numeric schema versions.
For an existing schema 1 or schema 2 publication, generate and verify schema 3
files from the same inputs. Coordinate the reader and publication switch.
Preserve the previous reader, manifest and matching versioned snapshot together
for rollback across schema versions. If both readers will be active during rollout,
keep each configured against a release directory of its supported schema.

### Manual switch and rollback in SharePoint

Use a designated, authorized document library and confirm file access as an
intended reader. Save the previous verified schema 3 manifest for rollback.

1. Generate and verify the pair locally. Upload the new versioned snapshot first
   to the configured directory, leaving the previous version readable.
2. Read the new file back with the intended access. Place the downloaded snapshot
   and the candidate manifest (named `current.json`) in a separate directory and
   verify them with `npm run verify:json -- --output ./release/readback`.
3. Update `current.json` only after the new snapshot is readable and verified.
   On an initial deployment, upload the source configuration after both files are
   readable. Explicitly refresh the client. Compare the generation time and
   source file SHA-256 shown under source details. Compare the version and
   snapshot SHA-256 from `current.json` with the release record.
4. To roll back, verify the previous immutable file and saved manifest, then
   upload that manifest as `current.json`. Refresh and confirm the previous version.

The browser loader resolves the two filenames within the frontend's configured
directory. It should enforce the frontend's allowed origin and redirect policy,
use the current user's read permissions, and bypass or revalidate HTTP caching
for `current.json`. It supplies a streaming `Response` and passes the provided
signal to the transport. The client checks its status, bytes, schema, references
and digest. It pins the verified version in memory and reads files again on
explicit `refresh()`. A failed refresh leaves the previous version usable.
Browser digest verification uses Web Crypto in a secure context such as HTTPS
or localhost.

The manifest uses a single `catalog-<version>.json` basename. The implementation
caps the manifest at 4 KiB and snapshot at 16 MiB, with up to 32 resources,
256 categories and 2,048 families per resource, and 20,000 definitions total.
Labels and official text are capped at 256 and 8,192 UTF-16 code units, respectively.
Each schema level permits a fixed set of
fields and value types. These ceilings
leave room beyond the current catalog and bound allocation and validation work.
Digest verification checks integrity of the bytes. SharePoint permissions and
trusted publishers establish access and provenance.

## Local verification

After installing dependencies, run these commands from the repository root.
Install Chromium with `npx playwright install chromium` if needed.

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
```

`npm run build` runs React, dependency boundary and package artifact checks after
the SPFx build. `npm run export:json` checks React and shared dependency
boundaries before exporting. Both print the corresponding `PASS: React 18.3.1`
check result.

Run the browser suite after the build so it can load the compiled API and
production SPFx AMD bundle. If development services already use ports 3000 or
5173, select available ports for both test processes.

```sh
CATALOG_TEST_API_PORT=3100 CATALOG_TEST_WEB_PORT=5273 npm run test:browser
```

See [UI verification scope](ui-development.md#repeatable-verification-and-tenant-boundary)
for browser behavior and SharePoint runtime acceptance.
