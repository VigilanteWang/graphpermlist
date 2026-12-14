/** 校验快照中的普通 permission definition 及对应的 appRole 或 scope。 */
import {
  CATEGORY,
  UUID,
  expect,
  label,
  officialText,
  pattern,
  record,
} from "./validation-common.js";

const RAW_UUID = new RegExp(UUID.source, "i");
const APPROVAL_FIELDS = [
  "dpApprovalRequired",
  "securityApprovalRequired",
  "ownerApprovalRequired",
];
const DEFINITION_FIELDS = [
  "id",
  "isEnabled",
  "title",
  "description",
  "permissionType",
  "adminConsentRequired",
  ...APPROVAL_FIELDS,
];
const RAW_FIELDS = ["id", "value", "isEnabled"];

/** 核对一条普通 definition 的导航和字段。同一 value 共用导航位置，界面文案和 consent 规则必须与原始字段对应。 */
export function validateDefinition(
  value: unknown,
  families: ReadonlyMap<string, Set<string>>,
  identities: Set<string>,
  locations: Map<string, string>,
): void {
  const entry = record(value, [
    "value",
    "category",
    "family",
    "definition",
    "rawDefinition",
  ]);
  const permissionValue = label(entry.value);
  const category = pattern(entry.category, CATEGORY);
  const family = label(entry.family);
  expect(
    families.get(category)?.has(family),
    "Permission references an unknown category or family.",
  );
  const location = JSON.stringify([category, family]);
  expect(
    (locations.get(permissionValue) ?? location) === location,
    "A permission value must have one category and family.",
  );
  locations.set(permissionValue, location);

  // Application 的原始字段来自 appRole，Delegated 来自 scope。识别类型后分别检查它们的字段。
  const permissionType =
    entry.definition &&
    typeof entry.definition === "object" &&
    "permissionType" in entry.definition
      ? entry.definition.permissionType
      : undefined;
  expect(
    permissionType === "Application" || permissionType === "Delegated",
    "Invalid ordinary permission type.",
  );
  const delegated = permissionType === "Delegated";
  const definition = record(
    entry.definition,
    delegated
      ? [
          ...DEFINITION_FIELDS,
          "consentType",
          "userConsentTitle",
          "userConsentDescription",
        ]
      : DEFINITION_FIELDS,
  );
  expect(
    APPROVAL_FIELDS.every(
      (field) =>
        definition[field] === null || typeof definition[field] === "boolean",
    ),
    "Invalid permission approval field.",
  );
  const raw = record(
    entry.rawDefinition,
    delegated
      ? [
          ...RAW_FIELDS,
          "type",
          "adminConsentDisplayName",
          "adminConsentDescription",
          "userConsentDisplayName",
          "userConsentDescription",
        ]
      : [
          ...RAW_FIELDS,
          "allowedMemberTypes",
          "origin",
          "displayName",
          "description",
        ],
  );
  const id = pattern(definition.id, UUID);
  expect(
    pattern(raw.id, RAW_UUID).toLowerCase() === id &&
      raw.value === permissionValue &&
      typeof definition.isEnabled === "boolean" &&
      raw.isEnabled === definition.isEnabled,
    "Original and normalized permission fields disagree.",
  );
  const identity = `${permissionType}/${id}`;
  expect(
    !identities.has(identity),
    "Duplicate permission definition identity.",
  );
  identities.add(identity);

  if (delegated) {
    expect(
      (raw.type === "Admin" || raw.type === "User") &&
        definition.consentType === raw.type &&
        definition.adminConsentRequired === (raw.type === "Admin") &&
        definition.title === officialText(raw.adminConsentDisplayName) &&
        definition.description === officialText(raw.adminConsentDescription) &&
        definition.userConsentTitle ===
          officialText(raw.userConsentDisplayName) &&
        definition.userConsentDescription ===
          officialText(raw.userConsentDescription),
      "Original and normalized Delegated fields disagree.",
    );
  } else {
    // Application definition 必须允许分配给应用，并保留源文件中的成员类型列表。
    const members: readonly unknown[] | undefined = Array.isArray(
      raw.allowedMemberTypes,
    )
      ? raw.allowedMemberTypes
      : undefined;
    expect(
      members &&
        members.includes("Application") &&
        members.every(
          (member) => member === "User" || member === "Application",
        ) &&
        (raw.origin === "Application" || raw.origin === "ServicePrincipal") &&
        definition.adminConsentRequired === true &&
        definition.title === officialText(raw.displayName) &&
        definition.description === officialText(raw.description),
      "Original and normalized Application fields disagree.",
    );
  }
}
