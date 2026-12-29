import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { DEFAULT_PREFERENCES } from "../../../../app/preferences/preferenceDefaults";
import { INTERFACE_SCALES } from "../../../../app/preferences/preferenceOptions";
import { Button, Select } from "../../../../design-system/components";
import { tauriInterfaceScale } from "../../../../platform/tauri/interfaceScale";
import { findSettingsDefinition } from "../../search/settingsSearchCatalog";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchIds";
import { INTERFACE_SCALE_OPTIONS, parseSize } from "../../utils/settingsOptions";
import { SettingsField } from "../SettingsField";

const ID = SETTINGS_SEARCH_IDS.interfaceScale;
const DEFAULT = DEFAULT_PREFERENCES.interfaceScale;

export function SettingsInterfaceScale() {
  const { preferences, update } = usePreferences();
  const supported = tauriInterfaceScale.supported();
  const { hint } = useKeymap();
  const shortcuts = [hint("scale.increase"), hint("scale.decrease")].filter(Boolean).join(" and ");
  const about = findSettingsDefinition(ID)?.description ?? "";
  const scale = supported ? preferences.interfaceScale : DEFAULT;

  return (
    <SettingsField
      id={ID}
      description={
        supported
          ? `${about}${shortcuts && ` ${shortcuts} step through the sizes.`}`
          : "Use the zoom of your browser instead."
      }
    >
      <Button
        size="compact"
        variant="quiet"
        aria-label="Reset interface scale"
        disabled={scale === DEFAULT}
        onClick={() => update({ interfaceScale: DEFAULT })}
      >
        Reset
      </Button>
      <Select
        label={findSettingsDefinition(ID)?.label ?? ""}
        size="compact"
        value={String(scale)}
        options={INTERFACE_SCALE_OPTIONS}
        disabled={!supported}
        onChange={(value) => update({ interfaceScale: parseSize(INTERFACE_SCALES, value, scale) })}
      />
    </SettingsField>
  );
}
