import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";

import appIcon from "../../../../../src-tauri/icons/128x128.png?no-inline";

import { getAppInfo } from "../../../../platform/tauri/appInfo";
import type { AppInfo } from "../../../../platform/tauri/appInfo";
import { SettingsUpdates } from "../SettingsUpdates/SettingsUpdates";
import { SettingsAboutLink } from "./SettingsAboutLink";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

interface SettingsAboutProps {
  onOpenChangelog: () => void;
  onOpenLicenses: () => void;
}

export function SettingsAbout({ onOpenChangelog, onOpenLicenses }: SettingsAboutProps) {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    let active = true;

    getAppInfo().then(
      (next) => {
        if (active) {
          setInfo(next);
        }
      },
      () => undefined,
    );

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex min-w-0 items-center gap-4">
        <img src={appIcon} alt="" width={72} height={72} />

        <div className="min-w-0">
          <p className="m-0 text-lg font-semibold text-primary">dayctl</p>
          {info?.version && (
            <p className="m-0 text-xs tabular-nums text-secondary select-text">
              Version {info.version}
            </p>
          )}
        </div>
      </div>

      <SettingsUpdates />

      <div className="settings-group">
        <button
          id={SETTINGS_SEARCH_IDS.changelog}
          type="button"
          className="settings-action"
          onClick={onOpenChangelog}
        >
          <span>{SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.changelog].label}</span>
          <ChevronRight className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </button>

        <SettingsAboutLink id={SETTINGS_SEARCH_IDS.website} page="website" />
        <SettingsAboutLink id={SETTINGS_SEARCH_IDS.privacyPolicy} page="privacy" />
        <SettingsAboutLink id={SETTINGS_SEARCH_IDS.repository} page="repository" />

        <button
          id={SETTINGS_SEARCH_IDS.licenses}
          type="button"
          className="settings-action"
          onClick={onOpenLicenses}
        >
          <span>{SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.licenses].label}</span>
          <ChevronRight className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
