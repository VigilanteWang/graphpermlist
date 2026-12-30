/** category 卡片页和 family 浏览页共用的筛选框，包含搜索输入和其他筛选选项。 */
import * as React from "react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Select,
} from "@fluentui/react-components";
import { ArrowResetRegular } from "@fluentui/react-icons";
import type { PermissionQueryOptions } from "@graph/contracts";
import { useToolbarStyles } from "./CatalogToolbar.styles.js";

/** 筛选框接收的当前筛选条件和更新条件的回调。 */
interface CatalogToolbarProps {
  criteria: PermissionQueryOptions;
  updateSearch: (value: string, confirmed?: boolean) => void;
  startComposition: () => void;
  updateCriteria: (patch: Partial<PermissionQueryOptions>) => void;
}

/** 搜索和筛选控件。单项修改保留其他条件，重置时一次恢复全部筛选，保留当前 resource 和 category。 */
export function CatalogToolbar({
  criteria,
  updateSearch,
  startComposition,
  updateCriteria,
}: CatalogToolbarProps): React.ReactElement {
  const styles = useToolbarStyles();
  const hasFilters = Boolean(
    criteria.q || criteria.permissionType || criteria.showDisabled,
  );
  return (
    <div className={styles.toolbar}>
      <Field label="Search permissions" className={styles.searchField}>
        <Input
          className={styles.search}
          value={criteria.q ?? ""}
          onCompositionStart={startComposition}
          onCompositionEnd={(event) => {
            // 取输入法最终确认的文本，兼容最后一次 change 发生在合成结束之前的浏览器。
            updateSearch(event.currentTarget.value, true);
          }}
          onChange={(_, data) => updateSearch(data.value)}
          placeholder="Search name, GUID or official wording"
        />
      </Field>

      <Field label="Permission type" className={styles.filterField}>
        <Select
          className={styles.filterSelect}
          value={criteria.permissionType ?? ""}
          onChange={(_, data) =>
            updateCriteria({
              permissionType:
                data.value === "Application" || data.value === "Delegated"
                  ? data.value
                  : undefined,
            })
          }
        >
          <option value="">All</option>
          <option>Delegated</option>
          <option>Application</option>
        </Select>
      </Field>
      <Checkbox
        label="Show disabled"
        checked={criteria.showDisabled ?? false}
        onChange={(_, data) =>
          updateCriteria({ showDisabled: data.checked === true })
        }
      />
      <Button
        icon={<ArrowResetRegular />}
        aria-label="Reset filters"
        title="Reset filters"
        disabled={!hasFilters}
        onClick={() =>
          updateCriteria({
            q: "",
            permissionType: undefined,
            showDisabled: false,
          })
        }
      />
    </div>
  );
}
