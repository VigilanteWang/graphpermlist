/** family 页头，显示当前标题、返回入口、说明、统计和批量操作。 */
import * as React from "react";
import { Body1, Button, mergeClasses } from "@fluentui/react-components";
import { ArrowLeftRegular } from "@fluentui/react-icons";
import { useFamilyHeaderStyles } from "./FamilyHeader.styles.js";

/** 页头使用浏览区已准备的内容和操作。只有从 category 进入时才提供返回操作。 */
interface FamilyHeaderProps {
  heading: React.ReactNode;
  description?: string;
  onBack?: () => void;
  counts?: React.ReactNode;
  actions?: React.ReactNode;
}

/** family 浏览区的页头。宽窄布局共用同一组节点，宽度变化时保留焦点。 */
export function FamilyHeader({
  heading,
  description,
  onBack,
  counts,
  actions,
}: FamilyHeaderProps): React.ReactElement {
  const styles = useFamilyHeaderStyles();
  const hasControls = Boolean(counts || actions);
  return (
    <header
      className={mergeClasses(
        styles.header,
        hasControls && styles.withControls,
      )}
    >
      <div className={styles.title}>
        {onBack && (
          <Button
            className={styles.back}
            size="small"
            icon={<ArrowLeftRegular />}
            aria-label="Back to categories"
            title="Back to categories"
            onClick={onBack}
          />
        )}
        {heading}
      </div>
      {description && (
        <Body1
          className={mergeClasses(
            styles.description,
            onBack && styles.withBack,
          )}
        >
          {description}
        </Body1>
      )}
      {hasControls && (
        <div className={styles.controls}>
          {counts && <div className={styles.counts}>{counts}</div>}
          {actions && (
            <div
              className={styles.actions}
              role="group"
              aria-label="Family controls"
            >
              {actions}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
