import type { CommandId, CommandRegistry } from "../commands/command.types";

import type { SearchMatch } from "./search.types";

import { rankSearchFields } from "./searchRanking";
import { tokenizeSearchQuery } from "./searchText";
import { SEARCHABLE_COMMANDS } from "./searchableCommands";
import type { CommandGroup } from "./searchableCommands";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 50;

const FIELD_WEIGHT = {
  label: 4,
  alias: 2,
} as const;

export interface CommandSearchItem {
  id: CommandId;
  label: string;
  group: CommandGroup;
}

export function searchCommands(
  registry: CommandRegistry,
  query: string,
  limit = DEFAULT_LIMIT,
): SearchMatch<CommandSearchItem>[] {
  if (!Number.isFinite(limit) || limit < 1) {
    return [];
  }

  const resultLimit = Math.min(Math.floor(limit), MAX_LIMIT);

  const tokens = tokenizeSearchQuery(query);

  const results: SearchMatch<CommandSearchItem>[] = [];

  for (const definition of SEARCHABLE_COMMANDS) {
    if (!Object.prototype.hasOwnProperty.call(registry, definition.id)) {
      continue;
    }

    const command = registry[definition.id];

    if (!command || command.enabled === false) {
      continue;
    }

    const score =
      tokens.length === 0
        ? 0
        : rankSearchFields(
            [
              {
                value: command.label,
                weight: FIELD_WEIGHT.label,
              },
              ...definition.aliases.map((value) => ({
                value,
                weight: FIELD_WEIGHT.alias,
              })),
            ],
            tokens,
          );

    if (score === null) {
      continue;
    }

    results.push({
      item: {
        id: definition.id,
        label: command.label,
        group: definition.group,
      },
      score,
    });
  }

  return results.sort((left, right) => right.score - left.score).slice(0, resultLimit);
}
