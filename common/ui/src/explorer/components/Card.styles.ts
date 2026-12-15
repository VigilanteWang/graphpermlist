/** 首页 resource 与 Graph category 操作卡片的响应式排版。 */
import { makeStyles, tokens } from "@fluentui/react-components";

/** 共享卡片网格。首页也保留未占用的列。空间足够时多列并排，容器比 230px 窄时允许单张卡片继续缩小。 */
export const useCardStyles = makeStyles({
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 230px), 1fr))",
    // 两页统一卡高。极窄容器或自定义文案需要更多空间时，各行一起增高，避免裁掉内容。
    gridAutoRows: "minmax(224px, 1fr)",
    gap: "16px",
  },
  card: {
    boxSizing: "border-box",
    width: "100%",
    justifyContent: "flex-start",
    minWidth: "0",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    textAlign: "left",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    padding: "18px",
    gap: "8px",
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  title: {
    margin: "0 0 4px",
    fontSize: "22px",
    lineHeight: "30px",
    color: tokens.colorNeutralForeground1,
  },
  description: {
    fontSize: "15px",
    lineHeight: "22px",
    color: tokens.colorNeutralForeground2,
  },
  counts: {
    fontSize: "13px",
    lineHeight: "18px",
    color: tokens.colorNeutralForeground2,
    "& strong": { fontWeight: tokens.fontWeightBold },
  },
  // 仅底部一行分配计数和图标的空间，标题和说明可使用整张卡片的内容宽度。
  footer: {
    marginTop: "auto",
    display: "flex",
    alignItems: "end",
    justifyContent: "space-between",
    gap: "12px",
  },
  icon: {
    flexShrink: 0,
    width: "40px",
    height: "40px",
    color: tokens.colorNeutralForeground2,
    pointerEvents: "none",
  },
});
