import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";

import appIcon from "../../../../../src-tauri/icons/128x128.png";

import { getAppInfo } from "../../../../platform/tauri/appInfo";
import type { AppInfo } from "../../../../platform/tauri/appInfo";
import { REPOSITORY_URL, openRepository } from "../../../../platform/tauri/repository";
import { SettingsUpdates } from "../SettingsUpdates/SettingsUpdates";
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

  async function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();

    if (!(await openRepository())) {
      window.open(REPOSITORY_URL, "_blank", "noopener,noreferrer");
    }
  }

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

        <a
          id={SETTINGS_SEARCH_IDS.repository}
          className="settings-action no-underline"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noreferrer noopener"
          onClick={(event) => void handleClick(event)}
        >
          <span>{SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.repository].label}</span>
          <ArrowUpRight className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </a>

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
