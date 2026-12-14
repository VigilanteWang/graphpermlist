/** JSON 首页侧栏的快照刷新按钮。更新成功后重新读取目录，失败时保留可浏览的快照。 */
import * as React from "react";
import { Button } from "@fluentui/react-components";
import type { CatalogClient } from "@graph/contracts";

/** 可刷新快照的目录 client，以及刷新成功后重新读取首页的操作。 */
interface SnapshotRefreshProps {
  client: CatalogClient;
  onRefreshed: () => void;
}

/** 当前实例的刷新操作。离开首页或切换 client 时取消下载，忽略迟到的结果。 */
export function SnapshotRefresh({
  client,
  onRefreshed,
}: SnapshotRefreshProps): React.ReactElement {
  const active = React.useRef<AbortController>();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    setPending(false);
    setError("");
    return () => {
      active.current?.abort();
      active.current = undefined;
    };
  }, [client]);

  /** 请求当前发布指针。查询仅在候选快照全部通过校验后重新执行。 */
  async function refresh(): Promise<void> {
    if (active.current || !client.refresh) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError("");
    try {
      await client.refresh(controller.signal);
      if (!controller.signal.aborted) onRefreshed();
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error ? cause.message : "Snapshot refresh failed.",
        );
    } finally {
      if (!controller.signal.aborted) {
        active.current = undefined;
        setPending(false);
      }
    }
  }
  return (
    <div>
      <Button disabledFocusable={pending} onClick={refresh}>
        Refresh snapshot
      </Button>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
