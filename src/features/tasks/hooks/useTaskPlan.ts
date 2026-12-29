import { useState } from "react";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import type { WorkspaceId } from "../../../app/workspace/workspace.types";
import { getDateKey } from "../../../shared/calendarDate";
import { useStableCallback } from "../../../shared/useStableCallback";
import { getNextPlace } from "../utils/taskDefaults";
import type { TaskIndex } from "../utils/taskIndex";

interface TaskPlan {
  taskId: string;
  blockId: string | null;
  minutes: number;
  start: { date: string; minute: number } | null;
  from: WorkspaceId;
}

export function useTaskPlan(index: TaskIndex, shell: WorkspaceShell) {
  const { taskBlockDuration } = usePreferences().preferences;
  const [plan, setPlan] = useState<TaskPlan | null>(null);
  const from = shell.active;

  const startPlan = useStableCallback((taskId: string, blockId: string | null = null) => {
    const task = index.data.tasks.get(taskId);
    const block = index.data.blocks.get(blockId ?? "");
    if (!task || task.completedAt) return;

    const next = getNextPlace(task, index.today, taskBlockDuration);
    const begin = block && new Date(block.startsAt);
    setPlan({
      taskId,
      blockId,
      from,
      minutes:
        block && begin ? (Date.parse(block.endsAt) - begin.getTime()) / 60_000 : next.duration,
      start: begin
        ? { date: getDateKey(begin), minute: begin.getHours() * 60 + begin.getMinutes() }
        : from === "tasks"
          ? next
          : null,
    });
    shell.openWorkspace("calendar");
  });

  return { plan: plan && index.data.tasks.has(plan.taskId) ? plan : null, setPlan, startPlan };
}
