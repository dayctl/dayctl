import { vi } from "vitest";
import { createRegistryCommandLine } from "../../../app/commands/commandLine/registryCommandLine";
import type { CommandAliases } from "../../../app/commands/commandAliases";
import type { CommandRegistry } from "../../../app/commands/command.types";
import { DEFAULT_PREFERENCES } from "../../../app/preferences/preferenceDefaults";
import type { Calendar } from "../../calendars/calendar.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { createAccountCommands } from "./calendarAccountCommands";
import { createDateCommand } from "./calendarDateCommand";
import type { DateCommandContext } from "./calendarDateCommand";
import { createEventCommands } from "./calendarEventCommands";
import { createPreferenceCommands } from "./calendarPreferenceCommands";

export const calendar = (id: string, name: string, changes: Partial<Calendar> = {}): Calendar => ({
  id,
  name,
  color: "#456789",
  source: "local",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: null,
  accountEmail: null,
  ...changes,
});

export const calendars = [
  calendar("p", "Personal"),
  calendar("t", "Team calendar", {
    source: "google",
    accountId: "a",
    accountEmail: "a@example.com",
  }),
  calendar("h", "Holidays", { accessLevel: "reader" }),
];
export const dates: DateCommandContext = {
  today: new Date(2026, 11, 7),
  selected: new Date(2026, 11, 9),
  format: "DD.MM.YYYY",
  timeFormat: "24h",
  weekStart: 1,
};

export function setup(aliases: CommandAliases = {}) {
  const go = vi.fn();
  const create = vi.fn();
  const updateCalendar = vi.fn(() => Promise.resolve(true));
  const updatePreferences = vi.fn();
  const groupActions = {
    create: vi.fn(),
    update: vi.fn(),
    reorder: vi.fn(),
    remove: vi.fn(),
    assign: vi.fn(),
    place: vi.fn(),
  };
  const setup = { open: vi.fn(), canImport: true, exportCalendar: vi.fn() };
  const simple = { execute: vi.fn() };
  const registry: CommandRegistry = {
    ...createEventCommands({
      overlay: { state: { mode: "closed" }, create } as unknown as EventOverlayController,
      selectedEvent: null,
      writableCalendarIds: new Set(["p"]),
      selectedDate: new Date(2026, 11, 9),
      minute: 540,
      duration: 45,
      pastedDraft: null,
      busy: false,
      copy: vi.fn(),
      reschedule: {} as Parameters<typeof createEventCommands>[0]["reschedule"],
      focus: {} as Parameters<typeof createEventCommands>[0]["focus"],
      openEventHints: () => false,
      eventHintsEnabled: false,
      calendars,
      dates,
      onReveal: vi.fn(),
    }),
    ...createPreferenceCommands({
      preferences: DEFAULT_PREFERENCES,
      darkMode: true,
      update: updatePreferences,
    }),
    ...createAccountCommands({
      calendars,
      updateCalendar,
      accounts: null,
      groups: [{ id: "g", name: "Work", collapsed: false, visible: true }],
      groupActions,
      setup,
    }),
    "calendar.goto": createDateCommand(dates, go),
    "calendar.today": simple,
    "calendar.view": {
      ...simple,
      options: () => ["day", "2", "week", "month"].map((value) => ({ value, label: value })),
    },
    "application.help": simple,
    "help.open": simple,
  };
  const line = createRegistryCommandLine(registry, aliases);
  const run = (input: string) => {
    const result = line.parse(input);

    if (result.ok) registry[result.action.id]?.execute(undefined, result.action.argument);

    return result;
  };
  const names = (input: string) => line.suggest(input).map(({ name }) => name);

  return { line, run, names, go, create, updateCalendar, updatePreferences, groupActions, setup };
}
