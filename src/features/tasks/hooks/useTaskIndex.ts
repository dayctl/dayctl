import { useEffect, useState, useSyncExternalStore } from "react";

import { useStableCallback } from "../../../shared/useStableCallback";
import { useToday } from "../../../shared/useToday";
import { useViewerTimeZone } from "../../../shared/viewerTimeZone";
import type { TaskStore } from "../store/taskStore";
import { createTaskIndexReader } from "../utils/taskIndexReader";

export function useTaskIndex(store: TaskStore) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const today = useToday();
  const timeZone = useViewerTimeZone();
  const [read] = useState(createTaskIndexReader);
  const getIndex = useStableCallback(() => read(store.getSnapshot().data, today, timeZone));

  useEffect(() => {
    if (store.getSnapshot().status === "idle") void store.load();
  }, [store]);

  return { snapshot, index: read(snapshot.data, today, timeZone), getIndex };
}
