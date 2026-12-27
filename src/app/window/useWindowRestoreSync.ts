import { useEffect } from "react";

import { tauriWindowRestore } from "../../platform/tauri/windowRestore";
import { usePreferences } from "../preferences/PreferencesProvider";

export function useWindowRestoreSync(): void {
  const { restoreWindow } = usePreferences().preferences;

  useEffect(() => {
    if (tauriWindowRestore.supported()) {
      void tauriWindowRestore.setEnabled(restoreWindow).catch(() => undefined);
    }
  }, [restoreWindow]);
}
