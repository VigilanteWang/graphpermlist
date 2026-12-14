/** service category 卡片集合，显示当前筛选后的计数并发出导航操作。 */
import * as React from "react";
import { Body1, Button, Caption1, Title2 } from "@fluentui/react-components";
import type { CatalogCategorySummary } from "@graph/contracts";
import { categoryCardIcons } from "../../../assets/card-icon-sources.js";
import { useCategoryStyles } from "./CategoryCards.styles.js";

/** Microsoft Graph 的 Resource App ID，限定 category key 的图标映射范围。 */
const graphResourceId = "00000003-0000-0000-c000-000000000000";

/** category 卡片的数据和点击操作。点击时把整条 category 摘要交给外壳。 */
interface CategoryCardsProps {
  resourceId: string;
  items: CatalogCategorySummary[];
  onOpen: (category: CatalogCategorySummary) => void;
}

/** category 卡片列表。每张卡片显示当前筛选后的计数，返回列表时外壳用 data-category 找回之前点过的卡片。 */
export function CategoryCards({
  resourceId,
  items,
  onOpen,
}: CategoryCardsProps): React.ReactElement {
  const styles = useCategoryStyles();
  const isGraph = resourceId.toLowerCase() === graphResourceId;
  return (
    <div className={styles.cards}>
      {items.map((item) => {
        const icon = isGraph ? categoryCardIcons.get(item.category) : undefined;
        return (
          <Button
            key={item.category}
            data-category={item.category}
            aria-label={`Open ${item.displayName}`}
            className={styles.card}
            onClick={() => onOpen(item)}
          >
            <Title2 as="h2">{item.displayName}</Title2>
            <Body1>{item.description}</Body1>
            <span className={styles.footer}>
              <Caption1
                className={styles.counts}
                data-testid={`category-counts-${item.category}`}
              >
                {item.permissionCount} permissions · {item.definitionCount}{" "}
                definitions
              </Caption1>
              {icon && (
                <span
                  aria-hidden="true"
                  className={styles.icon}
                  data-testid="category-card-icon"
                  style={{
                    maskImage: `url("${icon}")`,
                    WebkitMaskImage: `url("${icon}")`,
                  }}
                />
              )}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
