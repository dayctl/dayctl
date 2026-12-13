import { useEffect, useState } from "react";
import { SidebarPanelHeader } from "../../app/layouts/SidebarPanelHeader";
import { getAppInfo } from "../../platform/tauri/appInfo";
import { changelog } from "virtual:yellowey-changelog";

export function ChangelogPanel({ onBack }: { onBack: () => void }) {
  const [version, setVersion] = useState<string | null>(null);

  function backToSettings() {
    onBack();
    requestAnimationFrame(() => document.getElementById("settings-about-changelog")?.focus());
  }

  useEffect(() => {
    document
      .querySelector<HTMLElement>('[aria-label="Back to settings"]')
      ?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let active = true;
    getAppInfo().then(
      (info) => {
        if (active) setVersion(info.version);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Changelog">
      <SidebarPanelHeader title="Changelog" backLabel="Back to settings" onBack={backToSettings} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        {changelog.length === 0 ? (
          <p className="m-0 text-sm text-secondary">No releases yet.</p>
        ) : (
          <div className="grid gap-4">
            {changelog.map((release, index) => (
              <section key={release.version} className={index ? "border-t border-border pt-4" : ""}>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="m-0 text-base font-semibold tabular-nums">{release.version}</h2>
                  {release.version === version && (
                    <span className="text-xs text-secondary">Current version</span>
                  )}
                </div>
                <div className="grid gap-2">
                  {release.entries.map((entry, entryIndex) => (
                    <div key={`${entry.type}-${entryIndex}`}>
                      <p className="m-0 text-xs text-secondary">{entry.type}</p>
                      <p className="m-0 text-sm text-primary">{entry.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
