import { useEffect } from "react";

import type { TaskStore } from "../store/taskStore";
import type { TaskSnapshot } from "../store/taskStore.types";
import type { TaskViewController } from "./useTaskView";

const SEARCH_DELAY_MS = 200;

export function useCompletedTasks(
  store: TaskStore,
  { status, completed }: TaskSnapshot,
  { view, filter }: Pick<TaskViewController, "view" | "filter">,
  visible: boolean,
) {
  const active = visible && view === "completed" && status === "ready";
  const tag = filter?.tokens.find(({ kind }) => kind === "tag")?.value;
  const text = filter?.text.trim() || (tag ?? "");

  useEffect(() => {
    if (active && completed === "none") void store.loadCompleted();
  }, [active, completed, store]);

  useEffect(() => {
    if (!active || !text) return;
    const timer = setTimeout(() => void store.searchCompleted(text), SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [active, text, store]);
}
