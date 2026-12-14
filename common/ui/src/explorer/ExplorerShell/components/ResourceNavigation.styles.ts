/** resource 主导航的宽窄容器排版。 */
import { makeStyles, tokens } from "@fluentui/react-components";

/** 主导航在宽容器中把状态区放在侧栏底部，窄容器中让状态区横跨两列导航。 */
export const useNavigationStyles = makeStyles({
  nav: {
    display: "flex",
    flexDirection: "column",
    alignSelf: "start",
    position: "sticky",
    top: "0",
    gap: "8px",
    padding: "24px 16px",
    minWidth: "0",
    height: "100%",
    maxHeight: "100dvh",
    boxSizing: "border-box",
    overflowY: "auto",
  },
  viewportNav: {
    position: "static",
    alignSelf: "stretch",
    minHeight: "0",
  },
  navTitle: {
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    marginBottom: "8px",
  },
  narrowNav: {
    position: "static",
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    padding: "12px",
    height: "auto",
    maxHeight: "none",
    overflowY: "visible",
    "& > strong": { gridColumn: "1 / -1" },
  },
  footer: {
    gridColumn: "1 / -1",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "6px",
    marginTop: "auto",
    paddingTop: "16px",
    minWidth: "0",
    overflowWrap: "anywhere",
    color: tokens.colorNeutralForeground2,
  },
});
