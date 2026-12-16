/** 目录搜索与筛选控件的响应式样式。 */
import { makeStyles, tokens } from "@fluentui/react-components";

/** 搜索和筛选区的样式。筛选项占满一行后可以换到下一行。 */
export const useToolbarStyles = makeStyles({
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "end",
    gap: "12px",
    paddingBottom: "20px",
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    marginBottom: "24px",
  },
  // 搜索框优先利用空余宽度，放不下的控件按原顺序换行。
  searchField: { flex: "2 1 260px", minWidth: "0" },
  filterField: { flex: "1 1 148px", minWidth: "0" },
  filterSelect: {
    width: "100%",
    minWidth: "0",
    "& select": { width: "100%", minWidth: "0" },
  },
  search: { width: "100%", minWidth: "0", boxSizing: "border-box" },
});
