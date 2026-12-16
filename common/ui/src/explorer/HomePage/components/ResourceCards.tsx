/** Home 的 API resource 卡片，展示每个目录的入口和计数。 */
import * as React from "react";
import { Body1, Button, Caption1, Subtitle1 } from "@fluentui/react-components";
import {
  GRAPH_APP_ID,
  POWER_BI_APP_ID,
  SHAREPOINT_APP_ID,
  type CatalogResourceSummary,
} from "@graph/contracts";
import {
  BranchRegular,
  ChartMultipleRegular,
  DocumentFolderRegular,
  type FluentIcon,
} from "@fluentui/react-icons";
import { useCardStyles } from "../../components/Card.styles.js";

/** 按 Resource App ID 匹配首页卡片文案和图标，侧栏仍使用目录中的名称。 */
const resourceCards = new Map<
  string,
  { title: string; description: string; Icon: FluentIcon }
>([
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

/** resource 卡片的概览数据和导航操作。 */
export interface ResourceCardsProps {
  resources: CatalogResourceSummary[];
  onBrowse: (resourceId: string) => void;
}

/** API resource 卡片列表。点击卡片会把所选 Resource App ID 交给外壳。 */
export function ResourceCards({
  resources,
  onBrowse,
}: ResourceCardsProps): React.ReactElement {
  const styles = useCardStyles();
  const idPrefix = React.useId();
  return (
    <div className={styles.cards} role="group" aria-label="API resources">
      {resources.map((resource) => {
        const {
          title = resource.displayName,
          description,
          Icon,
        } = resourceCards.get(resource.resourceId.toLowerCase()) ?? {};
        const descriptionId = `${idPrefix}-${resource.resourceId}-description`;
        const countsId = `${idPrefix}-${resource.resourceId}-counts`;
        return (
          <Button
            key={resource.resourceId}
            className={styles.card}
            aria-label={`Browse ${title}`}
            aria-describedby={
              description ? `${descriptionId} ${countsId}` : countsId
            }
            onClick={() => onBrowse(resource.resourceId)}
          >
            <Subtitle1 as="h2" className={styles.title}>
              {title}
            </Subtitle1>
            {description && (
              <Body1 className={styles.description} id={descriptionId}>
                {description}
              </Body1>
            )}
            <span className={styles.footer}>
              <Caption1 className={styles.counts} id={countsId}>
                <strong>{resource.permissionCount}</strong> permissions
                <br />
                <strong>{resource.totalDefinitionCount}</strong> definitions
              </Caption1>
              {Icon && <Icon aria-hidden="true" className={styles.icon} />}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
