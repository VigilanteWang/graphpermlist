/** service category 操作卡片的响应式排版。 */
import { makeStyles, tokens } from "@fluentui/react-components";

/** category 卡片网格。空间足够时多列并排，容器比 230px 窄时允许单张卡片继续缩小。 */
export const useCategoryStyles = makeStyles({
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))",
    gap: "14px",
  },
  card: {
    minWidth: "0",
    display: "flex",
    flexDirection: "column",
    alignItems: "start",
    textAlign: "left",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    padding: "20px",
    gap: "12px",
    minHeight: "170px",
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  // 计数和图标用同一行分配空间。计数可以换行，图标保持在卡片右下角。
  footer: {
    display: "flex",
    alignItems: "end",
    width: "100%",
    marginTop: "auto",
    gap: "8px",
  },
  counts: {
    flexGrow: 1,
    minWidth: "0",
  },
  icon: {
    flexShrink: 0,
    width: "min(32px, 25%)",
    aspectRatio: "1",
    backgroundColor: tokens.colorNeutralForeground2,
    maskPosition: "center",
    maskRepeat: "no-repeat",
    maskSize: "contain",
  },
});
