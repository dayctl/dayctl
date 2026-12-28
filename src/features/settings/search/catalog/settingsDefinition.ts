import type { SettingsSectionId } from "../../settingsSections";
import type { SettingsSearchEntry } from "../settingsSearch.types";

export type SearchDefinition = Omit<SettingsSearchEntry, "section"> & {
  section: SettingsSectionId;
};

export function definition(
  id: string,
  section: SettingsSectionId,
  group: string,
  label: string,
  details: Pick<SearchDefinition, "description" | "keywords" | "options" | "advanced"> = {},
): SearchDefinition {
  return { id, section, group, label, ...details };
}
