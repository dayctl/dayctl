import type { TaskCommandId } from "../commands/taskCommand.types";
import type { KeyBinding, KeyboardMode } from "./keyboardEngine";

interface TaskBinding extends KeyBinding<TaskCommandId> {
  standard: readonly string[];
}

const NORMAL: readonly KeyboardMode[] = ["normal"];
const ANY: readonly KeyboardMode[] = ["normal", "visual"];

function group(name: string, modes: readonly KeyboardMode[]) {
  return (
    vim: string,
    standard: string,
    command: TaskCommandId,
    description: string,
    options: Partial<TaskBinding> = {},
  ): TaskBinding => ({
    keys: vim.length > 0 ? vim.split(" ") : [],
    standard: standard ? standard.split(" ") : [],
    modes,
    command,
    group: name,
    description,
    ...options,
  });
}

const move = group("Task list", ANY);
const show = group("Task views", NORMAL);
const change = group("Tasks", ANY);
const single = group("Tasks", NORMAL);
const MOTION = { countable: true, repeatable: true, hint: true } as const;
const STEP = { countable: true, repeatable: true } as const;
const REPEAT = { repeatable: true } as const;

export const TASK_BINDINGS: readonly TaskBinding[] = [
  move("j", "ArrowDown", "tasks.next", "Next task", MOTION),
  move("k", "ArrowUp", "tasks.previous", "Previous task", MOTION),
  move("g g", "Home", "tasks.first", "First task"),
  move("G", "End", "tasks.last", "Last task"),
  move("l", "ArrowRight", "tasks.expand", "Show subtasks"),
  move("h", "ArrowLeft", "tasks.collapse", "Hide subtasks"),
  move("v", "", "tasks.visual", "Select tasks", { hint: true }),
  move("V", "Mod+a", "tasks.selectAll", "Select all tasks"),
  move("", "Shift+ArrowDown", "tasks.extendNext", "Extend the selection down", REPEAT),
  move("", "Shift+ArrowUp", "tasks.extendPrevious", "Extend the selection up", REPEAT),
  move("f", "Mod+f", "tasks.filter", "Filter this view"),
  show("o o", "", "tasks.sort", "Sort this view"),
  show("o g", "", "tasks.group", "Group this view"),
  show("o l", "", "tasks.layout", "Change the layout"),
  show("g /", "", "tasks.searchTags", "Search tags"),
  show("]", "PageDown", "tasks.nextView", "Next view or list", STEP),
  show("[", "PageUp", "tasks.previousView", "Previous view or list", STEP),
  show("g i", "Mod+Alt+1", "tasks.view.inbox", "Inbox"),
  show("g t", "Mod+Alt+2", "tasks.view.today", "Today"),
  show("g u", "Mod+Alt+3", "tasks.view.upcoming", "Upcoming"),
  show("g a", "Mod+Alt+4", "tasks.view.anytime", "Anytime"),
  show("g s", "Mod+Alt+5", "tasks.view.someday", "Someday"),
  show("g c", "Mod+Alt+6", "tasks.view.completed", "Completed"),
  single("a", "Mod+n", "task.create", "New task", { hint: true }),
  single("A", "Mod+Shift+Enter", "task.createSubtask", "New subtask"),
  single("Enter", "Enter", "task.open", "Open task details"),
  single("e", "Mod+e", "task.edit", "Edit the title", { hint: true }),
  single("i", "Mod+i", "tasks.inspector", "Toggle task details"),
  change("Space", "Space", "task.toggle", "Complete or reopen", { hint: true }),
  change("x", "Delete Backspace", "task.delete", "Delete", { hint: true }),
  change("y y", "Mod+d", "task.duplicate", "Duplicate"),
  change("m", "Mod+Shift+l", "task.move", "Move to a list"),
  change("K", "Alt+ArrowUp", "task.moveUp", "Move up", REPEAT),
  change("J", "Alt+ArrowDown", "task.moveDown", "Move down", REPEAT),
  change("p 0", "0", "task.priority.none", "No priority"),
  change("p 1", "1", "task.priority.low", "Low priority"),
  change("p 2", "2", "task.priority.medium", "Medium priority"),
  change("p 3", "3", "task.priority.high", "High priority"),
  change("d", "Mod+Shift+d", "task.due", "Set the due date"),
  change("s", "Mod+Shift+s", "task.schedule", "Schedule for a date or time", { hint: true }),
  single("P", "Mod+Shift+p", "task.plan", "Place with the calendar cursor"),
  change("t", "Mod+t", "task.scheduleToday", "Schedule for today"),
  change("S", "Mod+Shift+o", "task.someday", "Move to Someday"),
  change("T", "Mod+Shift+t", "task.tag", "Add or remove a tag"),
  change("u", "Mod+z", "task.undo", "Undo the last task change"),
];

const calendar = group("Events", ANY);

export const CALENDAR_TASK_BINDINGS: readonly TaskBinding[] = [
  calendar("s", "Mod+Shift+s", "task.place", "Place a task at the cursor"),
  calendar("J", "Alt+ArrowDown", "task.lengthen", "Lengthen the task being placed", STEP),
  calendar("K", "Alt+ArrowUp", "task.shorten", "Shorten the task being placed", STEP),
  calendar("g t", "Mod+Shift+t", "tasks.sidebar", "Go to tasks in the sidebar"),
];
