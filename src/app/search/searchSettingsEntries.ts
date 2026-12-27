import { SETTINGS_SEARCH_DEFINITIONS } from "../../features/settings/search/settingsSearchCatalog";
import { SETTINGS_SECTIONS } from "../../features/settings/settingsSections";
import type { CommandSearchItem } from "./searchCommands";
import type { SearchMatch } from "./search.types";
import { rankSearchFields } from "./searchRanking";
import { tokenizeSearchQuery } from "./searchText";

export function searchSettingsEntries(
  query: string,
  limit: number,
): SearchMatch<CommandSearchItem>[] {
  const tokens = tokenizeSearchQuery(query);

  if (tokens.length === 0) return [];

  return SETTINGS_SEARCH_DEFINITIONS.flatMap(
    ({ section, label, group, keywords = [], options }) => {
      const detail = SETTINGS_SECTIONS.find(({ id }) => id === section)?.label;
      const score = rankSearchFields(
        [
          { value: label, weight: 2 },
          ...[group, detail ?? "", ...keywords, ...(options ?? [])].map((value) => ({
            value,
            weight: 1,
          })),
        ],
        tokens,
      );

      return score === null
        ? []
        : [
            {
              score,
              item: {
                id: "settings.open" as const,
                label,
                group: "Settings",
                argument: section,
                detail,
              },
            },
          ];
    },
  )
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}
