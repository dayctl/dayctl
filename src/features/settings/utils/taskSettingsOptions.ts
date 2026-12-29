import {
  DEFAULT_TASK_VIEWS,
  TASK_LAYOUT_LABELS,
  TASK_LAYOUTS,
} from "../../../app/preferences/taskPreferences";
import type {
  DefaultTaskView,
  StartupWorkspace,
  TaskBlockStyle,
  TaskLayout,
  TaskRowDetail,
  TaskWidth,
} from "../../../app/preferences/taskPreferences";
import type { SettingsSearchId } from "../search/settingsSearchIds";
import {
  TASK_GROUPING_LABELS,
  TASK_GROUPINGS,
  TASK_SORT_LABELS,
  TASK_SORTS,
} from "../../tasks/utils/taskSort";
import type { TaskGrouping, TaskSort } from "../../tasks/utils/taskSort";
import { SETTINGS_SEARCH_IDS } from "../search/settingsSearchIds";
import type { SelectItem } from "../../../design-system/components";
import { TASK_VIEW_LABELS } from "../../tasks/utils/taskViews";

export const STARTUP_WORKSPACE_OPTIONS: SelectItem<StartupWorkspace>[] = [
  { value: "calendar", label: "Calendar" },
  { value: "tasks", label: "Tasks" },
  { value: "last", label: "Last used" },
];

export const TASK_VIEW_OPTIONS: SelectItem<DefaultTaskView>[] = DEFAULT_TASK_VIEWS.map((view) => ({
  value: view,
  label: view === "last" ? "Last used" : TASK_VIEW_LABELS[view],
}));

export const TASK_LAYOUT_OPTIONS: SelectItem<TaskLayout>[] = TASK_LAYOUTS.map((value) => ({
  value,
  label: TASK_LAYOUT_LABELS[value],
}));

export const TASK_WIDTH_OPTIONS: SelectItem<TaskWidth>[] = [
  { value: "comfortable", label: "Comfortable" },
  { value: "wide", label: "Wide" },
  { value: "full", label: "Full" },
];

export const TASK_GROUPING_OPTIONS: SelectItem<TaskGrouping>[] = TASK_GROUPINGS.map((value) => ({
  value,
  label: TASK_GROUPING_LABELS[value],
}));

export const TASK_SORT_OPTIONS: SelectItem<TaskSort>[] = TASK_SORTS.map((value) => ({
  value,
  label: TASK_SORT_LABELS[value],
}));

export const TASK_BLOCK_STYLE_OPTIONS: SelectItem<TaskBlockStyle>[] = [
  { value: "outline", label: "Outlined" },
  { value: "filled", label: "Filled" },
];

export const TASK_ROW_DETAIL_IDS: Readonly<Record<TaskRowDetail, SettingsSearchId>> = {
  schedule: SETTINGS_SEARCH_IDS.taskDetailSchedule,
  due: SETTINGS_SEARCH_IDS.taskDetailDue,
  estimate: SETTINGS_SEARCH_IDS.taskDetailEstimate,
  subtasks: SETTINGS_SEARCH_IDS.taskDetailSubtasks,
  tags: SETTINGS_SEARCH_IDS.taskDetailTags,
  list: SETTINGS_SEARCH_IDS.taskDetailList,
};
