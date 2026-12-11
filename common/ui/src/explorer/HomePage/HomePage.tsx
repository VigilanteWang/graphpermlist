/** 目录 Home 页面，组装 API 入口、统计和目录介绍。 */
import * as React from "react";
import { Title1 } from "@fluentui/react-components";
import type { CatalogResourceSummary } from "@graph/contracts";
import { CatalogAbout } from "./components/CatalogAbout.js";
import { ResourceCards } from "./components/ResourceCards.js";
import { useHomeStyles } from "./HomePage.styles.js";

/** 首页接收的 resource 概览列表和按 Resource App ID 打开浏览页的操作。 */
interface HomePageProps {
  resources: CatalogResourceSummary[];
  onBrowse: (resourceId: string) => void;
}

/** 目录首页，展示 resource 入口和统计，以及目录介绍和术语。 */
export function HomePage({
  resources,
  onBrowse,
}: HomePageProps): React.ReactElement {
  const styles = useHomeStyles();
  return (
    <div className={styles.stack}>
      <Title1 as="h1" className={styles.heading}>
        Select an API
      </Title1>
      <ResourceCards resources={resources} onBrowse={onBrowse} />
      <CatalogAbout />
    </div>
  );
}
