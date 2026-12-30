import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { DEFAULT_PREFERENCES } from "../../../../app/preferences/preferenceDefaults";
import { SECTION_LABELS } from "../../../../app/preferences/sidebarSections";
import type {
  SidebarSectionId,
  SidebarSectionPreference,
} from "../../../../app/preferences/sidebarSections";
import { Button } from "../../../../design-system/components";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SIDEBAR_POSITION_OPTIONS } from "../../utils/settingsOptions";
import { SettingsField } from "../SettingsField";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsWorkspaceLayoutPicker } from "./SettingsWorkspaceLayoutPicker";
import { SettingsWorkspaceOrder } from "./SettingsWorkspaceOrder";

const CALENDAR_SWITCHES = [
  "showToolbar",
  "showScheduledTime",
  "showContextPanel",
  "showStatusBar",
] as const;

const WORKSPACE_LABELS = { calendar: "Calendar", tasks: "Tasks" } as const;
const WORKSPACE_DEFAULTS = {
  workspaceOrder: DEFAULT_PREFERENCES.workspaceOrder,
  sidebarSections: DEFAULT_PREFERENCES.sidebarSections,
  taskSidebarSections: DEFAULT_PREFERENCES.taskSidebarSections,
  taskLayout: DEFAULT_PREFERENCES.taskLayout,
  taskWidth: DEFAULT_PREFERENCES.taskWidth,
  sidebarPosition: DEFAULT_PREFERENCES.sidebarPosition,
  layoutPreset: DEFAULT_PREFERENCES.layoutPreset,
  activityIndicators: DEFAULT_PREFERENCES.activityIndicators,
  showToolbar: DEFAULT_PREFERENCES.showToolbar,
  showScheduledTime: DEFAULT_PREFERENCES.showScheduledTime,
  showContextPanel: DEFAULT_PREFERENCES.showContextPanel,
  showStatusBar: DEFAULT_PREFERENCES.showStatusBar,
};

function withLabels<Id extends SidebarSectionId>(
  sections: readonly SidebarSectionPreference<Id>[],
) {
  return sections.map((section) => ({ ...section, label: SECTION_LABELS[section.id] }));
}

function withoutLabel<Id extends SidebarSectionId>({
  id,
  visible,
}: SidebarSectionPreference<Id>): SidebarSectionPreference<Id> {
  return { id, visible };
}

export function SettingsWorkspace() {
  const { preferences, update } = usePreferences();

  return (
    <>
      <SettingsSection title="Layout">
        <SettingsWorkspaceLayoutPicker />
      </SettingsSection>

      <SettingsSection title="Workspaces">
        <SettingsWorkspaceOrder
          id={SETTINGS_SEARCH_IDS.workspaceOrder}
          items={preferences.workspaceOrder.map((id) => ({ id, label: WORKSPACE_LABELS[id] }))}
          onChange={(items) => update({ workspaceOrder: items.map(({ id }) => id) })}
        />
      </SettingsSection>

      <SettingsSection title="Calendar sidebar">
        <SettingsWorkspaceOrder
          id={SETTINGS_SEARCH_IDS.calendarSections}
          items={withLabels(preferences.sidebarSections)}
          onChange={(items) => update({ sidebarSections: items.map(withoutLabel) })}
        />
      </SettingsSection>

      <SettingsSection title="Tasks sidebar">
        <SettingsWorkspaceOrder
          id={SETTINGS_SEARCH_IDS.taskSections}
          items={withLabels(preferences.taskSidebarSections)}
          onChange={(items) => update({ taskSidebarSections: items.map(withoutLabel) })}
        />
      </SettingsSection>

      <SettingsSection title="Sidebar">
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.sidebarPosition}
          value={preferences.sidebarPosition}
          options={SIDEBAR_POSITION_OPTIONS}
          onChange={(sidebarPosition) => update({ sidebarPosition })}
        />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.activityIndicators}
          checked={preferences.activityIndicators}
          onCheckedChange={(activityIndicators) => update({ activityIndicators })}
        />
      </SettingsSection>

      <SettingsSection title="Calendar">
        {CALENDAR_SWITCHES.map((key) => (
          <SettingsSwitch
            key={key}
            id={SETTINGS_SEARCH_IDS[key]}
            checked={preferences[key]}
            onCheckedChange={(checked) => update({ [key]: checked })}
          />
        ))}
      </SettingsSection>

      <SettingsSection title="Reset">
        <SettingsField id={SETTINGS_SEARCH_IDS.resetWorkspace}>
          <Button size="compact" onClick={() => update(WORKSPACE_DEFAULTS)}>
            Reset
          </Button>
        </SettingsField>
      </SettingsSection>
    </>
  );
}
