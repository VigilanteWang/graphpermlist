/** 目录建模、校验和浏览共用的 resource 标识、保留 category key 和发布文件名。 */

/** Microsoft Graph 的 Resource App ID。 */
export const GRAPH_APP_ID = "00000003-0000-0000-c000-000000000000";

/** SharePoint Online 的 Resource App ID。 */
export const SHAREPOINT_APP_ID = "00000003-0000-0ff1-ce00-000000000000";

/** Power BI Service 的 Resource App ID。 */
export const POWER_BI_APP_ID = "00000009-0000-0000-c000-000000000000";

/** 直接按 family 浏览时，所有 permission 共用的内部 category key。 */
export const ALL_PERMISSIONS_CATEGORY = "all-permissions";

/** 按 category 浏览时，未匹配分类规则的 permission 使用的保留 key。 */
export const UNCATEGORIZED_CATEGORY = "uncategorized";

/** JSON 目录发布清单的固定文件名，清单指向当前快照。 */
export const JSON_MANIFEST_FILE = "current.json";
