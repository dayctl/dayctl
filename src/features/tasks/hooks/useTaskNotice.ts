import { useCallback, useEffect, useState } from "react";

import type { TaskNotice } from "../utils/taskActions";

const NOTICE_MS = 4_000;
const UNDO_MS = 10_000;

export function useTaskNotice() {
  const [notice, setNotice] = useState<TaskNotice | null>(null);
  const dismiss = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismiss, notice.undo ? UNDO_MS : NOTICE_MS);

    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  return { notice, show: setNotice, dismiss };
}
