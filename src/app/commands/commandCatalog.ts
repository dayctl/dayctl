import type { CommandArgument, CommandDefinition, CommandId } from "./command.types";

const visibility: CommandArgument = {
  kind: "choice",
  name: "show|hide|toggle",
  prompt: "Show or hide",
  optional: true,
  searchable: false,
};

const calendar: CommandArgument = {
  kind: "choice",
  name: "calendar",
  prompt: "Choose a calendar",
};

const CATALOG: Readonly<Record<CommandId, CommandDefinition>> = {
  "event.create": {
    label: "New event",
    category: "Events",
    names: ["new"],
    keywords: ["add", "appointment", "create event"],
    argument: {
      kind: "text",
      name: "date time title @calendar",
      prompt: "Describe the event",
      optional: true,
    },
  },
  "event.open": {
    label: "Open event details",
    category: "Events",
    names: ["open"],
    keywords: ["show event"],
  },
  "event.edit": {
    label: "Edit selected event",
    category: "Events",
    names: ["edit"],
    keywords: ["modify", "change event", "rename event"],
  },
  "event.duplicate": {
    label: "Duplicate selected event",
    category: "Events",
    names: ["duplicate"],
    keywords: ["clone", "repeat event"],
  },
  "event.move": {
    label: "Move selected event",
    category: "Events",
    names: ["move", "reschedule"],
    keywords: ["change date", "postpone"],
    argument: { kind: "date", name: "date", prompt: "Move to a date or time" },
  },
  "event.changeCalendar": {
    label: "Change calendar of selected event",
    category: "Events",
    names: ["calendar move"],
    keywords: ["transfer event"],
    argument: { ...calendar, searchable: false },
  },
  "event.copy": {
    label: "Copy selected event",
    category: "Events",
    names: ["copy"],
  },
  "event.paste": {
    label: "Paste event at the cursor",
    category: "Events",
    names: ["paste"],
    keywords: ["duplicate here"],
  },
  "event.undo": {
    label: "Undo the last reschedule",
    category: "Events",
    names: ["undo"],
    keywords: ["revert move"],
  },
  "event.delete": {
    label: "Delete selected event",
    category: "Events",
    names: ["delete"],
    keywords: ["remove event"],
  },
  "search.open": {
    label: "Search events",
    category: "Events",
    names: ["find", "search"],
    argument: { kind: "text", name: "words", prompt: "Search events", optional: true },
  },
  "event.focus": {
    label: "Select a visible event",
    category: "Events",
    keywords: ["find event", "select event", "jump to event"],
  },
  "calendar.today": {
    label: "Go to today",
    category: "Navigate",
    names: ["today"],
    keywords: ["now", "current date"],
  },
  "calendar.goto": {
    label: "Go to date",
    category: "Navigate",
    names: ["goto", "go"],
    keywords: ["jump", "week", "month", "year", "time"],
    argument: { kind: "date", name: "date", prompt: "Type a date, week, month or time" },
  },
  "calendar.nextPeriod": {
    label: "Next period",
    category: "Navigate",
    names: ["next"],
    keywords: ["forward"],
  },
  "calendar.previousPeriod": {
    label: "Previous period",
    category: "Navigate",
    names: ["prev", "previous"],
    keywords: ["back"],
  },
  "calendar.nextMonth": { label: "Next month", category: "Navigate" },
  "calendar.previousMonth": {
    label: "Previous month",
    category: "Navigate",
    keywords: ["last month"],
  },
  "calendar.open": {
    label: "Open calendar",
    category: "Navigate",
    keywords: ["home"],
  },
  "calendar.view": {
    label: "Change view",
    category: "View",
    names: ["view"],
    argument: { kind: "choice", name: "day|week|month|2-6", prompt: "Choose a view" },
    palette: false,
  },
  "calendar.view.day": { label: "Day view", category: "View", keywords: ["daily"] },
  "calendar.view.2days": { label: "2 days view", category: "View" },
  "calendar.view.3days": { label: "3 days view", category: "View" },
  "calendar.view.4days": { label: "4 days view", category: "View" },
  "calendar.view.5days": { label: "5 days view", category: "View", keywords: ["work week"] },
  "calendar.view.6days": { label: "6 days view", category: "View" },
  "calendar.view.week": { label: "Week view", category: "View", keywords: ["weekly"] },
  "calendar.view.month": { label: "Month view", category: "View", keywords: ["monthly"] },
  "calendars.toggle": {
    label: "Show or hide a calendar",
    category: "Calendars",
    names: ["calendar toggle"],
    argument: calendar,
  },
  "calendars.show": {
    label: "Show a calendar",
    category: "Calendars",
    names: ["calendar show"],
    argument: calendar,
    palette: false,
  },
  "calendars.hide": {
    label: "Hide a calendar",
    category: "Calendars",
    names: ["calendar hide"],
    argument: calendar,
    palette: false,
  },
  "calendars.default": {
    label: "Set the default calendar",
    category: "Calendars",
    names: ["calendar default"],
    keywords: ["new events"],
    argument: { ...calendar, searchable: false },
  },
  "calendars.list": {
    label: "List calendars",
    category: "Calendars",
    names: ["calendar list", "calendars"],
  },
  "sync.run": {
    label: "Sync calendars",
    category: "Calendars",
    names: ["sync"],
    keywords: ["refresh", "synchronize"],
    argument: { kind: "choice", name: "account", prompt: "Choose an account", optional: true },
  },
  "sync.status": {
    label: "Show sync status",
    category: "Calendars",
    names: ["sync status"],
    keywords: ["accounts", "last sync"],
  },
  "sidebar.toggle": {
    label: "Toggle the sidebar",
    category: "View",
    names: ["sidebar"],
    keywords: ["panel"],
    argument: visibility,
  },
  "view.toggleTimeline": {
    label: "Toggle timeline",
    category: "View",
    names: ["timeline"],
    argument: visibility,
  },
  "view.toggleContextPanel": {
    label: "Toggle context panel",
    category: "View",
    names: ["panel"],
    keywords: ["agenda", "details"],
    argument: visibility,
  },
  "view.toggleStatusBar": {
    label: "Toggle status bar",
    category: "View",
    names: ["statusbar"],
    keywords: ["footer"],
    argument: visibility,
  },
  "view.toggleToolbar": {
    label: "Toggle toolbar",
    category: "View",
    names: ["toolbar"],
    keywords: ["header"],
    argument: visibility,
  },
  "view.toggleWeekNumbers": {
    label: "Toggle week numbers",
    category: "View",
    names: ["weeknumbers"],
    argument: visibility,
  },
  "view.togglePastEvents": {
    label: "Toggle dimming of past events",
    category: "View",
    names: ["dim-past"],
    keywords: ["finished"],
    argument: { ...visibility, name: "on|off|toggle", prompt: "Dim past events" },
  },
  "view.toggleScheduledTime": {
    label: "Toggle scheduled time",
    category: "View",
    names: ["scheduled-time"],
    keywords: ["total hours"],
    argument: visibility,
  },
  "view.toggleGridLines": {
    label: "Toggle calendar grid lines",
    category: "View",
    names: ["grid"],
    keywords: ["separators"],
    argument: visibility,
  },
  "view.toggleCursor": {
    label: "Toggle keyboard cursor",
    category: "View",
    names: ["cursor"],
    argument: visibility,
  },
  "appearance.theme": {
    label: "Change theme",
    category: "Appearance",
    names: ["theme"],
    keywords: ["appearance", "colors"],
    argument: { kind: "choice", name: "theme", prompt: "Choose a theme or light and dark mode" },
  },
  "appearance.accent": {
    label: "Change accent color",
    category: "Appearance",
    names: ["accent"],
    keywords: ["highlight"],
    argument: { kind: "choice", name: "color|#RRGGBB", prompt: "Choose an accent color" },
  },
  "appearance.eventStyle": {
    label: "Change event style",
    category: "Appearance",
    names: ["style"],
    argument: { kind: "choice", name: "style", prompt: "Choose an event style" },
  },
  "appearance.motion": {
    label: "Change motion intensity",
    category: "Appearance",
    names: ["motion"],
    keywords: ["animation"],
    argument: { kind: "choice", name: "intensity", prompt: "Choose a motion intensity" },
  },
  "appearance.layout": {
    label: "Change layout",
    category: "Appearance",
    names: ["layout"],
    keywords: ["workspace", "zen"],
    argument: { kind: "choice", name: "layout", prompt: "Choose a layout" },
  },
  "settings.open": {
    label: "Settings",
    category: "Application",
    names: ["settings"],
    keywords: ["preferences", "options"],
    argument: { kind: "choice", name: "section", prompt: "Choose a section", optional: true },
  },
  "help.open": {
    label: "Keyboard shortcuts",
    category: "Application",
    names: ["shortcuts"],
    keywords: ["keybindings", "cheat sheet"],
  },
  "keyboard.customize": {
    label: "Customize keyboard shortcuts",
    category: "Application",
    keywords: ["keybindings", "remap", "hotkeys"],
  },
  "keyboard.profile": {
    label: "Change keyboard profile",
    category: "Application",
    names: ["keymap"],
    keywords: ["modal", "hjkl"],
    argument: { kind: "choice", name: "standard|vim", prompt: "Choose a keyboard profile" },
  },
  "commandLine.open": {
    label: "Open the command line",
    category: "Application",
    keywords: ["terminal"],
  },
  "config.open": {
    label: "Open configuration file",
    category: "Application",
    names: ["config open", "config"],
    keywords: ["toml"],
  },
  "config.reveal": {
    label: "Show configuration file in Finder",
    category: "Application",
    names: ["config reveal"],
    keywords: ["directory", "folder", "toml"],
  },
  "config.reload": {
    label: "Reload configuration file",
    category: "Application",
    names: ["config reload"],
    keywords: ["reread", "toml"],
  },
  "config.validate": {
    label: "Check configuration file",
    category: "Application",
    names: ["config validate"],
    keywords: ["validate", "problems", "toml"],
  },
  "config.export": {
    label: "Export configuration file",
    category: "Application",
    names: ["config export"],
    keywords: ["backup", "toml"],
  },
  "updates.check": {
    label: "Check for updates",
    category: "Application",
    names: ["update check", "update"],
    keywords: ["version"],
  },
  "application.version": {
    label: "Version and what’s new",
    category: "Application",
    names: ["version", "whatsnew"],
    keywords: ["about", "changelog", "release notes"],
  },
  "application.diagnostics": {
    label: "Show diagnostics",
    category: "Application",
    names: ["doctor"],
    keywords: ["status", "health", "problems"],
  },
  "application.commands": {
    label: "Show all commands",
    category: "Application",
    names: ["commands"],
    keywords: ["help", "command line"],
  },
  "application.help": {
    label: "Help for a command",
    category: "Application",
    names: ["help"],
    argument: {
      kind: "choice",
      name: "command",
      prompt: "Without a command, opens the keyboard shortcuts",
      optional: true,
      searchable: false,
    },
    palette: false,
  },
  "application.quit": {
    label: "Quit dayctl",
    category: "Application",
    names: ["quit"],
    keywords: ["exit"],
  },
  "palette.open": { label: "Command palette", category: "Application", palette: false },
  "calendar.nextDay": { label: "Next day", category: "Navigate", palette: false },
  "calendar.previousDay": { label: "Previous day", category: "Navigate", palette: false },
  "calendar.nextSlot": { label: "Next time slot", category: "Navigate", palette: false },
  "calendar.previousSlot": { label: "Previous time slot", category: "Navigate", palette: false },
  "calendar.firstSlot": { label: "First time slot", category: "Navigate", palette: false },
  "calendar.lastSlot": { label: "Last time slot", category: "Navigate", palette: false },
  "calendar.startOfMonth": { label: "Start of month", category: "Navigate", palette: false },
  "calendar.endOfMonth": { label: "End of month", category: "Navigate", palette: false },
  "event.next": { label: "Next event", category: "Events", palette: false },
  "event.previous": { label: "Previous event", category: "Events", palette: false },
  "event.escape": { label: "Cancel", category: "Application", palette: false },
  "selection.visual": { label: "Select a time range", category: "Events", palette: false },
  "selection.visualLine": { label: "Select whole days", category: "Events", palette: false },
  "selection.create": {
    label: "New event from the selection",
    category: "Events",
    palette: false,
  },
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
