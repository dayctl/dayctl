import { useEffect, useRef } from "react";

import { tauriWindowRestore } from "../../platform/tauri/windowRestore";
import { usePreferences } from "../preferences/PreferencesProvider";

export function useWindowRestoreSync(): void {
  const launchValue = useRef(usePreferences().preferences.restoreWindow);

  useEffect(() => {
    if (tauriWindowRestore.supported()) {
      void tauriWindowRestore.setEnabled(launchValue.current).catch(() => undefined);
    }
  }, []);
}
