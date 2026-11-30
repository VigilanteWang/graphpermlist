/** 目录 Home 页面，组装介绍、统计、resource 入口与来源详情。 */
import * as React from "react";
import { Body1, Title1 } from "@fluentui/react-components";
import type { CatalogResourceSummary } from "@graph/contracts";
import { CatalogAbout } from "./components/CatalogAbout.js";
import { CatalogSourceDetails } from "./components/CatalogSourceDetails.js";
import { ResourceCards } from "./components/ResourceCards.js";
import { useHomeStyles } from "./HomePage.styles.js";

/** 首页接收的 resource 概览列表，以及按 Resource App ID 打开浏览页的操作。 */
interface HomePageProps {
  resources: CatalogResourceSummary[];
  onBrowse: (resourceId: string) => void;
}

/** 目录首页，展示每个 resource 的浏览入口、统计和来源详情。 */
export function HomePage({
  resources,
  onBrowse,
}: HomePageProps): React.ReactElement {
  const styles = useHomeStyles();
  return (
    <div className={styles.stack}>
      <Title1 as="h1" className={styles.heading}>
        Permissions Explorer
      </Title1>
      <Body1>
        Compare Application and Delegated permissions, consent requirements and
        official descriptions across API resources.
      </Body1>
      <ResourceCards resources={resources} onBrowse={onBrowse} />
      <CatalogAbout />
      {resources.map(({ resourceId, displayName, source }) => (
        <CatalogSourceDetails
          key={resourceId}
          resourceName={displayName}
          source={source}
        />
      ))}
    </div>
  );
}
