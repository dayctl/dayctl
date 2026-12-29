import { getOptionInput } from "../commands/commandArguments";
import type { CommandAliases } from "../commands/commandAliases";
import { getCommandDefinition } from "../commands/commandCatalog";
import type { CommandId, CommandRegistry } from "../commands/command.types";
import type {
  CommandSearchResult,
  SearchResult,
} from "./components/SearchDialog/searchDialog.types";
import { getSearchResultGroup } from "./components/SearchDialog/searchDialog.types";
import { searchCommands, toOptionItem } from "./searchCommands";
import type { CommandSearchItem } from "./searchCommands";
import { searchSettingsEntries } from "./searchSettingsEntries";
import { rankSearchFields } from "./searchRanking";
import { tokenizeSearchQuery } from "./searchText";

const COMMAND_LIMIT = 100;
const SEARCH_LIMIT = 20;
const ITEM_LIMIT = 5;
const SETTINGS_LIMIT = 6;
const DATE_SCORE = 190;

export interface RankedResult {
  score: number;
  result: SearchResult;
}

export interface PaletteOptions {
  commands: CommandRegistry;
  query: string;
  recent: readonly CommandId[];
  aliases?: CommandAliases;
  shortcuts?: Readonly<Record<string, string>>;
  searchItems: (query: string, limit: number) => RankedResult[];
}

function toResult(
  { label, argument, ...item }: CommandSearchItem,
  shortcuts?: Readonly<Record<string, string>>,
  group = item.group,
): CommandSearchResult {
  return {
    ...item,
    kind: "command",
    title: label,
    group,
    argument,
    shortcut: argument === undefined ? shortcuts?.[item.id] : undefined,
  };
}

export function groupResults(results: readonly SearchResult[]): SearchResult[] {
  return [...new Set(results.map(getSearchResultGroup))].flatMap((group) =>
    results.filter((result) => getSearchResultGroup(result) === group),
  );
}

function getInitialResults({ commands, recent, shortcuts }: PaletteOptions): SearchResult[] {
  const items = searchCommands(commands, "", COMMAND_LIMIT).map(({ item }) => item);
  const contextual = items.filter(({ id }) => commands[id]?.contextual);
  const used = recent.flatMap((id) => items.find((item) => item.id === id) ?? []);
  const rest = items.filter((item) => !contextual.includes(item));

  return [
    ...contextual.map((item) =>
      toResult(item, shortcuts, /^tasks?\./.test(item.id) ? "Selected task" : "Selected event"),
    ),
    ...used
      .filter((item) => !contextual.includes(item))
      .map((item) => toResult(item, shortcuts, "Recent")),
    ...groupResults(
      rest.filter((item) => !used.includes(item)).map((item) => toResult(item, shortcuts)),
    ),
  ];
}

export function buildCommandOptions(
  commands: CommandRegistry,
  id: CommandId,
  query: string,
): { results: CommandSearchResult[]; message: string | null } {
  const command = commands[id];
  const text = query.trim();
  const tokens = tokenizeSearchQuery(text);
  const matches = (command?.options?.(text) ?? []).flatMap((option) => {
    const score = tokens.length
      ? rankSearchFields(
          [getOptionInput(option), option.label, option.group ?? ""].map((value, index) => ({
            value,
            weight: index === 2 ? 1 : 2,
          })),
          tokens,
          { fuzzy: true },
        )
      : 0;

    return score === null ? [] : [{ option, score }];
  });
  const results = matches
    .sort((left, right) => right.score - left.score)
    .map(({ option }) =>
      toResult({
        ...toOptionItem(id, option),
        label: option.label,
        group: option.group ?? "Options",
      }),
    );
  const typed = text ? command?.resolve?.(text) : undefined;

  if (typed?.ok && !results.some(({ argument }) => argument === typed.value)) {
    results.unshift(
      toResult({
        id,
        label: typed.description ?? typed.value,
        group: "Options",
        argument: typed.value,
      }),
    );
  }

  return {
    results: groupResults(results) as CommandSearchResult[],
    message: results.length === 0 && typed && !typed.ok ? typed.message : null,
  };
}

function getCalendarResults(commands: CommandRegistry, query: string): SearchResult[] {
  const calendars = buildCommandOptions(commands, "calendars.toggle", query).results;
  const add = searchCommands(commands, "Add calendar", 1)
    .filter(({ item }) => item.id === "calendars.add")
    .map(({ item }) => toResult(item));

  return [
    ...calendars.map((result) => ({
      ...result,
      title:
        commands["calendars.toggle"]?.options?.("").find(({ value }) => value === result.argument)
          ?.title ?? result.title,
      detail: undefined,
    })),
    ...add,
  ];
}

function getSettingsResults(commands: CommandRegistry, query: string): SearchResult[] {
  return query.trim()
    ? searchSettingsEntries(query, SEARCH_LIMIT).map(({ item }) => toResult(item))
    : (commands["settings.open"]?.options?.("") ?? []).map((option) =>
        toResult({ ...toOptionItem("settings.open", option), group: "Settings" }),
      );
}

export function buildPaletteResults(options: PaletteOptions): SearchResult[] {
  const { commands, query, aliases, shortcuts, searchItems } = options;
  const [, scope, scoped] = /^\s*([>@#])(.*)$/.exec(query) ?? [];
  const text = scope === ">" ? scoped : query;

  if (scope === "@") return getCalendarResults(commands, scoped);
  if (scope === "#") return getSettingsResults(commands, scoped);
  if (!text.trim()) return getInitialResults(options);

  const ranked: RankedResult[] = searchCommands(commands, text, SEARCH_LIMIT, aliases).map(
    ({ item, score }) => ({ score, result: toResult(item, shortcuts) }),
  );
  const date = commands["calendar.goto"]?.resolve?.(text);

  if (date?.ok) {
    ranked.push({
      score: DATE_SCORE,
      result: toResult({
        id: "calendar.goto",
        label: `Go to ${date.description ?? text}`,
        group: getCommandDefinition("calendar.goto").category,
        argument: date.value,
      }),
    });
  }

  if (!scope) {
    ranked.push(...searchItems(text, ITEM_LIMIT));

    if (commands["settings.open"]?.enabled !== false) {
      ranked.push(
        ...searchSettingsEntries(text, SETTINGS_LIMIT).map(({ item, score }) => ({
          score,
          result: toResult(item),
        })),
      );
    }
  }

  return groupResults(
    ranked.sort((left, right) => right.score - left.score).map(({ result }) => result),
  );
}
