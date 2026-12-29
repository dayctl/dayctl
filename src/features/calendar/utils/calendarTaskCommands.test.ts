import { expect, it, vi } from "vitest";

import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { makeBlock, makeIndex, makeTask } from "../../tasks/tasks.testSupport";
import { getTaskCalendarItems } from "../../tasks/utils/taskCalendarItems";
import { createEventCommands } from "./calendarEventCommands";
import { createTaskItemCommands } from "./calendarTaskCommands";

function setup(kind: "block" | "due") {
  const task = makeTask({ dueDate: "2027-01-14" });
  const [item] = getTaskCalendarItems(
    makeIndex({ tasks: [task], blocks: [makeBlock(task, new Date(2027, 0, 14, 9))] }),
    {
      startDate: "2027-01-14",
      endDate: "2027-01-15",
      blocks: kind === "block",
      dueDates: kind === "due",
    },
  );
  const overlay = {
    state: { mode: "closed" },
    show: vi.fn(),
    create: vi.fn(),
    edit: vi.fn(),
    dismiss: vi.fn(),
    confirmDelete: vi.fn(),
    requestDelete: vi.fn(),
  };
  const copy = vi.fn();
  const reschedule = { reschedule: vi.fn(), scopePrompt: null, canUndo: false };
  const actions = { removeBlock: vi.fn(), edit: vi.fn() };
  const tasks = { actions, startPlan: vi.fn(), toggle: vi.fn(), requestDelete: vi.fn() };
  const registry = {
    ...createEventCommands({
      overlay: overlay as unknown as EventOverlayController,
      selectedEvent: item,
      writableCalendarIds: new Set(["local"]),
      selectedDate: new Date(2027, 0, 14),
      minute: 540,
      duration: 60,
      pastedDraft: null,
      busy: false,
      copy,
      reschedule: reschedule as unknown as Parameters<typeof createEventCommands>[0]["reschedule"],
      focus: {} as Parameters<typeof createEventCommands>[0]["focus"],
      openEventHints: () => false,
      eventHintsEnabled: false,
      calendars: [],
      dates: { today: new Date(2027, 0, 14), format: "DD.MM.YYYY", timeFormat: "24h" },
      onReveal: vi.fn(),
    }),
    ...createTaskItemCommands(item, tasks as unknown as TasksController, true),
  };

  return { task, item, overlay, copy, reschedule, actions, registry };
}

it.each(["block", "due"] as const)("never treats a task %s as an event", (kind) => {
  const { task, item, overlay, copy, reschedule, actions, registry } = setup(kind);
  const { "event.create": create, ...others } = registry;
  expect(create?.enabled).toBe(true);

  Object.values(others)
    .filter((command) => command?.enabled)
    .forEach((command) => {
      const resolved = command?.resolve?.("15.01.2027");
      command?.execute(1, resolved?.ok ? resolved.value : undefined);
    });

  expect(copy).not.toHaveBeenCalled();
  expect(overlay.create).not.toHaveBeenCalled();
  expect(overlay.edit).not.toHaveBeenCalled();
  expect(overlay.confirmDelete).not.toHaveBeenCalled();
  expect(overlay.requestDelete).not.toHaveBeenCalled();
  expect(overlay.show.mock.calls.every(([id, , mode]) => id === item.id && mode !== "edit")).toBe(
    true,
  );
  expect(reschedule.reschedule).toHaveBeenCalledOnce();
  expect(reschedule.reschedule.mock.calls[0][0]).toBe(item);
  if (kind === "block") expect(actions.removeBlock).toHaveBeenCalledOnce();
  else expect(actions.edit).toHaveBeenCalledWith([task.id], { dueDate: null }, "Due date");
});
