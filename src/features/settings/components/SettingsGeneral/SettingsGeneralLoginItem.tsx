import { useLoginItem } from "../../hooks/useLoginItem";
import { SettingsSwitch } from "../SettingsSwitch";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";

export function SettingsGeneralLoginItem() {
  const { status, checked, pending, error, setEnabled } = useLoginItem();

  if (status === "unsupported") return null;

  return (
    <SettingsSwitch
      id={SETTINGS_SEARCH_IDS.launchAtLogin}
      description={
        status === "requiresApproval"
          ? "Allow dayctl in System Settings > General > Login Items."
          : undefined
      }
      error={error}
      checked={checked}
      disabled={pending || status === "loading"}
      onCheckedChange={(enabled) => void setEnabled(enabled)}
    />
  );
}
