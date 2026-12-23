/** 首页卡片与资源导航共享的 resource 展示信息。 */
import {
  GRAPH_APP_ID,
  POWER_BI_APP_ID,
  SHAREPOINT_APP_ID,
} from "@graph/contracts";
import {
  BranchRegular,
  ChartMultipleRegular,
  DocumentFolderRegular,
  type FluentIcon,
} from "@fluentui/react-icons";

/** 已知 resource 的首页文案和图标。侧栏沿用目录返回的名称。 */
interface ResourcePresentation {
  title: string;
  description: string;
  Icon: FluentIcon;
}

/** 已知 resource 的卡片文案和共享图标，按其公开 App ID 索引。 */
const resourcePresentation = new Map<string, ResourcePresentation>([
  [
    GRAPH_APP_ID,
    {
      title: "Microsoft Graph",
      description: "Microsoft 365 and Microsoft Entra.",
      Icon: BranchRegular,
    },
  ],
  [
    SHAREPOINT_APP_ID,
    {
      title: "SharePoint",
      description: "SharePoint sites, lists, and files.",
      Icon: DocumentFolderRegular,
    },
  ],
  [
    POWER_BI_APP_ID,
    {
      title: "Power BI",
      description: "Power BI workspaces, reports, and semantic models.",
      Icon: ChartMultipleRegular,
    },
  ],
]);

/** 根据 resource 的公开 App ID 查找展示信息，忽略 ID 的大小写。 */
export function getResourcePresentation(
  resourceId: string,
): ResourcePresentation | undefined {
  return resourcePresentation.get(resourceId.toLowerCase());
}
