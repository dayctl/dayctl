import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { monthsCovering } from "../cache/eventRangeCache";
import { createEventRangeStore } from "../cache/eventRangeStore";
import type { EventRangeStore, EventRangeView } from "../cache/eventRangeStore";
import type { EventDateWindow } from "../event.types";
import type { EventRepository } from "../repositories/eventRepository";

export function useEventRanges(
  repository: EventRepository,
  windows: readonly EventDateWindow[],
  timeZone: string,
  enabled: boolean,
): EventRangeView & { store: EventRangeStore } {
  const [store] = useState(() => createEventRangeStore());
  const version = useSyncExternalStore(store.subscribe, store.getVersion);
  const requiredKey = [...new Set(windows.flatMap(monthsCovering))].sort().join(",");
  const required = useMemo(() => requiredKey.split(","), [requiredKey]);
  const prefetchKey = (windows[0] ? monthsCovering(windows[0]) : required).join(",");
  const prefetch = useMemo(() => prefetchKey.split(",").filter(Boolean), [prefetchKey]);

  useEffect(() => {
    if (enabled) store.ensure(repository, required, timeZone, prefetch);
  }, [store, repository, required, prefetch, timeZone, version, enabled]);

  const view = useMemo(
    () => store.view(required),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, required, version],
  );

  return { ...view, store };
}
