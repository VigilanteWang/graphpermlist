/** family Accordion 的宽度约束。 */
import { makeStyles } from "@fluentui/react-components";

/** family 列表的样式。限制折叠项及其子元素的最小宽度，让表格处理自身的溢出。 */
export const useFamilyStyles = makeStyles({
  group: { minWidth: "0", "& > div": { minWidth: "0" } },
});
