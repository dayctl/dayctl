import { useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { tauriWindowRestore } from "../../../../platform/tauri/windowRestore";
import { SettingsSwitch } from "../SettingsSwitch";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";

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
    <SettingsSwitch
      id={SETTINGS_SEARCH_IDS.restoreWindow}
      error={error}
      checked={preferences.restoreWindow}
      disabled={pending}
      onCheckedChange={(restoreWindow) => void change(restoreWindow)}
    />
  );
}
