import { useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { tauriWindowRestore } from "../../../../platform/tauri/windowRestore";
import { SettingsSection } from "../SettingsSection";
import { SettingsSwitch } from "../SettingsSwitch";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsGeneralWindow() {
  const { preferences, update } = usePreferences();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (!tauriWindowRestore.supported()) return null;

  async function change(restoreWindow: boolean) {
    setPending(true);
    setError("");

    try {
      await tauriWindowRestore.setEnabled(restoreWindow);
      update({ restoreWindow });
    } catch {
      setError("Unable to change window restoration.");
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsSection title="Window">
      <SettingsSwitch
        id={SETTINGS_SEARCH_IDS.restoreWindow}
        label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.restoreWindow].label}
        description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.restoreWindow].description}
        error={error}
        checked={preferences.restoreWindow}
        disabled={pending}
        onCheckedChange={(restoreWindow) => void change(restoreWindow)}
      />
    </SettingsSection>
  );
}
