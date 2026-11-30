# Commercial-cloud permission inputs

The default [resource manifest](catalog-resources.json) pins the exact bytes of
three sanitized exports. Resource App IDs identify the public APIs. Official
permission labels and definitions are preserved, including disabled entries.

| Resource          | Application | Delegated | Disabled ordinary definitions | RSC excluded from catalog |
| ----------------- | ----------: | --------: | ----------------------------: | ------------------------: |
| Microsoft Graph   |         788 |       876 |                             4 |                        60 |
| Power BI Service  |           2 |       202 |                             0 |                         0 |
| SharePoint Online |          20 |        29 |                             0 |                         0 |

SharePoint has the public display name `Office 365 SharePoint Online` in the
source. The manifest sets its catalog label to `SharePoint Online`. The Graph
file has the same SHA-256 and bytes as the earlier single-resource snapshot.

## Prepare a reviewed source

Keep the original export in an ignored directory such as `release/raw`.
In local Node code, call `sanitizePermissionsData(rawExport, resourceAppId)`
from `@graph/catalog-source` with the parsed export and the expected public
Resource App ID. The function returns a validated object. Serialize it to a
new JSON file, review the result, and use that file for import or export.

The allowlist includes `appId`, `appDisplayName`, `displayName` and the
following fields in the three permission collections.

- `appRoles` retains `id`, `value`, `isEnabled`, `allowedMemberTypes`, `origin`,
  `displayName` and `description`.
- `oauth2PermissionScopes` retains `id`, `value`, `isEnabled`, `type` and the
  `adminConsent` and `userConsent` display names and descriptions.
- `resourceSpecificApplicationPermissions` retains `id`, `value`, `isEnabled`,
  `displayName` and `description`.

Verify provenance before publishing any export. Exclude unrelated Service
Principal properties such as instance and organization IDs, credential fields,
and service configuration. Review the allowed fields for tenant-authored
permission names or text.

The first Power BI and SharePoint versions tracked in the repository included
Service Principal wrapper fields. The current sources use the whitelist.
Earlier Git commits retain their original contents.

## Register another reviewed resource

1. Put the sanitized file next to the manifest. Add its public App ID, JSON
   basename and SHA-256 to the manifest. Use `shasum -a 256 <file>` to obtain
   the digest. Its display label defaults to the export's `displayName`, with
   an optional manifest override.
2. Omit `classification` to browse directly by the permission value's first
   segment. For a custom category view, supply a version and exact family map.
   Unmapped families appear under **Uncategorized**.

   ```json
   {
     "mode": "categories",
     "version": "v1",
     "categories": [
       {
         "category": "reports",
         "displayName": "Reports",
         "description": "Reporting permissions",
         "families": ["Report"]
       }
     ]
   }
   ```

3. Migrate and import to SQLite, or export and verify a JSON release.
   Both import and export validate the source files. Custom manifests use
   `PERMISSIONS_CONFIG` with the file path
   relative to the command's working directory or an absolute path. The manifest
   resolves its source basenames relative to its own directory.

Provide all three permission arrays. Application and Delegated may each be
empty as long as at least one ordinary definition is present. RSC may be empty.
Both commands reject extra fields, malformed records, App ID or digest mismatch,
and duplicate IDs within a collection. Different GUIDs may share a value and
are preserved as separate definitions in the same display row. Offline publication
also applies the serialized size and collection limits used by the browser.
Run `verify:json` to validate a candidate release against those limits.
See [publication limits](../docs/catalog-operations.md#offline-json-publication).

For Graph-only import or publication, copy the Graph entry
from [the default manifest](catalog-resources.json) into a one-entry manifest
beside the source file and set `PERMISSIONS_CONFIG` to that manifest. Update
the entry's SHA-256 when changing the approved source file. See
[catalog operations](../docs/catalog-operations.md#offline-json-publication).
