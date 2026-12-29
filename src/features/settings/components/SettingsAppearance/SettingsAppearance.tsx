import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { RADIUS_STEPS } from "../../../../app/preferences/preferenceOptions";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import {
  DENSITY_OPTIONS,
  MOTION_OPTIONS,
  RADIUS_OPTIONS,
  SIDEBAR_MATERIAL_OPTIONS,
  parseSize,
} from "../../utils/settingsOptions";
import { SettingsSection } from "../SettingsSection";
import { SettingsSegmented } from "../SettingsSegmented";
import { SettingsSelect } from "../SettingsSelect";
import { SettingsSwitch } from "../SettingsSwitch";
import { SettingsAccentPicker } from "./SettingsAccentPicker";
import { SettingsAppIconPicker } from "./SettingsAppIconPicker";
import { SettingsEventStylePicker } from "./SettingsEventStylePicker";
import { SettingsInterfaceScale } from "./SettingsInterfaceScale";
import { SettingsModePicker } from "./SettingsModePicker";
import { SettingsThemePicker } from "./SettingsThemePicker";
import { SettingsTypography } from "./SettingsTypography";
import "./SettingsAppearance.css";
import "./SettingsChoices.css";
import "./SettingsAccents.css";

export function SettingsAppearance() {
  const { preferences, update, system } = usePreferences();

  return (
    <>
      <SettingsModePicker />

      <SettingsSection title="Interface">
        <SettingsInterfaceScale />
      </SettingsSection>

      <SettingsSection title="Color">
        <SettingsAccentPicker />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.coloredIcons}
          checked={preferences.coloredIcons}
          onCheckedChange={(coloredIcons) => update({ coloredIcons })}
        />
        {system && (
          <SettingsSegmented
            id={SETTINGS_SEARCH_IDS.sidebarMaterial}
            description={
              system.reduceTransparency
                ? "Solid while Reduce Transparency is on in macOS."
                : undefined
            }
            value={preferences.sidebarMaterial}
            options={SIDEBAR_MATERIAL_OPTIONS}
            onChange={(sidebarMaterial) => update({ sidebarMaterial })}
          />
        )}
      </SettingsSection>

      {system && (
        <SettingsSection title="App icon">
          <SettingsAppIconPicker />
        </SettingsSection>
      )}

      <SettingsSection title="Events">
        <SettingsEventStylePicker />
        <SettingsSwitch
          id={SETTINGS_SEARCH_IDS.dimPastEvents}
          checked={preferences.dimPastEvents}
          onCheckedChange={(dimPastEvents) => update({ dimPastEvents })}
        />
      </SettingsSection>

      <SettingsSection title="Motion">
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.animations}
          value={preferences.motion}
          options={MOTION_OPTIONS}
          onChange={(motion) => update({ motion })}
        />
      </SettingsSection>

      <SettingsSection title="Themes" advanced>
        <SettingsThemePicker mode="light" />
        <SettingsThemePicker mode="dark" />
      </SettingsSection>

      <SettingsSection title="Typography" advanced>
        <SettingsTypography />
      </SettingsSection>

      <SettingsSection title="Spacing and shape" advanced>
        <SettingsSegmented
          id={SETTINGS_SEARCH_IDS.density}
          value={preferences.density}
          options={DENSITY_OPTIONS}
          onChange={(density) => update({ density })}
        />
        <SettingsSelect
          id={SETTINGS_SEARCH_IDS.radius}
          value={String(preferences.radius)}
          options={RADIUS_OPTIONS}
          onChange={(value) => update({ radius: parseSize(RADIUS_STEPS, value, 6) })}
        />
      </SettingsSection>
    </>
  );
}
