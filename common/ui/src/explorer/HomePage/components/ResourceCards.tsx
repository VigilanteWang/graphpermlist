/** Home 的 API resource 卡片，展示每个目录的入口和计数。 */
import * as React from "react";
import { Body1, Button, Caption1, Subtitle1 } from "@fluentui/react-components";
import type { CatalogResourceSummary } from "@graph/contracts";
import { useCardStyles } from "../../components/Card.styles.js";
import { getResourcePresentation } from "../../components/resourcePresentation.js";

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
        } = getResourcePresentation(resource.resourceId) ?? {};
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
