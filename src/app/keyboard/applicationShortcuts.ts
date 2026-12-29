import type { CommandId } from "../commands/command.types";

export interface ApplicationShortcut {
  command: CommandId;
  key: string;
  description: string;
}

export const SETTINGS_SHORTCUT: ApplicationShortcut = {
  command: "settings.open",
  key: ",",
  description: "Open settings",
};

export const PALETTE_SHORTCUT: ApplicationShortcut = {
  command: "palette.open",
  key: "k",
  description: "Command palette",
};

export const CALENDAR_SHORTCUT: ApplicationShortcut = {
  command: "calendar.open",
  key: "1",
  description: "Open calendar",
};

export const TASKS_SHORTCUT: ApplicationShortcut = {
  command: "tasks.open",
  key: "2",
  description: "Open tasks",
};

export const SETTINGS_SEARCH_SHORTCUT = {
  key: "/",
  description: "Search settings",
} as const;

export const APPLICATION_SHORTCUTS: readonly ApplicationShortcut[] = [
  SETTINGS_SHORTCUT,
  PALETTE_SHORTCUT,
  CALENDAR_SHORTCUT,
  TASKS_SHORTCUT,
];

export function matchesApplicationShortcut(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
  apple: boolean,
): ApplicationShortcut | null {
  const primary = apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;

  if (!primary || event.altKey || event.shiftKey) {
    return null;
  }

  return APPLICATION_SHORTCUTS.find((shortcut) => shortcut.key === event.key.toLowerCase()) ?? null;
}

export function formatApplicationShortcut(shortcut: ApplicationShortcut, apple: boolean): string {
  const key = shortcut.key.toUpperCase();
  return apple ? `⌘${key}` : `Ctrl+${key}`;
}
