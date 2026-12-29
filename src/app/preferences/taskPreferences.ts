import { TASK_VIEWS } from "../../features/tasks/utils/taskViews";
import { TASK_GROUPINGS, TASK_SORTS } from "../../features/tasks/utils/taskSort";
import type { TaskGrouping, TaskSort } from "../../features/tasks/utils/taskSort";
import type { WorkspaceId } from "../workspace/workspace.types";
import { EVENT_DURATIONS } from "./preferenceOptions";
import type { EventDuration } from "./preferenceOptions";
import { ALL_TASK_SECTIONS, parseSections, TASK_SECTIONS } from "./sidebarSections";
import type { SidebarSectionPreference, TaskSectionId } from "./sidebarSections";

const WORKSPACE_IDS = ["calendar", "tasks"] as const;
const STARTUP_WORKSPACES = [...WORKSPACE_IDS, "last"] as const;
export const DEFAULT_TASK_VIEWS = [
  ...TASK_VIEWS.filter((view) => view !== "completed"),
  "last",
] as const;
export const TASK_LAYOUTS = ["list", "details", "planning"] as const;
const TASK_WIDTHS = ["comfortable", "wide", "full"] as const;
export const TASK_ROW_DETAILS = [
  "schedule",
  "due",
  "estimate",
  "subtasks",
  "tags",
  "list",
] as const;
const TASK_BLOCK_STYLES = ["outline", "filled"] as const;
export const DEFAULT_TASK_LIST = "inbox";

export const TASK_LAYOUT_LABELS = {
  list: "List",
  details: "List and details",
  planning: "List and day plan",
} as const;

export type StartupWorkspace = (typeof STARTUP_WORKSPACES)[number];
export type DefaultTaskView = (typeof DEFAULT_TASK_VIEWS)[number];
export type TaskLayout = (typeof TASK_LAYOUTS)[number];
export type TaskWidth = (typeof TASK_WIDTHS)[number];
export type TaskRowDetail = (typeof TASK_ROW_DETAILS)[number];
export type TaskBlockStyle = (typeof TASK_BLOCK_STYLES)[number];

export interface TaskPreferences {
  startupWorkspace: StartupWorkspace;
  workspaceOrder: readonly WorkspaceId[];
  taskSidebarSections: readonly SidebarSectionPreference<TaskSectionId>[];
  coloredIcons: boolean;
  taskView: DefaultTaskView;
  taskList: string;
  taskLayout: TaskLayout;
  taskWidth: TaskWidth;
  taskGrouping: TaskGrouping;
  taskSort: TaskSort;
  taskRowDetails: readonly TaskRowDetail[];
  taskBlockDuration: EventDuration;
  taskBlockStyle: TaskBlockStyle;
  showTaskBlocks: boolean;
  showTaskDueDates: boolean;
}

export const DEFAULT_TASK_PREFERENCES: TaskPreferences = {
  startupWorkspace: "calendar",
  workspaceOrder: WORKSPACE_IDS,
  taskSidebarSections: ALL_TASK_SECTIONS,
  coloredIcons: true,
  taskView: "today",
  taskList: DEFAULT_TASK_LIST,
  taskLayout: "list",
  taskWidth: "comfortable",
  taskGrouping: "schedule",
  taskSort: "manual",
  taskRowDetails: TASK_ROW_DETAILS,
  taskBlockDuration: 30,
  taskBlockStyle: "outline",
  showTaskBlocks: true,
  showTaskDueDates: true,
};

function pick<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function pickAll<T>(options: readonly T[], value: unknown, fallback: readonly T[]): readonly T[] {
  if (!Array.isArray(value)) return fallback;

  return [...new Set(value as unknown[])].flatMap((entry) =>
    options.filter((option) => option === entry),
  );
}

export function parseTaskPreferences(
  data: Record<string, unknown>,
  defaults: TaskPreferences,
): TaskPreferences {
  const order = pickAll(WORKSPACE_IDS, data.workspaceOrder, defaults.workspaceOrder);

  return {
    startupWorkspace: pick(STARTUP_WORKSPACES, data.startupWorkspace, defaults.startupWorkspace),
    workspaceOrder: [...new Set([...order, ...WORKSPACE_IDS])],
    taskSidebarSections: parseSections(
      TASK_SECTIONS,
      data.taskSidebarSections,
      defaults.taskSidebarSections,
    ),
    coloredIcons: pick([true, false], data.coloredIcons, defaults.coloredIcons),
    taskView: pick(DEFAULT_TASK_VIEWS, data.taskView, defaults.taskView),
    taskList:
      typeof data.taskList === "string" && /^.{1,128}$/.test(data.taskList)
        ? data.taskList
        : defaults.taskList,
    taskLayout: pick(TASK_LAYOUTS, data.taskLayout, defaults.taskLayout),
    taskWidth: pick(TASK_WIDTHS, data.taskWidth, defaults.taskWidth),
    taskGrouping: pick(TASK_GROUPINGS, data.taskGrouping, defaults.taskGrouping),
    taskSort: pick(TASK_SORTS, data.taskSort, defaults.taskSort),
    taskRowDetails: pickAll(TASK_ROW_DETAILS, data.taskRowDetails, defaults.taskRowDetails),
    taskBlockDuration: pick(EVENT_DURATIONS, data.taskBlockDuration, defaults.taskBlockDuration),
    taskBlockStyle: pick(TASK_BLOCK_STYLES, data.taskBlockStyle, defaults.taskBlockStyle),
    showTaskBlocks: pick([true, false], data.showTaskBlocks, defaults.showTaskBlocks),
    showTaskDueDates: pick([true, false], data.showTaskDueDates, defaults.showTaskDueDates),
  };
}
