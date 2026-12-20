import type { CommandId } from "../../../app/commands/command.types";
import type {
  CommandLineDefinition,
  CommandLineEntry,
  CommandLineResult as ParseResult,
} from "../../../app/commands/commandLine/commandLine.types";
import { THEMES } from "../../../design-system/themes/themes";
import { getToday } from "../../../shared/calendarDate";
import type { EventDraft } from "../../events/eventOverlay.types";
import { isWritableCalendar, parseDateArgument, parseNewEvent } from "./commandLineArguments";
import type { CommandLineContext } from "./commandLineArguments";
import { CUSTOM_DAY_COUNTS, getViewCommand } from "./calendarViews";

export type CommandLineAction =
  | { type: "command"; id: CommandId }
  | { type: "goto"; date: Date }
  | { type: "create"; draft: EventDraft }
  | { type: "theme"; theme: string }
  | { type: "sync" };

export type CommandLineResult = ParseResult<CommandLineAction>;

export type { CommandLineEntry };

const SIMPLE_COMMANDS: Readonly<Record<string, { id: CommandId; description: string }>> = {
  today: { id: "calendar.today", description: "Go to today" },
  day: { id: getViewCommand("day"), description: "Day view" },
  week: { id: getViewCommand("week"), description: "Week view" },
  month: { id: getViewCommand("month"), description: "Month view" },
  new: { id: "event.create", description: "New event" },
  sidebar: { id: "sidebar.toggle", description: "Toggle the sidebar" },
  help: { id: "help.open", description: "Keyboard shortcuts" },
  settings: { id: "settings.open", description: "Open settings" },
};

const VIEW_USAGE = `view ${CUSTOM_DAY_COUNTS[0]}–${CUSTOM_DAY_COUNTS[CUSTOM_DAY_COUNTS.length - 1]}`;

export const COMMAND_LINE_ENTRIES: readonly CommandLineEntry[] = [
  ...Object.entries(SIMPLE_COMMANDS).map(([name, { description }]) => ({
    name,
    usage: name,
    description,
  })),
  { name: "goto", usage: "goto DD.MM", description: "Go to a date" },
  { name: "view", usage: VIEW_USAGE, description: "Custom day view" },
  { name: "theme", usage: "theme name", description: "Change the theme" },
  { name: "sync", usage: "sync", description: "Synchronize accounts" },
];

const VIEW_NAMES = ["day", "week", "month", ...CUSTOM_DAY_COUNTS.map(String)];

const DEFAULT_CONTEXT = (): CommandLineContext => ({
  calendars: [],
  duration: 60,
  today: getToday(),
});

function tokenize(input: string): string[] {
  return input.replace(/^\s*:/, "").trim().split(/\s+/).filter(Boolean);
}

function completions(
  prefix: string,
  values: readonly string[],
  typed: string,
  description: string,
): CommandLineEntry[] {
  return values
    .filter((value) => value.toLowerCase().startsWith(typed.toLowerCase()))
    .map((value) => ({ name: `${prefix}${value}`, usage: `${prefix}${value}`, description }));
}

export function suggestCommands(
  input: string,
  context: CommandLineContext = DEFAULT_CONTEXT(),
): CommandLineEntry[] {
  const line = input.replace(/^\s*:/, "").trimStart();
  const [name = ""] = tokenize(line);
  const argument = line.slice(name.length + 1);
  const hasArgument = line.length > name.length;

  if (hasArgument && name === "theme") {
    return completions(
      "theme ",
      THEMES.map(({ id }) => id),
      argument,
      "Theme",
    );
  }

  if (hasArgument && name === "view") {
    return completions("view ", VIEW_NAMES, argument, "View");
  }

  const at = line.lastIndexOf("@");

  if (name === "new" && at >= 0) {
    return completions(
      line.slice(0, at + 1),
      context.calendars.filter(isWritableCalendar).map((calendar) => calendar.name),
      line.slice(at + 1),
      "Calendar",
    );
  }

  return COMMAND_LINE_ENTRIES.filter((entry) => entry.name.startsWith(name.toLowerCase()));
}

export function parseCommandLine(
  input: string,
  context: CommandLineContext = DEFAULT_CONTEXT(),
): CommandLineResult {
  const [name, ...args] = tokenize(input);
  const key = name?.toLowerCase();

  if (!key) {
    return { ok: false, message: "Type a command." };
  }

  if (key === "new" && args.length > 0) {
    const result = parseNewEvent(args, context);

    return result.ok ? { ok: true, action: { type: "create", draft: result.draft } } : result;
  }

  if (key === "view" && args.length === 1 && ["day", "week", "month"].includes(args[0])) {
    return { ok: true, action: { type: "command", id: SIMPLE_COMMANDS[args[0]].id } };
  }

  const simple = Object.prototype.hasOwnProperty.call(SIMPLE_COMMANDS, key)
    ? SIMPLE_COMMANDS[key]
    : undefined;

  if (simple) {
    return args.length === 0
      ? { ok: true, action: { type: "command", id: simple.id } }
      : { ok: false, message: `:${key} takes no arguments.` };
  }

  if (key === "sync") {
    return args.length === 0
      ? { ok: true, action: { type: "sync" } }
      : { ok: false, message: ":sync takes no arguments." };
  }

  if (key === "theme") {
    const wanted = args.join(" ").toLowerCase();
    const theme = THEMES.find(({ id, label }) => id === wanted || label.toLowerCase() === wanted);

    return theme
      ? { ok: true, action: { type: "theme", theme: theme.id } }
      : { ok: false, message: "Unknown theme. Press Tab to complete a name." };
  }

  if (key === "goto") {
    const date =
      args.length === 1 && /^\d/.test(args[0]) ? parseDateArgument(args[0], context.today) : null;

    return date
      ? { ok: true, action: { type: "goto", date } }
      : { ok: false, message: "Use :goto DD.MM or YYYY-MM-DD with a real date." };
  }

  if (key === "view") {
    const count = Number(args[0]);
    const valid = args.length === 1 && CUSTOM_DAY_COUNTS.some((item) => item === count);

    return valid
      ? {
          ok: true,
          action: {
            type: "command",
            id: getViewCommand(count as (typeof CUSTOM_DAY_COUNTS)[number]),
          },
        }
      : { ok: false, message: "Use :view day, week, month or 2 to 6." };
  }

  return { ok: false, message: `Unknown command: ${key}` };
}

export function createCalendarCommandLine(
  context: Omit<CommandLineContext, "today">,
): CommandLineDefinition<CommandLineAction> {
  const current = () => ({ ...context, today: getToday() });

  return {
    parse: (input) => parseCommandLine(input, current()),
    suggest: (input) => suggestCommands(input, current()),
  };
}
