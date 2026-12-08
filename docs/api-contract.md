# Read-only API v1 contract

The Nest API and HTTP client share the
[HTTP response types](../common/contracts/src/catalog-api-model.ts).
Migrate, import and start using [catalog operations](catalog-operations.md).
A migrated database without an import exposes **not imported** state. No catalog
fixtures are served. Classification and active snapshot data are persisted at import.

## Routes

Base URL includes `/api/v1`. `resourceId` is the resource **App ID**, not the export's
service principal Object ID. A malformed UUID returns 400; unknown/unimported resource 404.
The path permission value is case-sensitive and URL encoded as one path segment.

| GET path                                                | Response type                        | Behavior                                                                             |
| ------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------ |
| `/resources`                                            | `CatalogApiResourceListResponse`     | Imported resource summaries; otherwise items=[], dataState=not-imported, source=null |
| `/resources/{resourceId}/categories`                    | `CatalogApiCategoryListResponse`     | Filtered category counts; unknown/unimported resource 404                            |
| `/resources/{resourceId}/families`                      | `CatalogApiFamilyListResponse`       | Referenced category/family pairs; unknown/unimported resource 404                    |
| `/resources/{resourceId}/permissions`                   | `CatalogApiPermissionListResponse`   | Filtered merged rows; unknown/unimported resource 404                                |
| `/resources/{resourceId}/permissions/{permissionValue}` | `CatalogApiPermissionDetailResponse` | Visible item plus all definitions; unknown/hidden value 404                          |

`GET /health` under the same prefix is the startup probe.
No credential is sent by the shared client; browser CORS origins are explicitly configured.

## Query parameters

The categories, permission list and detail routes accept the same flat query object.
Unknown/repeated query parameters and invalid values return 400 (no implicit Boolean conversion).
The resource list has no query parameters. The families route accepts only
`category`. Unspecified category returns pairs across the resource. An unknown
or empty category returns a ready empty list. No pagination in V1.

| Parameter              | Values/default                                 | Meaning                                                                                        |
| ---------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `q`                    | string, max 500, default empty                 | Trim and search case-insensitively in value, GUID, official titles/admin and user consent text |
| `category`             | stable category slug, max 100                  | Exact main category; unknown slug has no matches                                               |
| `family`               | exact family key, max 256                      | Use the key returned by the families route, including classification overrides                 |
| `permissionType`       | `Delegated` or `Application`                   | Exact type, case-sensitive                                                                     |
| `adminConsentRequired` | literal `true` or `false`; default unspecified | Type-specific consent rule                                                                     |
| `showDisabled`         | literal `true` or `false`; default false       | Include disabled definitions; not a disabled-only filter                                       |

For each row, first select definitions satisfying **all definition-specific filters on
the same definition** (type, admin consent, enabled state and definition text/ID search).
A name match may match each definition of that name. Then merge surviving definitions by
resource App ID + permission value; discard empty rows. Never join a Delegated consent
condition with an Application type condition. Category/family apply to the merged name.
Search never changes persistent classification or invokes AI.

`visibleTypes` and row `definitions` reflect only surviving definitions. Details include
an `item` with the same visible subset plus `allDefinitions` including disabled and
nonmatching types. Detail with no surviving definition returns 404. UI uses allDefinitions
for complete GUIDs, official text and status, without adding hidden labels to the list.

## Fields and counts

Application title/description use displayName/description, with adminConsentRequired=true.
Delegated uses adminConsentDisplayName/adminConsentDescription. Its consent type
Admin or User sets adminConsentRequired to true or false, respectively. User consent
labels are separately retained. Tenant policy may further restrict user consent.
RSC is excluded, never mapped into ordinary Application.

Every successful response carries `dataState` and `source`. The API uses
`CatalogImportSource` for the source of an active import. `not-imported` means no
successful import and source=null. `ready` means an active import exists even if filtering
returns zero rows. `source` carries the logical source basename, SHA-256,
ISO 8601 UTC import time, classification version and excluded RSC count.

Each `/resources` item must include `browseMode` (`category` or `family`),
`totalDefinitionCount` including disabled ordinary definitions, and its own
`source`. The top-level `source` remains populated for a single imported
resource and is null for multiple resources. The other endpoints report the
specified resource's source. Family-first resources publish the internal
`all-permissions` category for the existing category query route.

The families response contains `items` of `{ category, family }` without
counts. A pair must be referenced by at least one ordinary definition.
Disabled definitions count as references. The same family name may appear
in multiple categories. Clients can filter, deduplicate and sort the display
options within the current scope. The default key comes from the prefix
before the first dot. Graph OIDC permissions use `OpenID permissions`.
Classification can override the family for an exact permission value.
See the [resource manifest rules](../data/README.md#登记已审查的新-resource).

`permissionCount` counts merged names; `definitionCount` counts matching definitions.
Resource counts use default filters. Categories/list aggregate and category item counts
use the exact current filter; empty categories are omitted. Details retain all type status
separately. Distinct GUIDs sharing a value, including within one permission type,
remain distinct definitions in the merged row; visibleTypes contains no duplicates. Counts are never inferred by adding label counts or hardcoded snapshot totals.

Examples (illustrative, not live catalog responses):

```json
{ "dataState": "not-imported", "source": null, "items": [] }
```

A ready empty permission search returns 200 with `items:[]`, both counts zero and the
active source metadata. Unknown resource/value (or a value hidden by current filters)
returns 404. See tests/fixtures/catalog.ts for an explicitly synthetic dual-type Mail.Read
row and detail shape. Fixture IDs/text are not claimed to be the official snapshot.

## Errors

Use Nest's default error JSON, not a custom success/error envelope:

```json
{
  "statusCode": 400,
  "message": ["showDisabled must be a boolean value"],
  "error": "Bad Request"
}
```

404 has a string `message` and `error: Not Found`. Unexpected service failures return 500
with `message: Internal server error`; never send database paths, SQL or stack traces.
The shared client preserves HTTP status, normalizes text failures and distinguishes HTTP
errors from network failures. UI displays loading, not-imported, no-results (#5) and API
error states separately. API errors are not transformed into an empty imported catalog.

The shared UI reads each resource summary directly from `/resources`. HTTP
family navigation requires `GET /resources/{resourceId}/families`; its errors
are surfaced through the usual request error and retry behavior.

## Client compatibility

Permission list and detail definitions retain `adminConsentRequired` and omit
`adminConsentRule`. Some older HTTP clients require the omitted field. Use the
[host upgrade and rollback checks](catalog-hosts.md#api-客户端与服务端的升级和回退)
to verify the client and API combination before switching versions.
