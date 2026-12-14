/** Home 的 API resource 卡片，展示每个目录的入口和计数。 */
import * as React from "react";
import { Body1, Button, Title2 } from "@fluentui/react-components";
import type { CatalogResourceSummary } from "@graph/contracts";
import { useResourceCardsStyles } from "./ResourceCards.styles.js";

/** 已知 API 的首页简介，按 Resource App ID 匹配，允许清单自定义显示名称。 */
const resourceDescriptions = new Map([
  [
    "00000003-0000-0000-c000-000000000000",
    "Microsoft 365 and Microsoft Entra.",
  ],
  [
    "00000003-0000-0ff1-ce00-000000000000",
    "SharePoint sites, lists, and files.",
  ],
  [
    "00000009-0000-0000-c000-000000000000",
    "Power BI workspaces, reports, and semantic models.",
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
  const styles = useResourceCardsStyles();
  const idPrefix = React.useId();
  return (
    <div
      className={styles.resourceCards}
      role="group"
      aria-label="API resources"
    >
      {resources.map((resource) => {
        const description = resourceDescriptions.get(
          resource.resourceId.toLowerCase(),
        );
        const descriptionId = `${idPrefix}-${resource.resourceId}-description`;
        const countsId = `${idPrefix}-${resource.resourceId}-counts`;
        return (
          <Button
            key={resource.resourceId}
            className={styles.resourceCard}
            aria-label={`Browse ${resource.displayName}`}
            aria-describedby={
              description ? `${descriptionId} ${countsId}` : countsId
            }
            onClick={() => onBrowse(resource.resourceId)}
          >
            <span className={styles.cardIntro}>
              <Title2>{resource.displayName}</Title2>
              {description && <Body1 id={descriptionId}>{description}</Body1>}
            </span>
            <Body1 id={countsId}>
              {resource.permissionCount} permissions ·{" "}
              {resource.totalDefinitionCount} definitions
            </Body1>
          </Button>
        );
      })}
    </div>
  );
}
