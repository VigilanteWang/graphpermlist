/** SharePoint 宿主的桌面导航偏好适配器，按当前用户和 Web Part 实例隔离浏览器存储。 */

/** 为已识别的用户构造版本化偏好键。摘要减少登录名的明文暴露，仅用于区分偏好。 */
export async function makeNavPreferenceKey(
  loginName: string | undefined,
  instanceId: string | undefined,
  anonymous: boolean,
): Promise<string | undefined> {
  const login = loginName?.trim();
  const instance = instanceId?.trim();
  if (anonymous || !login || !instance) return undefined;

  try {
    // 纳入实例 ID 后，同一登录名在不同实例中生成的用户摘要也不同。
    const input = new TextEncoder().encode(
      JSON.stringify(["graphpermlist", "nav-v1", instance, login]),
    );
    const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
    const userKey = Array.from(new Uint8Array(digest), (byte) =>
      ("0" + byte.toString(16)).slice(-2),
    ).join("");
    return `graphpermlist:v1:navCollapsed:${userKey}:${instance}`;
  } catch {
    return undefined;
  }
}

/** 读取桌面导航初值。仅字符串 true 表示收起，缺失记录、无效值和存储异常都默认展开。 */
export function readNavCollapsed(key: string | undefined): boolean {
  if (!key) return false;
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

/** 保存用户主动选择的导航状态。存储不可用时，当前页面上的选择仍由 React 保持。 */
export function writeNavCollapsed(
  key: string | undefined,
  collapsed: boolean,
): void {
  if (!key) return;
  try {
    window.localStorage.setItem(key, String(collapsed));
  } catch {
    // 浏览器可能禁用存储或已用尽配额，共享 UI 的当前状态不受影响。
  }
}
