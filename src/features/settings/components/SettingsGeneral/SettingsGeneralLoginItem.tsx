import { useLoginItem } from "../../hooks/useLoginItem";
import { SettingsSwitch } from "../SettingsSwitch";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsGeneralLoginItem() {
  const { status, checked, pending, error, setEnabled } = useLoginItem();

  if (status === "unsupported") return null;

  return (
    <SettingsSwitch
      id={SETTINGS_SEARCH_IDS.launchAtLogin}
      label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.launchAtLogin].label}
      description={
        status === "requiresApproval"
          ? "Allow Yellowey in System Settings > General > Login Items."
          : undefined
      }
      error={error}
      checked={checked}
      disabled={pending || status === "loading"}
      onCheckedChange={(enabled) => void setEnabled(enabled)}
    />
  );
}
