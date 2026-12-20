import { Check } from "lucide-react";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { THEMES } from "../../../../design-system/themes/themes";
import { SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";
import { SettingsThemePreview } from "./SettingsThemePreview";

export function SettingsThemePicker() {
  const { preferences, update } = usePreferences();

  return (
    <div
      id={SETTINGS_SEARCH_IDS.theme}
      role="radiogroup"
      aria-label="Theme"
      className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1 py-2"
    >
      {THEMES.map((theme) => {
        const selected = theme.id === preferences.theme;

        return (
          <label
            key={theme.id}
            className="group flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-panel p-1.5 hover:bg-surface-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-primary"
          >
            <input
              type="radio"
              name="theme"
              value={theme.id}
              checked={selected}
              onChange={() => update({ theme: theme.id })}
              className="sr-only"
            />
            <span className="rounded-control ring-2 ring-transparent group-has-[:checked]:ring-primary">
              <SettingsThemePreview theme={theme} appearance={preferences.appearance} />
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-xs font-medium text-primary">{theme.label}</span>
                <span className="truncate text-[11px] text-secondary">
                  {theme.names.light} / {theme.names.dark}
                </span>
              </span>
              {selected && (
                <Check aria-hidden="true" className="size-icon-md shrink-0 text-primary" />
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}
