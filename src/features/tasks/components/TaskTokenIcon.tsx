import { CalendarDays, Hash, Signal } from "lucide-react";

import type { TaskIndex } from "../utils/taskIndex";
import type { TaskToken } from "../utils/taskTokens";
import { TaskListIcon } from "./TaskListIcon";

const ICONS = { tag: Hash, priority: Signal, date: CalendarDays } as const;

export function TaskTokenIcon({ token, index }: { token: TaskToken; index: TaskIndex }) {
  if (token.kind === "list") {
    const list = index.data.lists.get(token.value);
    return list ? <TaskListIcon list={list} className="size-icon-sm" /> : null;
  }

  const Icon = ICONS[token.kind];

  return (
    <Icon
      className="size-icon-sm"
      data-priority={token.kind === "priority" ? token.value : undefined}
      aria-hidden="true"
    />
  );
}
