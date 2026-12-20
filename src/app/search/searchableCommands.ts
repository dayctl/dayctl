import type { CommandId } from "../commands/command.types";

export type CommandGroup = "Events" | "Navigate" | "View" | "Appearance" | "Application";

export interface SearchableCommand {
  id: CommandId;
  group: CommandGroup;
  aliases: readonly string[];
}

export const SEARCHABLE_COMMANDS: readonly SearchableCommand[] = [
  { id: "view.toggleStatusBar", group: "View", aliases: ["status bar", "footer"] },
  { id: "view.toggleCursor", group: "View", aliases: ["cursor", "keyboard cursor"] },
  { id: "search.open", group: "Navigate", aliases: ["find", "search events"] },
  {
    id: "event.create",
    group: "Events",
    aliases: ["new", "add", "appointment", "create event"],
  },
  {
    id: "calendar.today",
    group: "Navigate",
    aliases: ["today", ":today", "now", "current date"],
  },
  {
    id: "calendar.view.day",
    group: "View",
    aliases: ["day view", "daily"],
  },
  {
    id: "calendar.view.week",
    group: "View",
    aliases: ["week view", "weekly"],
  },
  {
    id: "calendar.view.month",
    group: "View",
    aliases: ["month view", "monthly"],
  },
  {
    id: "calendar.nextPeriod",
    group: "Navigate",
    aliases: ["next", "forward", "next period"],
  },
  {
    id: "calendar.previousPeriod",
    group: "Navigate",
    aliases: ["previous", "back", "previous period"],
  },
  {
    id: "sidebar.toggle",
    group: "View",
    aliases: ["sidebar", "panel", "toggle sidebar"],
  },
  {
    id: "settings.open",
    group: "Application",
    aliases: ["settings", "preferences", "configuration"],
  },
  {
    id: "help.open",
    group: "Application",
    aliases: ["help", "keyboard shortcuts", "keybindings"],
  },
  { id: "event.edit", group: "Events", aliases: ["edit", "modify", "change event"] },
  { id: "event.copy", group: "Events", aliases: ["copy", "duplicate"] },
  { id: "event.paste", group: "Events", aliases: ["paste", "duplicate here"] },
  { id: "event.focus", group: "Events", aliases: ["find event", "select event", "jump to event"] },
  { id: "calendar.nextMonth", group: "Navigate", aliases: ["next month"] },
  { id: "calendar.previousMonth", group: "Navigate", aliases: ["previous month", "last month"] },
  { id: "calendar.open", group: "Navigate", aliases: ["calendar", "home"] },
  { id: "appearance.system", group: "Appearance", aliases: ["theme", "automatic", "match system"] },
  { id: "appearance.light", group: "Appearance", aliases: ["theme", "light mode", "bright"] },
  { id: "appearance.dark", group: "Appearance", aliases: ["theme", "dark mode", "night"] },
  {
    id: "keyboard.customize",
    group: "Application",
    aliases: ["shortcuts", "keybindings", "remap", "hotkeys"],
  },
  { id: "keyboard.standard", group: "Application", aliases: ["keymap", "non-vim", "normal keys"] },
  { id: "keyboard.vim", group: "Application", aliases: ["keymap", "modal", "hjkl"] },
  {
    id: "updates.check",
    group: "Application",
    aliases: ["update", "version", "check for updates"],
  },
];
