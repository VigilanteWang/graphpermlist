/** permission 表格的局部滚动、单元格与 definition 排版样式。 */
import { makeStyles, tokens } from "@fluentui/react-components";

/** permission 表格的样式。单元格允许长文本换行，表格仍放不下时只在表格区域横向滚动。 */
export const useGridStyles = makeStyles({
  scroll: { overflowX: "auto", width: "100%", minWidth: "0" },
  grid: { minWidth: "740px" },
  // 表头和数据行共用列宽，短字段固定宽度，长文案优先使用剩余空间。
  row: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1.35fr 128px 132px",
    alignItems: "stretch",
  },
  cell: {
    minWidth: "0",
    alignItems: "stretch",
    overflowWrap: "anywhere",
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
  },
  // 每列按同一行高等分给各条 definition，标签从各自分区的顶部开始。
  stack: {
    display: "grid",
    gridAutoRows: "1fr",
    width: "100%",
    gap: tokens.spacingVerticalS,
    minWidth: "0",
  },
  definition: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
  },
  approvals: { display: "flex", gap: tokens.spacingHorizontalXS },
  approval: {
    display: "inline-grid",
    alignItems: "center",
    justifyContent: "center",
    width: "32px",
    height: "28px",
  },
  // 两层 SVG 共用一个网格位置，后绘制的 Regular 轮廓覆盖 Filled 底色。
  approvalIcon: { gridArea: "1 / 1" },
  name: {
    alignSelf: "center",
    paddingInline: "0",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    textAlign: "left",
    justifyContent: "flex-start",
    height: "auto",
  },
});
