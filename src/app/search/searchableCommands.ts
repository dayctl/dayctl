import type { CommandId } from "../commands/command.types";

export interface SearchableCommand {
  id: CommandId;
  aliases: readonly string[];
}

export const SEARCHABLE_COMMANDS: readonly SearchableCommand[] = [
  {
    id: "event.create",
    aliases: ["new", "add", "appointment", "create event"],
  },
  {
    id: "calendar.today",
    aliases: ["today", ":today", "now", "current date"],
  },
  {
    id: "calendar.view.day",
    aliases: ["day view", "daily"],
  },
  {
    id: "calendar.view.week",
    aliases: ["week view", "weekly"],
  },
  {
    id: "calendar.view.month",
    aliases: ["month view", "monthly"],
  },
  {
    id: "calendar.nextPeriod",
    aliases: ["next", "forward", "next period"],
  },
  {
    id: "calendar.previousPeriod",
    aliases: ["previous", "back", "previous period"],
  },
  {
    id: "sidebar.toggle",
    aliases: ["sidebar", "panel", "toggle sidebar"],
  },
  {
    id: "settings.open",
    aliases: ["settings", "preferences", "configuration"],
  },
  {
    id: "help.open",
    aliases: ["help", "keyboard shortcuts", "keybindings"],
  },
  { id: "event.edit", aliases: ["edit", "modify", "change event"] },
  { id: "event.copy", aliases: ["copy", "duplicate"] },
  { id: "event.paste", aliases: ["paste", "duplicate here"] },
  { id: "event.focus", aliases: ["find event", "select event", "jump to event"] },
  { id: "calendar.nextMonth", aliases: ["next month"] },
  { id: "calendar.previousMonth", aliases: ["previous month", "last month"] },
  { id: "calendar.open", aliases: ["calendar", "home"] },
  { id: "appearance.system", aliases: ["theme", "automatic", "match system"] },
  { id: "appearance.light", aliases: ["theme", "light mode", "bright"] },
  { id: "appearance.dark", aliases: ["theme", "dark mode", "night"] },
  { id: "keyboard.customize", aliases: ["shortcuts", "keybindings", "remap", "hotkeys"] },
  { id: "keyboard.standard", aliases: ["keymap", "non-vim", "normal keys"] },
  { id: "keyboard.vim", aliases: ["keymap", "modal", "hjkl"] },
  {
    id: "updates.check",
    aliases: ["update", "version", "check for updates"],
  },
];
