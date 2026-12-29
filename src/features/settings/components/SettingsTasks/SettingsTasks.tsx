import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { DEFAULT_TASK_LIST, TASK_ROW_DETAILS } from "../../../../app/preferences/taskPreferences";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { DURATION_OPTIONS, parseDuration } from "../../utils/settingsOptions";
import {
  TASK_BLOCK_STYLE_OPTIONS,
  TASK_GROUPING_OPTIONS,
  TASK_LAYOUT_OPTIONS,
  TASK_ROW_DETAIL_IDS,
  TASK_SORT_OPTIONS,
  TASK_VIEW_OPTIONS,
  TASK_WIDTH_OPTIONS,
} from "../../utils/taskSettingsOptions";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";

export function SettingsTasks() {
  const { preferences, update } = usePreferences();
  const { sidebarSections } = preferences;

  return (
    <>
      <SettingsSection title="Defaults">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.taskView}
          value={preferences.taskView}
          options={TASK_VIEW_OPTIONS}
          onChange={(taskView) => update({ taskView })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.taskBlockDuration}
          value={String(preferences.taskBlockDuration)}
          options={DURATION_OPTIONS}
          onChange={(value) => update({ taskBlockDuration: parseDuration(value) })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.taskList}
          value={preferences.taskList === DEFAULT_TASK_LIST ? DEFAULT_TASK_LIST : "chosen"}
          options={[
            { value: DEFAULT_TASK_LIST, label: "Inbox" },
            ...(preferences.taskList === DEFAULT_TASK_LIST
              ? []
              : [{ value: "chosen", label: "Chosen list" }]),
          ]}
          onChange={(value) => {
            if (value === DEFAULT_TASK_LIST) update({ taskList: value });
          }}
        />
      </SettingsSection>
      <SettingsSection title="Task list">
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.taskLayout}
          value={preferences.taskLayout}
          options={TASK_LAYOUT_OPTIONS}
          onChange={(taskLayout) => update({ taskLayout })}
        />
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.taskWidth}
          value={preferences.taskWidth}
          options={TASK_WIDTH_OPTIONS}
          onChange={(taskWidth) => update({ taskWidth })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.taskGrouping}
          value={preferences.taskGrouping}
          options={TASK_GROUPING_OPTIONS}
          onChange={(taskGrouping) => update({ taskGrouping })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.taskSort}
          value={preferences.taskSort}
          options={TASK_SORT_OPTIONS}
          onChange={(taskSort) => update({ taskSort })}
        />
      </SettingsSection>
      <SettingsSection title="Shown in each row">
        {TASK_ROW_DETAILS.map((detail) => (
          <SettingsSwitch
            key={detail}
            id={TASK_ROW_DETAIL_IDS[detail]}
            checked={preferences.taskRowDetails.includes(detail)}
            onCheckedChange={(shown) =>
              update({
                taskRowDetails: TASK_ROW_DETAILS.filter((other) =>
                  other === detail ? shown : preferences.taskRowDetails.includes(other),
                ),
              })
            }
          />
        ))}
      </SettingsSection>
      <SettingsSection title="In the calendar">
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.taskBlockStyle}
          value={preferences.taskBlockStyle}
          options={TASK_BLOCK_STYLE_OPTIONS}
          onChange={(taskBlockStyle) => update({ taskBlockStyle })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.showTaskBlocks}
          checked={preferences.showTaskBlocks}
          onCheckedChange={(showTaskBlocks) => update({ showTaskBlocks })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.showTaskDueDates}
          checked={preferences.showTaskDueDates}
          onCheckedChange={(showTaskDueDates) => update({ showTaskDueDates })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.showSidebarTasks}
          checked={sidebarSections.some(({ id, visible }) => id === "tasks" && visible)}
          onCheckedChange={(visible) =>
            update({
              sidebarSections: sidebarSections.map((entry) =>
                entry.id === "tasks" ? { ...entry, visible } : entry,
              ),
            })
          }
        />
      </SettingsSection>
    </>
  );
}
