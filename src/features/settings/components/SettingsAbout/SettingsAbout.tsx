import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { ArrowUpRight } from "lucide-react";

import { getAppInfo } from "../../../../platform/tauri/appInfo";
import type { AppInfo } from "../../../../platform/tauri/appInfo";
import { REPOSITORY_URL, openRepository } from "../../../../platform/tauri/repository";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsAbout({ onOpenChangelog }: { onOpenChangelog: () => void }) {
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
    <div className="grid min-w-0 gap-0.5">
      <div className="grid gap-1">
        <p className="m-0 text-sm font-medium text-primary">Yellowey</p>

        {info?.version && (
          <p className="m-0 text-xs tabular-nums text-secondary">Version {info.version}</p>
        )}
      </div>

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
        id={SETTINGS_SEARCH_IDS.changelog}
        type="button"
        className="settings-action"
        onClick={onOpenChangelog}
      >
        <span>{SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.changelog].label}</span>
        <span className="text-secondary" aria-hidden="true">
          ›
        </span>
      </button>
    </div>
  );
}
