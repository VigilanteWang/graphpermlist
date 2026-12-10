/** Home 的目录介绍及术语表。 */
import * as React from "react";
import { Body1, Title2 } from "@fluentui/react-components";
import { MetadataTable } from "../../../components/MetadataTable.js";
import { useHomeStyles } from "../HomePage.styles.js";

/** 目录术语及其英文解释，说明 permission、definition、family 和公司审批要求。 */
const glossaryFields = [
  {
    label: "Permission",
    value:
      "A named access capability, such as Mail.Read. Application permissions let an app act on its own. " +
      "Delegated permissions let it act on behalf of a signed-in user.",
  },
  {
    label: "Definition",
    value:
      "An individual Application or Delegated entry with its own GUID, official title and description, and enabled status. " +
      "A permission name can have more than one definition.",
  },
  {
    label: "How permissions are organized",
    value:
      "Browse by API and permission family. Some APIs group families by service, such as Exchange in Microsoft Graph. " +
      "For example, Mail.Read and Mail.Send belong to the Mail family.",
  },
  {
    label: "Approval",
    value:
      "Covers company-defined approval requirements for Data Protection, Security, and Service Owners.",
  },
];

/** 目录说明区块，展示浏览方式和常用术语。 */
export function CatalogAbout(): React.ReactElement {
  const styles = useHomeStyles();
  return (
    <section className={styles.about}>
      <Title2 as="h2" className={styles.heading}>
        About this catalog
      </Title2>
      <Body1 as="p" className={styles.aboutDescription}>
        Explore API permissions across Microsoft Graph, SharePoint Online, and
        Power BI. Search by name, GUID, or official wording to compare
        Application and Delegated permissions and check consent requirements.
      </Body1>
      <MetadataTable label="Catalog glossary" fields={glossaryFields} />
    </section>
  );
}
