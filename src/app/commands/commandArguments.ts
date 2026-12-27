import { normalizeSearchText } from "../search/searchText";
import { getCommandDefinition } from "./commandCatalog";
import type { ArgumentResult, Command, CommandId, CommandOption } from "./command.types";

export function getOptionInput(option: CommandOption): string {
  return option.input ?? option.value;
}

function findOption(options: readonly CommandOption[], text: string): CommandOption[] {
  const wanted = normalizeSearchText(text);
  const names = (option: CommandOption) =>
    [getOptionInput(option), option.label].map(normalizeSearchText);
  const exact = options.filter((option) => names(option).includes(wanted));

  return exact.length > 0
    ? exact
    : options.filter((option) => names(option).some((name) => name.startsWith(wanted)));
}

export function resolveChoice(options: readonly CommandOption[], text: string): ArgumentResult {
  const [match, ...others] = findOption(options, text);

  if (!match) return { ok: false, message: `No match for “${text}”.` };
  if (others.length > 0) {
    const names = [match, ...others].slice(0, 3).map(getOptionInput);

    return { ok: false, message: `More than one match: ${names.join(", ")}.` };
  }

  return { ok: true, value: match.value, description: match.label };
}

export function resolveArgument(
  id: CommandId,
  command: Command,
  text: string,
): { ok: true; argument?: string; description?: string } | { ok: false; message: string } {
  const { argument } = getCommandDefinition(id);
  const input = text.trim();

  if (!argument) {
    return input ? { ok: false, message: "This command takes no arguments." } : { ok: true };
  }

  if (!input) {
    return argument.optional ? { ok: true } : { ok: false, message: `${argument.prompt}.` };
  }

  const result = command.resolve?.(input) ?? resolveChoice(command.options?.(input) ?? [], input);

  return result.ok ? { ok: true, argument: result.value, description: result.description } : result;
}

export function getUnavailableReason(command: Command | undefined): string | null {
  if (!command) return "This command is not available here.";

  return command.enabled === false
    ? (command.unavailable ?? "This command is not available right now.")
    : null;
}
