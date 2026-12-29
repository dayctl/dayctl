import { DURATION_OPTIONS } from "../../utils/settingsOptions";
import {
  TASK_BLOCK_STYLE_OPTIONS,
  TASK_GROUPING_OPTIONS,
  TASK_LAYOUT_OPTIONS,
  TASK_SORT_OPTIONS,
  TASK_VIEW_OPTIONS,
  TASK_WIDTH_OPTIONS,
} from "../../utils/taskSettingsOptions";
import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

export const TASK_SETTINGS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.taskView, "tasks", "Defaults", "Open tasks in", {
    options: TASK_VIEW_OPTIONS.map(({ label }) => label),
    keywords: ["default view", "startup"],
  }),
  definition(SETTINGS_SEARCH_IDS.taskBlockDuration, "tasks", "Defaults", "Time block length", {
    description: "Used when a task has no estimate.",
    options: DURATION_OPTIONS.map(({ label }) => label),
    keywords: ["duration", "schedule"],
  }),
  definition(SETTINGS_SEARCH_IDS.taskList, "tasks", "Defaults", "New tasks go to", {
    description: "Choose a list from its menu in the sidebar.",
    keywords: ["default list", "inbox"],
  }),
  definition(SETTINGS_SEARCH_IDS.taskLayout, "tasks", "Task list", "Layout", {
    options: TASK_LAYOUT_OPTIONS.map(({ label }) => label),
    keywords: ["inspector", "details", "planning", "split"],
  }),
  definition(SETTINGS_SEARCH_IDS.taskWidth, "tasks", "Task list", "Content width", {
    options: TASK_WIDTH_OPTIONS.map(({ label }) => label),
    keywords: ["wide", "column"],
  }),
  definition(SETTINGS_SEARCH_IDS.taskGrouping, "tasks", "Task list", "Group by", {
    description: "Each view can have its own grouping and order.",
    options: TASK_GROUPING_OPTIONS.map(({ label }) => label),
    keywords: ["sections"],
  }),
  definition(SETTINGS_SEARCH_IDS.taskSort, "tasks", "Task list", "Sort by", {
    options: TASK_SORT_OPTIONS.map(({ label }) => label),
    keywords: ["order"],
  }),
  ...(
    [
      [SETTINGS_SEARCH_IDS.taskDetailSchedule, "Scheduled time"],
      [SETTINGS_SEARCH_IDS.taskDetailDue, "Due date"],
      [SETTINGS_SEARCH_IDS.taskDetailEstimate, "Estimate"],
      [SETTINGS_SEARCH_IDS.taskDetailSubtasks, "Subtask progress"],
      [SETTINGS_SEARCH_IDS.taskDetailTags, "Tags"],
      [SETTINGS_SEARCH_IDS.taskDetailList, "List"],
    ] as const
  ).map(([id, label]) =>
    definition(id, "tasks", "Shown in each row", label, { keywords: ["metadata", "row"] }),
  ),
  definition(SETTINGS_SEARCH_IDS.taskBlockStyle, "tasks", "In the calendar", "Time block style", {
    options: TASK_BLOCK_STYLE_OPTIONS.map(({ label }) => label),
    keywords: ["outline", "filled"],
  }),
  definition(SETTINGS_SEARCH_IDS.showTaskBlocks, "tasks", "In the calendar", "Show time blocks", {
    keywords: ["scheduled tasks"],
  }),
  definition(SETTINGS_SEARCH_IDS.showTaskDueDates, "tasks", "In the calendar", "Show due dates", {
    keywords: ["deadline"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.showSidebarTasks,
    "tasks",
    "In the calendar",
    "Show tasks in the sidebar",
    { keywords: ["unscheduled", "plan"] },
  ),
];
