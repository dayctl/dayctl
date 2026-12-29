import { normalizeSearchText } from "../../search/searchText";
import { getOptionInput, getUnavailableReason, resolveArgument } from "../commandArguments";
import { locateCommand } from "../commandAliases";
import type { CommandAliases } from "../commandAliases";
import {
  COMMAND_LINE_NAMES,
  COMMAND_SHORTHANDS,
  getCommandDefinition,
  getCommandUsage,
} from "../commandCatalog";
import { quoteCommandWord } from "../commandWords";
import type { CommandCall, CommandRegistry } from "../command.types";
import type {
  CommandLineDefinition,
  CommandLineEntry,
  CommandLineResult,
} from "./commandLine.types";

interface NamedEntry extends CommandLineEntry {
  available: boolean;
}

function stripPrefix(input: string): string {
  return input.replace(/^\s*:?\s*/, "");
}

function parseLine(
  input: string,
  registry: CommandRegistry,
  aliases: CommandAliases,
  scope?: string,
): CommandLineResult<CommandCall> {
  const located = locateCommand(input, aliases, scope);

  if (!located.ok) return located;

  const { id, argument } = located.command;
  const command = registry[id];
  const unavailable = getUnavailableReason(command);

  if (!command || unavailable) return { ok: false, message: unavailable ?? "" };

  const result = resolveArgument(id, command, argument);

  return result.ok
    ? {
        ok: true,
        action: { id, argument: result.argument, line: input },
        description: result.description,
      }
    : result;
}

function suggestNames(
  typed: string,
  registry: CommandRegistry,
  aliases: CommandAliases,
): CommandLineEntry[] {
  const wanted = typed.toLowerCase().replace(/\s+/g, " ");
  const commands = [...COMMAND_LINE_NAMES].map(([name, id]): NamedEntry => {
    const definition = getCommandDefinition(id);
    const unavailable = getUnavailableReason(registry[id]);

    return {
      name,
      usage: getCommandUsage(name, definition),
      description: unavailable ?? definition.label,
      available: unavailable === null,
    };
  });
  const shortcuts = [...COMMAND_SHORTHANDS, ...Object.entries(aliases)].map(
    ([name, target]): NamedEntry => ({
      name,
      usage: name,
      description: `Same as ${target}`,
      available: true,
    }),
  );
  const entries = [...commands, ...shortcuts];
  const primary = new Set(
    [...COMMAND_LINE_NAMES.values()].map((id) => getCommandDefinition(id).names![0]),
  );
  const matches = wanted
    ? entries.filter(({ name }) => name.startsWith(wanted))
    : commands.filter(({ name, available }) => available && primary.has(name));

  return (matches.length > 0 ? matches : entries.filter(({ name }) => name.includes(wanted)))
    .sort(
      (left, right) =>
        Number(right.available) - Number(left.available) ||
        (wanted ? left.name.length - right.name.length : 0),
    )
    .map(({ name, usage, description }) => ({ name, usage, description }));
}

function suggestOptions(
  line: string,
  registry: CommandRegistry,
  aliases: CommandAliases,
  scope?: string,
): CommandLineEntry[] | null {
  const located = locateCommand(line.replace(/"/g, ""), aliases, scope);

  if (!located.ok || !/\s/.test(line)) return null;

  const { id, name } = located.command;
  const head = line.toLowerCase().startsWith(name) ? name : line.split(/\s/, 1)[0];
  const rest = line.slice(head.length);

  if (!/^\s/.test(rest)) return null;

  const typed = rest.trimStart();
  const text = typed.replace(/"/g, "");
  const wanted = normalizeSearchText(text);
  const options = registry[id]?.options?.(text) ?? [];
  const names = (input: string, label: string) => [input, label].map(normalizeSearchText);
  const starts = options.filter((option) =>
    names(getOptionInput(option), option.label).some((value) => value.startsWith(wanted)),
  );
  const matches =
    starts.length > 0
      ? starts
      : options.filter((option) =>
          names(getOptionInput(option), option.label).some((value) => value.includes(wanted)),
        );
  const plain = getCommandDefinition(id).argument?.kind === "text";

  return matches.map((option) => {
    const input = getOptionInput(option);

    return {
      name: `${line.slice(0, head.length)} ${plain ? input : quoteCommandWord(input)}`,
      usage: input,
      description: [option.label === input ? "" : option.label, option.detail]
        .filter(Boolean)
        .join(", "),
    };
  });
}

export function createRegistryCommandLine(
  registry: CommandRegistry,
  aliases: CommandAliases,
  scope?: string,
): CommandLineDefinition<CommandCall> {
  return {
    parse: (input) => parseLine(input, registry, aliases, scope),
    suggest: (input) => {
      const line = stripPrefix(input);
      const options = suggestOptions(line, registry, aliases, scope);

      return options?.length ? options : suggestNames(line.trimEnd(), registry, aliases);
    },
    describe: (input) => {
      const located = locateCommand(input, aliases, scope);

      if (!located.ok) return null;

      const { id, name, argument } = located.command;
      const definition = getCommandDefinition(id);

      if (!argument) return definition.argument ? getCommandUsage(name, definition) : null;

      const result = parseLine(input, registry, aliases, scope);

      return result.ok ? (result.description ?? null) : null;
    },
  };
}

export const COMMAND_LINE_ENTRIES: readonly CommandLineEntry[] = [...COMMAND_LINE_NAMES].map(
  ([name, id]) => ({
    name,
    usage: getCommandUsage(name, getCommandDefinition(id)),
    description: getCommandDefinition(id).label,
  }),
);
