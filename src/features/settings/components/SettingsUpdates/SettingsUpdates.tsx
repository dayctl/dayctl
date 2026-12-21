import { Download, RefreshCw } from "lucide-react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { useUpdates } from "../../../../app/updates/useUpdates";

import { SettingsField } from "../SettingsField";
import { SettingsSwitch } from "../SettingsSwitch";
import { getUpdateStatusLabel } from "../../../../app/updates/updatePresentation";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsUpdates() {
  const { preferences, update } = usePreferences();
  const updates = useUpdates();
  const { state } = updates;

  if (!updates.supported) {
    return null;
  }

  const busy =
    state.status === "checking" || state.status === "downloading" || state.status === "installing";

  const canCheck = !busy && state.status !== "ready" && state.status !== "installed";

  return (
    <div className="settings-group">
      <SettingsSwitch
        id={SETTINGS_SEARCH_IDS.automaticPatches}
        label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.automaticPatches].label}
        accessibleLabel="Automatic patch updates"
        description={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.automaticPatches].description}
        checked={preferences.automaticPatchUpdates}
        onCheckedChange={(automaticPatchUpdates) => update({ automaticPatchUpdates })}
      />

      <SettingsField
        id={SETTINGS_SEARCH_IDS.releaseChannel}
        label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.releaseChannel].label}
      >
        <span className="text-xs text-secondary">Stable</span>
      </SettingsField>

      <button
        id={SETTINGS_SEARCH_IDS.checkUpdates}
        type="button"
        className="settings-action"
        disabled={!canCheck}
        onClick={() => void updates.check()}
      >
        <span>{SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.checkUpdates].label}</span>

        <RefreshCw
          className={`size-icon-sm shrink-0 text-secondary ${
            state.status === "checking" ? "motion-safe:animate-spin" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {state.status === "available" && (
        <button type="button" className="settings-action" onClick={() => void updates.download()}>
          <span>Download {state.update.version}</span>

          <Download className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </button>
      )}

      {state.status === "ready" && (
        <button type="button" className="settings-action" onClick={() => void updates.install()}>
          <span>Install {state.update.version} and restart</span>
          <RefreshCw className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </button>
      )}

      {state.status === "installed" && state.activationPending && (
        <button
          type="button"
          className="settings-action"
          onClick={() => void updates.retryActivation()}
        >
          <span>Retry update activation</span>
          <RefreshCw className="size-icon-sm shrink-0 text-secondary" aria-hidden="true" />
        </button>
      )}

      {state.status !== "idle" && (
        <p
          role="status"
          className={
            state.status === "error"
              ? "m-0 py-2 text-xs text-danger"
              : "m-0 py-2 text-xs text-secondary"
          }
        >
          {getUpdateStatusLabel(state)}
        </p>
      )}
    </div>
  );
}
