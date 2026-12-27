import { useEffect, useState } from "react";
import { changelog } from "virtual:dayctl-changelog";

import { usePreferences } from "../../app/preferences/PreferencesProvider";
import { recordInstalledVersion } from "../../app/updates/updateMemory";
import { getAppInfo } from "../../platform/tauri/appInfo";
import type { ChangelogRelease } from "../changelog/changelog.types";

export function useInstalledRelease() {
  const { showWhatsNew } = usePreferences().preferences;
  const [release, setRelease] = useState<ChangelogRelease | null>(null);

  useEffect(() => {
    let active = true;

    getAppInfo()
      .then(({ version }) => {
        if (!active) return;

        if (recordInstalledVersion(version))
          setRelease(changelog.find((item) => item.version === version) ?? null);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  return { release: showWhatsNew ? release : null, dismiss: () => setRelease(null) };
}
