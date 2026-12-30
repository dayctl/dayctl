import { useCallback, useRef, useState } from "react";

import type { TaskLayout } from "../../../app/preferences/taskPreferences";
import { clampPanelWidth } from "../../../design-system/components/resizeLimits";
import { readStoredValue, writeStoredValue } from "../../../shared/storedValue";
import { useMediaQuery } from "../../../shared/useMediaQuery";

const STORAGE_KEY = "dayctl.tasks.inspector.v1";

export const INSPECTOR_WIDTH = { default: 320, min: 280, max: 480, step: 16 } as const;
export const PLANNER_WIDTH = { default: 360, min: 300, max: 640, step: 16 } as const;

function load() {
  const stored = readStoredValue(STORAGE_KEY) as {
    width?: unknown;
    plannerWidth?: unknown;
  } | null;

  return {
    width: clampPanelWidth(stored?.width, INSPECTOR_WIDTH),
    plannerWidth: clampPanelWidth(stored?.plannerWidth, PLANNER_WIDTH),
  };
}

export function useTaskInspector(layout: TaskLayout) {
  const wide = useMediaQuery("(width >= 1100px) and (height > 500px)");
  const [panel, setPanel] = useState(load);
  const [pane, setPane] = useState({ layout, open: layout === "details" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const focusPending = useRef(false);
  const takeFocusRequest = useCallback(() => {
    const pending = focusPending.current;
    focusPending.current = false;
    return pending;
  }, []);

  if (pane.layout !== layout) setPane({ layout, open: layout === "details" });

  function change(next: Partial<typeof panel>) {
    const updated = { ...panel, ...next };
    setPanel(updated);
    writeStoredValue(STORAGE_KEY, updated);
  }

  function setOpen(open: boolean) {
    if (wide) setPane({ layout, open });
    else setSheetOpen(open);
  }

  return {
    wide,
    open: wide ? pane.open : sheetOpen,
    width: panel.width,
    plannerWidth: panel.plannerWidth,
    focusRequest,
    takeFocusRequest,
    setOpen,
    setWidth: (width: number) => change({ width: clampPanelWidth(width, INSPECTOR_WIDTH) }),
    setPlannerWidth: (width: number) =>
      change({ plannerWidth: clampPanelWidth(width, PLANNER_WIDTH) }),
    show: () => {
      setOpen(true);
      focusPending.current = true;
      setFocusRequest((request) => request + 1);
    },
  };
}
