/** service category 卡片集合，显示当前筛选后的计数并发出导航操作。 */
import * as React from "react";
import { Body1, Button, Caption1, Subtitle1 } from "@fluentui/react-components";
import {
  GRAPH_APP_ID,
  UNCATEGORIZED_CATEGORY,
  type CatalogCategorySummary,
} from "@graph/contracts";
import {
  AppsRegular,
  CalendarClockRegular,
  ClipboardTaskRegular,
  DocumentFolderRegular,
  HatGraduationRegular,
  MailRegular,
  NotebookRegular,
  OrganizationRegular,
  PeopleCommunityRegular,
  PeopleTeamRegular,
  PersonKeyRegular,
  PhoneLaptopRegular,
  PrintRegular,
  SearchRegular,
  ShieldCheckmarkRegular,
  SparkleRegular,
  TagRegular,
} from "@fluentui/react-icons";
import { useCardStyles } from "../../components/Card.styles.js";

/** Graph category 的辅助图标，按目录中的稳定 key 匹配。 */
const categoryCardIcons = new Map([
  ["bookings", CalendarClockRegular],
  ["copilot", SparkleRegular],
  ["education", HatGraduationRegular],
  ["entra", OrganizationRegular],
  ["exchange", MailRegular],
  ["devices-windows", PhoneLaptopRegular],
  ["onenote", NotebookRegular],
  ["openid", PersonKeyRegular],
  ["platform", AppsRegular],
  ["search", SearchRegular],
  ["security-compliance", ShieldCheckmarkRegular],
  ["sharepoint-onedrive", DocumentFolderRegular],
  ["tasks", ClipboardTaskRegular],
  ["teams", PeopleTeamRegular],
  [UNCATEGORIZED_CATEGORY, TagRegular],
  ["print", PrintRegular],
  ["viva", PeopleCommunityRegular],
]);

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
  const styles = useCardStyles();
  // category key 可在不同 resource 中复用，只有 Graph 使用这组图标。
  const isGraph = resourceId.toLowerCase() === GRAPH_APP_ID;
  return (
    <div className={styles.cards}>
      {items.map((item) => {
        const Icon = isGraph ? categoryCardIcons.get(item.category) : undefined;
        return (
          <Button
            key={item.category}
            data-category={item.category}
            aria-label={`Open ${item.displayName}`}
            className={styles.card}
            onClick={() => onOpen(item)}
          >
            <Subtitle1 as="h2" className={styles.title}>
              {item.displayName}
            </Subtitle1>
            <Body1 className={styles.description}>{item.description}</Body1>
            <span className={styles.footer}>
              <Caption1
                className={styles.counts}
                data-testid={`category-counts-${item.category}`}
              >
                <strong>{item.permissionCount}</strong> permissions
                <br />
                <strong>{item.definitionCount}</strong> definitions
              </Caption1>
              {Icon && <Icon aria-hidden="true" className={styles.icon} />}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
