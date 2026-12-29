import { COMMAND_LINE_NAMES, COMMAND_SHORTHANDS } from "./commandCatalog";
import type { CommandId } from "./command.types";
import { splitCommandWords } from "./commandWords";

export type CommandAliases = Readonly<Record<string, string>>;

export interface LocatedCommand {
  id: CommandId;
  name: string;
  argument: string;
}

export type LocateResult = { ok: true; command: LocatedCommand } | { ok: false; message: string };

export interface CommandIssue {
  key: string;
  message: string;
}

const NAME_WORDS = 2;
const YIELDING_WORDS: ReadonlySet<string> = new Set(["task", "tasks", "list"]);
const ALIAS_NAME = /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u;

function hasOwnAlias(aliases: CommandAliases, name: string): boolean {
  return Object.prototype.hasOwnProperty.call(aliases, name);
}

function getAlias(aliases: CommandAliases, name: string): string | undefined {
  if (hasOwnAlias(aliases, name)) return aliases[name];

  return COMMAND_SHORTHANDS.get(name);
}

function findName(words: readonly string[]): string | undefined {
  for (let count = Math.min(NAME_WORDS, words.length); count > 0; count -= 1) {
    const name = words.slice(0, count).join(" ").toLowerCase();

    if (COMMAND_LINE_NAMES.has(name)) return name;
  }

  return undefined;
}

function startsBuiltInName(word: string): boolean {
  return (
    !YIELDING_WORDS.has(word) &&
    [...COMMAND_LINE_NAMES.keys()].some((name) => name.split(" ")[0] === word)
  );
}

export function locateCommand(
  line: string,
  aliases: CommandAliases = {},
  scope?: string,
): LocateResult {
  const { words, open } = splitCommandWords(line.replace(/^\s*:/, ""));

  if (open) return { ok: false, message: "Close the quotation mark." };
  if (words.length === 0) return { ok: false, message: "Type a command." };

  let texts = words.map(({ text }) => text);
  const seen = new Set<string>();

  if (
    scope &&
    !hasOwnAlias(aliases, texts[0].toLowerCase()) &&
    findName([scope, texts[0]])?.includes(" ")
  ) {
    texts = [scope, ...texts];
  }

  for (;;) {
    const word = texts[0].toLowerCase();
    const replaced = YIELDING_WORDS.has(word) && hasOwnAlias(aliases, word) && !seen.has(word);
    const name = replaced ? undefined : findName(texts);

    if (name) {
      return {
        ok: true,
        command: {
          id: COMMAND_LINE_NAMES.get(name)!,
          name,
          argument: texts.slice(name.split(" ").length).join(" "),
        },
      };
    }

    const target = getAlias(aliases, word);

    if (target === undefined) return { ok: false, message: `Unknown command: ${texts[0]}` };
    if (seen.has(word)) {
      return { ok: false, message: `The alias ${word} refers to itself.` };
    }

    seen.add(word);
    texts = [...splitCommandWords(target).words.map(({ text }) => text), ...texts.slice(1)];

    if (texts.length === 0) return { ok: false, message: `The alias ${word} is empty.` };
  }
}

function findAliasIssue(name: string, target: string, aliases: CommandAliases): string | null {
  if (!ALIAS_NAME.test(name)) return "Use a single word of letters, digits, - or _.";

  const builtIn = startsBuiltInName(name) || COMMAND_SHORTHANDS.has(name);
  const located = locateCommand(target, aliases);

  if (!located.ok) return located.message;
  if (!builtIn) return null;

  const original = locateCommand(name);
  const same =
    original.ok &&
    original.command.id === located.command.id &&
    original.command.argument === located.command.argument;

  return same ? null : `${name} is already a built-in command.`;
}

export function checkAliases(aliases: CommandAliases): {
  valid: CommandAliases;
  issues: CommandIssue[];
} {
  const issues: CommandIssue[] = [];
  const valid: Record<string, string> = {};
  const known = Object.fromEntries(
    Object.entries(aliases).map(([key, target]) => [key.toLowerCase(), target]),
  );

  for (const [key, target] of Object.entries(aliases)) {
    const name = key.toLowerCase();
    const message = findAliasIssue(name, target, known);

    if (message) issues.push({ key, message });
    else valid[name] = target;
  }

  return { valid, issues };
}
