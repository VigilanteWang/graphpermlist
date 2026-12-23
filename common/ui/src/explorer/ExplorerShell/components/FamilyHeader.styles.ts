/** family 页头随正文容器宽度调整各项位置的局部样式。 */
import { makeStyles, tokens } from "@fluentui/react-components";

/** B 布局使用 catalog-body 的内容宽度作为断点。 */
const wide = "@container (min-width: 720px)";

/** 窄正文采用纵向布局，宽正文把统计和批量操作移到标题同行。 */
export const useFamilyHeaderStyles = makeStyles({
  header: {
    display: "grid",
    gap: "12px",
    gridTemplateColumns: "minmax(0, 1fr)",
    minWidth: "0",
    [wide]: { gap: "8px" },
  },
  withControls: {
    [wide]: {
      alignItems: "center",
      // 限制超长标题可占的宽度，让统计和按钮仍有空间。
      gridTemplateColumns: "fit-content(50%) minmax(0, 1fr) auto",
      columnGap: "0",
    },
  },
  title: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    minWidth: "0",
    "& > h1": { minWidth: "0", overflowWrap: "anywhere" },
    [wide]: { gridColumn: "1", gridRow: "1" },
  },
  back: {
    flexShrink: 0,
    minWidth: "24px",
    width: "24px",
    height: "24px",
  },
  description: {
    minWidth: "0",
    overflowWrap: "anywhere",
    [wide]: { gridColumn: "1 / -1", gridRow: "2" },
  },
  withBack: {
    // 24px 返回按钮加 12px 间隔，使 B 布局的说明与标题对齐。
    [wide]: { paddingInlineStart: "36px" },
  },
  controls: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    minWidth: "0",
    gap: "12px",
    // B 布局保留 status 和实际按钮组，只有布局容器退出盒模型。
    [wide]: { display: "contents" },
  },
  counts: {
    minWidth: "0",
    color: tokens.colorNeutralForeground2,
    overflowWrap: "anywhere",
    [wide]: {
      gridColumn: "2",
      gridRow: "1",
      marginInlineStart: "12px",
      borderInlineStartWidth: "1px",
      borderInlineStartStyle: "solid",
      borderInlineStartColor: tokens.colorNeutralStroke2,
      paddingInlineStart: "12px",
    },
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    minWidth: "0",
    [wide]: {
      gridColumn: "3",
      gridRow: "1",
      marginInlineStart: "12px",
      justifySelf: "end",
    },
  },
});
