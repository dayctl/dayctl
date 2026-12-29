import { useState } from "react";

import {
  EMPTY_TASK_SELECTION,
  getCursor,
  getTargets,
  pickAll,
  placeCursor,
  stepCursor,
  togglePicked,
  toggleVisual,
} from "../utils/taskSelection";

export function useTaskSelection(ids: readonly string[]) {
  const [selection, setSelection] = useState(EMPTY_TASK_SELECTION);
  const targets = getTargets(ids, selection);

  return {
    cursor: getCursor(ids, selection),
    targets,
    visual: selection.visual,
    picked: selection.picked,
    active: selection.visual || selection.picked.size > 0,
    step: (amount: number, extend?: boolean) =>
      setSelection((current) => stepCursor(ids, current, amount, extend)),
    place: (id: string, extend?: boolean) =>
      setSelection((current) =>
        ids.includes(id)
          ? placeCursor(ids, current, id, extend)
          : { ...EMPTY_TASK_SELECTION, cursor: id, anchor: id, index: current.index },
      ),
    toggle: (id: string) => setSelection((current) => togglePicked(ids, current, id)),
    toggleVisual: () => setSelection((current) => toggleVisual(ids, current)),
    pickAll: () => setSelection((current) => pickAll(ids, current)),
    endVisual: () =>
      setSelection((current) => (current.visual ? { ...current, visual: false } : current)),
    clear: () =>
      setSelection((current) => ({ ...current, picked: new Set(), visual: false, anchor: null })),
    reset: () => setSelection(EMPTY_TASK_SELECTION),
  };
}

export type TaskSelectionController = ReturnType<typeof useTaskSelection>;
