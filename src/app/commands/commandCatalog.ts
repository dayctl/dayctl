import type { CommandDefinition, CommandId } from "./command.types";
import { APPLICATION_COMMAND_DEFINITIONS } from "./catalog/applicationCommands";
import { CALENDAR_COMMAND_DEFINITIONS } from "./catalog/calendarCommands";
import { EVENT_COMMAND_DEFINITIONS } from "./catalog/eventCommands";
import { INTERFACE_COMMAND_DEFINITIONS } from "./catalog/interfaceCommands";
import { NAVIGATION_COMMAND_DEFINITIONS } from "./catalog/navigationCommands";
import { REGION_COMMAND_DEFINITIONS } from "./catalog/regionCommands";
import { SHORTCUT_COMMAND_DEFINITIONS } from "./catalog/shortcutCommands";
import { TASK_COMMAND_DEFINITIONS } from "./catalog/taskCommands";

const CATALOG: Readonly<Record<CommandId, CommandDefinition>> = {
  ...EVENT_COMMAND_DEFINITIONS,
  ...TASK_COMMAND_DEFINITIONS,
  ...REGION_COMMAND_DEFINITIONS,
  ...NAVIGATION_COMMAND_DEFINITIONS,
  ...CALENDAR_COMMAND_DEFINITIONS,
  ...INTERFACE_COMMAND_DEFINITIONS,
  ...APPLICATION_COMMAND_DEFINITIONS,
  ...SHORTCUT_COMMAND_DEFINITIONS,
};

export const COMMAND_IDS = Object.keys(CATALOG) as readonly CommandId[];

export function getCommandDefinition(id: CommandId): CommandDefinition {
  return CATALOG[id];
}

export function getCommandUsage(name: string, { argument }: CommandDefinition): string {
  if (!argument) return name;

  return argument.optional ? `${name} [${argument.name}]` : `${name} <${argument.name}>`;
}

export const COMMAND_LINE_NAMES: ReadonlyMap<string, CommandId> = new Map(
  COMMAND_IDS.flatMap((id) => (CATALOG[id].names ?? []).map((name) => [name, id] as const)),
);

export const COMMAND_SHORTHANDS: ReadonlyMap<string, string> = new Map([
  ["day", "view day"],
  ["week", "view week"],
  ["month", "view month"],
  ["tomorrow", "goto tomorrow"],
  ["yesterday", "goto yesterday"],
  ["focus", "layout focus"],
  ["reload-config", "config reload"],
]);
