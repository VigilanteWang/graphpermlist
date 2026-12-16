/** 列表与详情共用的审批字段顺序、标签和三态文案。 */
import {
  DocumentLockFilled,
  DocumentLockRegular,
  ShieldFilled,
  ShieldRegular,
  PeopleCommunityFilled,
  PeopleCommunityRegular,
} from "@fluentui/react-icons";

/** 单条 definition 的三项审批。需要审批时按 H05「蓝调时刻」叠加底色和轮廓，无需审批时由 Regular 继承正文颜色。 */
export const approvalFields = [
  {
    key: "dpApprovalRequired",
    label: "DP Approval",
    filled: DocumentLockFilled,
    regular: DocumentLockRegular,
    fill: "#1267FF",
    outline: "#2C136F",
  },
  {
    key: "securityApprovalRequired",
    label: "Security",
    filled: ShieldFilled,
    regular: ShieldRegular,
    fill: "#00DBF8",
    outline: "#6219C1",
  },
  {
    key: "ownerApprovalRequired",
    label: "Owner Approval",
    filled: PeopleCommunityFilled,
    regular: PeopleCommunityRegular,
    fill: "#A958FF",
    outline: "#361EA7",
  },
] as const;

/** 单项审批的展示值。null 表示没有可用信息，其他两项仍按各自的值显示。 */
export function approvalText(required: boolean | null): string {
  return required === null ? "N/A" : required ? "Yes" : "No";
}
