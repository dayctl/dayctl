import { useRef, useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { Button } from "../../../../design-system/components";
import { toConfigurationFault } from "../../../../platform/tauri/configurationFile";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { SettingsConfirmDialog } from "../SettingsConfirmDialog";
import { SettingsField } from "../SettingsField";
import { SettingsSection } from "../SettingsSection";
import { SettingsConfigurationStatus } from "./SettingsConfigurationStatus";

const KEPT = "The previous file was kept as dayctl.toml.previous.";

interface Replacement {
  title: string;
  description: string;
  action: string;
  message: string;
  run: () => Promise<void>;
}

export function SettingsConfiguration() {
  const { configuration, update } = usePreferences();
  const fileInput = useRef<HTMLInputElement>(null);
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);

  async function run(action: () => Promise<void>, message?: string) {
    try {
      await action();
      setNotice(message ? { text: message, failed: false } : null);
    } catch (error) {
      setNotice({ text: toConfigurationFault(error).message, failed: true });
    }
  }

  async function confirmImport(file: File) {
    const text = await file.text();

    setReplacement({
      title: "Import these settings?",
      description: `${file.name} replaces your current settings. A copy of the current file is kept.`,
      action: "Import",
      message: `Settings imported. ${KEPT}`,
      run: () => configuration.importText(text),
    });
  }

  return (
    <>
      <SettingsConfigurationStatus configuration={configuration} />

      <SettingsSection title="File">
        <SettingsField
          id={SETTINGS_SEARCH_IDS.configurationFile}
          description={configuration.file ?? undefined}
          stacked
        >
          <div className="settings-actions">
            <Button size="compact" onClick={() => void run(configuration.open)}>
              Open
            </Button>
            <Button size="compact" onClick={() => void run(configuration.reveal)}>
              Show in Finder
            </Button>
            <Button
              size="compact"
              onClick={() => void run(configuration.reload, "Settings reloaded.")}
            >
              Reload
            </Button>
          </div>
        </SettingsField>
      </SettingsSection>

      <SettingsSection title="Transfer">
        <SettingsField id={SETTINGS_SEARCH_IDS.configurationImport}>
          <Button size="compact" onClick={() => fileInput.current?.click()}>
            Import…
          </Button>
        </SettingsField>
        <SettingsField id={SETTINGS_SEARCH_IDS.configurationExport}>
          <Button
            size="compact"
            onClick={() => void run(configuration.exportFile, "Saved to your Downloads folder.")}
          >
            Export
          </Button>
        </SettingsField>
      </SettingsSection>

      <SettingsSection title="Reset">
        <SettingsField id={SETTINGS_SEARCH_IDS.configurationReset}>
          <Button
            size="compact"
            variant="danger"
            onClick={() =>
              setReplacement({
                title: "Reset all settings?",
                description:
                  "Every setting and shortcut returns to its default. Advanced settings stay visible. Calendars and events are not affected. A copy of the current file is kept.",
                action: "Reset",
                message: `Settings reset. ${KEPT}`,
                run: async () => {
                  await configuration.reset();
                  update({ advancedSettings: true });
                },
              })
            }
          >
            Reset…
          </Button>
        </SettingsField>
      </SettingsSection>

      {notice && (
        <p
          key={notice.text}
          role={notice.failed ? "alert" : "status"}
          className="settings-notice ds-enter"
          data-failed={notice.failed || undefined}
        >
          {notice.text}
        </p>
      )}

      <input
        ref={fileInput}
        type="file"
        aria-label="Settings file to import"
        accept=".toml,text/plain"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];

          event.target.value = "";
          if (file) void confirmImport(file);
        }}
      />

      <SettingsConfirmDialog
        open={replacement !== null}
        title={replacement?.title ?? ""}
        description={replacement?.description ?? ""}
        action={replacement?.action ?? ""}
        onCancel={() => setReplacement(null)}
        onConfirm={() => {
          if (replacement) void run(replacement.run, replacement.message);
          setReplacement(null);
        }}
      />
    </>
  );
}
