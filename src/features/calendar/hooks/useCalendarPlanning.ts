import { useEffect } from "react";

import type { CommandRegistry } from "../../../app/commands/command.types";
import { useKeymap } from "../../../app/keyboard/useKeymap";
import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import type { WorkspaceKeyboard } from "../../../app/workspace/workspace.types";
import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import { createTaskItemId } from "../../events/utils/taskItem";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { createPlannedItem } from "../../tasks/utils/taskCalendarItems";
import { formatLongDay } from "../../tasks/utils/taskDates";
import { TASK_ESTIMATE } from "../../tasks/utils/taskValidation";
import { getTimePointOffset } from "../utils/calendarSelection";
import { createPlanningCommands, getPlanningActivity } from "../utils/calendarPlanningCommands";
import type { useCalendarInteractionState } from "./useCalendarInteractionState";
import type { useCalendarNavigation } from "./useCalendarNavigation";

const STEP = 15;

interface CalendarPlanningOptions {
  tasks: TasksController;
  navigation: ReturnType<typeof useCalendarNavigation>;
  interaction: ReturnType<typeof useCalendarInteractionState>;
  shell: WorkspaceShell;
}

export function useCalendarPlanning({
  tasks,
  navigation: { selectedDate, selectVisibleDate, view },
  interaction: { cursor, visual, selection, focus },
  shell,
}: CalendarPlanningOptions) {
  const { plan, setPlan, actions, notice, index } = tasks;
  const { active, openWorkspace } = shell;
  const keymap = useKeymap();
  const { setMinute } = cursor;
  const task = index.data.tasks.get(plan?.taskId ?? "");
  const block = index.data.blocks.get(plan?.blockId ?? "");
  const start = plan?.start;
  const planning = plan !== null;

  useEffect(() => {
    if (!planning) return;
    if (start) {
      selectVisibleDate(calendarDateToLocalDate(start.date));
      setMinute(start.minute);
    }
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [planning, start, selectVisibleDate, setMinute]);

  useEffect(() => {
    if (active !== "calendar") setPlan(null);
  }, [active, setPlan]);

  const place =
    selection?.kind === "timed"
      ? { ...selection.start, duration: getTimePointOffset(selection.start, selection.end) }
      : { date: getDateKey(selectedDate), minute: cursor.minute, duration: plan?.minutes ?? 0 };

  function finish(title: string) {
    visual.clear();
    setPlan(null);
    notice.show({ title, undo: true });
  }

  function placeAt(date: string, minute: number | undefined, duration = plan?.minutes ?? 0) {
    if (!task) return;

    if (block) {
      const from = plan?.start?.minute ?? 0;
      const begin = minute ?? from;
      actions.setBlockTimes(block, date, begin, (begin + duration) % 1440);
      return finish("Time block moved");
    }
    if (minute === undefined) {
      actions.schedule([task.id], date);
      return finish(`Scheduled for ${formatLongDay(date)}`);
    }

    const added = actions.addBlock(task.id, { date, minute, duration });
    if (!added) return;
    focus.select(createTaskItemId("block", added.id));
    finish("Task scheduled");
  }

  function cancel() {
    if (visual.mode) return visual.clear();
    setPlan(null);
    if (plan) openWorkspace(plan.from);
  }

  const confirm = () =>
    placeAt(place.date, view === "month" ? undefined : place.minute, place.duration);
  const resize = (steps: number) =>
    setPlan(
      (current) =>
        current && {
          ...current,
          minutes: Math.min(Math.max(current.minutes + steps * STEP, STEP), TASK_ESTIMATE.max),
        },
    );
  const commands: CommandRegistry = task ? createPlanningCommands({ confirm, cancel, resize }) : {};
  const activity: WorkspaceKeyboard["activity"] = task
    ? getPlanningActivity(keymap, view !== "month")
    : undefined;

  return {
    active: task !== undefined,
    title: task?.title ?? "",
    preview: task && view !== "month" ? createPlannedItem(task, place) : null,
    movingId: block ? createTaskItemId("block", block.id) : null,
    commands,
    activity,
    confirm,
    cancel,
    placeAt,
  };
}

export type CalendarPlanning = ReturnType<typeof useCalendarPlanning>;
