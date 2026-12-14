/** 列表与详情共用的审批字段顺序、标签和三态文案。 */
import {
  DocumentLockColor,
  DocumentLockRegular,
  ShieldColor,
  ShieldRegular,
  PeopleCommunityColor,
  PeopleCommunityRegular,
} from "@fluentui/react-icons";

/** 单条 definition 的三项审批。彩色图标代表需要审批，线框图标代表无需审批。 */
export const approvalFields = [
  {
    key: "dpApprovalRequired",
    label: "DP Approval",
    color: DocumentLockColor,
    regular: DocumentLockRegular,
  },
  {
    key: "securityApprovalRequired",
    label: "Security",
    color: ShieldColor,
    regular: ShieldRegular,
  },
  {
    key: "ownerApprovalRequired",
    label: "Owner Approval",
    color: PeopleCommunityColor,
    regular: PeopleCommunityRegular,
  },
] as const;

/** 单项审批的展示值。null 表示没有可用信息，其他两项仍按各自的值显示。 */
export function approvalText(required: boolean | null): string {
  return required === null ? "N/A" : required ? "Yes" : "No";
}
