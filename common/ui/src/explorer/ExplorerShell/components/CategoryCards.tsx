/** service category 卡片集合，显示当前筛选后的计数并发出导航操作。 */
import * as React from "react";
import { Body1, Button, Caption1, Subtitle1 } from "@fluentui/react-components";
import type { CatalogCategorySummary } from "@graph/contracts";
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

/** Microsoft Graph 的 Resource App ID，限定 category key 的图标映射范围。 */
const graphResourceId = "00000003-0000-0000-c000-000000000000";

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
  ["uncategorized", TagRegular],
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
  const isGraph = resourceId.toLowerCase() === graphResourceId;
  return (
    <div className={styles.cards}>
      {items.map((item) => {
        const Icon = isGraph ? categoryCardIcons.get(item.category) : undefined;
        // 仅缩短双行标题下的卡片简介，进入 category 后仍使用目录原文。
        const description =
          isGraph && item.category === "security-compliance"
            ? "Threat protection, security operations, audit and compliance."
            : item.description;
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
            <Body1 className={styles.description}>{description}</Body1>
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
