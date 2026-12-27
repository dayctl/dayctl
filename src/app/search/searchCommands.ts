import { COMMAND_IDS, getCommandDefinition } from "../commands/commandCatalog";
import { getOptionInput, getUnavailableReason } from "../commands/commandArguments";
import type { CommandAliases } from "../commands/commandAliases";
import type { CommandId, CommandOption, CommandRegistry } from "../commands/command.types";

import type { SearchField, SearchMatch } from "./search.types";

import { rankSearchFields } from "./searchRanking";
import { tokenizeSearchQuery } from "./searchText";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 100;
const UNAVAILABLE_FACTOR = 0.1;

const FIELD_WEIGHT = {
  label: 4,
  option: 3,
  name: 2,
  related: 1,
} as const;

export interface CommandSearchItem {
  id: CommandId;
  label: string;
  group: string;
  argument?: string;
  detail?: string;
  color?: string;
  selected?: boolean;
  disabled?: boolean;
  nested?: boolean;
}

interface CommandEntry {
  item: CommandSearchItem;
  fields: SearchField[];
}

export function toOptionItem(id: CommandId, option: CommandOption): CommandSearchItem {
  const { category, label } = getCommandDefinition(id);

  return {
    id,
    label: option.title ?? `${label}: ${option.label}`,
    group: category,
    argument: option.value,
    detail: option.detail,
    color: option.color,
    selected: option.selected,
  };
}

function getOptionEntries(registry: CommandRegistry, id: CommandId): CommandEntry[] {
  const { argument, names = [], keywords = [] } = getCommandDefinition(id);
  const command = registry[id];

  if (argument?.kind !== "choice" || argument.searchable === false || command?.enabled === false) {
    return [];
  }

  return (command?.options?.("") ?? []).map((option) => {
    const item = toOptionItem(id, option);

    return {
      item,
      fields: [
        ...[item.label, option.label, getOptionInput(option)].map((value) => ({
          value,
          weight: FIELD_WEIGHT.option,
        })),
        ...[option.group ?? "", ...names, ...keywords].map((value) => ({
          value,
          weight: FIELD_WEIGHT.related,
        })),
      ],
    };
  });
}

export function searchCommands(
  registry: CommandRegistry,
  query: string,
  limit = DEFAULT_LIMIT,
  aliases: CommandAliases = {},
): SearchMatch<CommandSearchItem>[] {
  if (!Number.isFinite(limit) || limit < 1) {
    return [];
  }

  const resultLimit = Math.min(Math.floor(limit), MAX_LIMIT);

  const tokens = tokenizeSearchQuery(query.replace(/^\s*:/, ""));

  const entries: CommandEntry[] = [];

  for (const id of COMMAND_IDS) {
    if (!Object.prototype.hasOwnProperty.call(registry, id)) continue;

    const command = registry[id]!;
    const definition = getCommandDefinition(id);
    const reason = getUnavailableReason(command);

    if (definition.palette === false || (reason && tokens.length === 0)) continue;

    const label = command.label ?? definition.label;
    const names = definition.names ?? [];
    const custom = Object.keys(aliases).filter((alias) => names.includes(aliases[alias]));

    entries.push({
      item: {
        id,
        label,
        group: definition.category,
        detail: reason ?? undefined,
        disabled: reason ? true : undefined,
        selected: command.selected,
        nested: (definition.argument && !definition.argument.optional) || undefined,
      },
      fields: [
        { value: label, weight: FIELD_WEIGHT.label },
        ...[...names, ...custom, ...(definition.keywords ?? [])].map((value) => ({
          value,
          weight: FIELD_WEIGHT.name,
        })),
      ],
    });

    if (tokens.length > 0) entries.push(...getOptionEntries(registry, id));
  }

  if (tokens.length === 0) {
    return entries.slice(0, resultLimit).map(({ item }) => ({ item, score: 0 }));
  }

  return entries
    .flatMap(({ item, fields }) => {
      const score = rankSearchFields(fields, tokens, { fuzzy: true });

      return score === null
        ? []
        : [{ item, score: score * (item.disabled ? UNAVAILABLE_FACTOR : 1) }];
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, resultLimit);
}
