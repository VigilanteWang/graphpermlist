/** Home 页面组装层的局部布局样式。 */
import { makeStyles } from "@fluentui/react-components";

/** Home 的区块间距。API 卡片和目录介绍之间留出额外空间。 */
export const useHomeStyles = makeStyles({
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: "32px",
    minWidth: "0",
  },
  heading: { margin: "0", outlineOffset: "4px" },
  about: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    minWidth: "0",
    marginTop: "24px",
  },
  aboutDescription: { margin: "0" },
});
