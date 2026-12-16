/** 单条 permission definition 的官方文案、审批要求与 GUID。 */
import * as React from "react";
import { Card } from "@fluentui/react-components";
import type { PermissionDefinition } from "@graph/contracts";
import { approvalFields, approvalText } from "../../PermissionGrid/approvals.js";
import { MetadataTable } from "../../../components/MetadataTable.js";
import { DefinitionLabel } from "../../components/DefinitionLabel.js";
import { useDetailStyles } from "../DetailsPanel.styles.js";

/** 一张 definition 详情卡。每条显示自己的 GUID 和官方文案及独立的审批状态。 */
export function DefinitionDetails({
  definition,
}: {
  definition: PermissionDefinition;
}): React.ReactElement {
  const styles = useDetailStyles();
  const fields = [
    {
      label: "GUID",
      value: definition.id,
    },
    { label: "Description", value: definition.title },
    { label: "Consent message", value: definition.description },
    {
      label: "Admin consent required",
      value: definition.adminConsentRequired
        ? "Yes (Required)"
        : "No (Not required)",
    },
    { label: "Enabled", value: definition.isEnabled ? "Yes" : "No (disabled)" },
    ...approvalFields.map(({ key, label }) => ({
      label,
      value: approvalText(definition[key]),
    })),
  ];
  return (
    <Card
      role="region"
      className={styles.section}
      aria-label={`${definition.permissionType} ${definition.id}`}
    >
      <DefinitionLabel definition={definition} />
      <MetadataTable label="Definition fields" fields={fields} centered />
    </Card>
  );
}
