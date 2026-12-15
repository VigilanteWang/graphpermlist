/** 列表与详情共用的审批字段顺序、标签和三态文案。 */
import { tokens } from "@fluentui/react-components";
import {
  DocumentLockFilled,
  DocumentLockRegular,
  ShieldFilled,
  ShieldRegular,
  PeopleCommunityFilled,
  PeopleCommunityRegular,
} from "@fluentui/react-icons";

/** 单条 definition 的三项审批。需要审批时叠加底色和轮廓，无需审批时由 Regular 继承正文颜色。 */
export const approvalFields = [
  {
    key: "dpApprovalRequired",
    label: "DP Approval",
    filled: DocumentLockFilled,
    regular: DocumentLockRegular,
    fill: tokens.colorPaletteBlueBackground2,
    outline: tokens.colorPaletteBlueBorderActive,
  },
  {
    key: "securityApprovalRequired",
    label: "Security",
    filled: ShieldFilled,
    regular: ShieldRegular,
    fill: tokens.colorPaletteTealBackground2,
    outline: tokens.colorPaletteTealBorderActive,
  },
  {
    key: "ownerApprovalRequired",
    label: "Owner Approval",
    filled: PeopleCommunityFilled,
    regular: PeopleCommunityRegular,
    fill: tokens.colorPaletteLavenderBackground2,
    outline: tokens.colorPaletteLavenderBorderActive,
  },
] as const;

/** 单项审批的展示值。null 表示没有可用信息，其他两项仍按各自的值显示。 */
export function approvalText(required: boolean | null): string {
  return required === null ? "N/A" : required ? "Yes" : "No";
}
