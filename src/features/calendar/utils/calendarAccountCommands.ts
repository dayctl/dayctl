import type { CommandOption, CommandRegistry } from "../../../app/commands/command.types";
import type { CalendarAccountsController } from "../../accounts/account.types";
import type { Calendar, CalendarUpdate, UserCalendarGroup } from "../../calendars/calendar.types";
import type { CalendarSetup } from "../../calendars/setup/calendarSetupContext";
import type { CalendarGroupActions } from "../../calendars/calendarGroupActions";
import { PROVIDER_TEXT } from "../../calendars/calendarProviders";
import { getCalendarLabels, isWritableCalendar } from "../../calendars/calendarLabels";
import { groupCalendars } from "../../calendars/groupCalendars";

export interface AccountCommandContext {
  calendars: readonly Calendar[];
  updateCalendar: (change: CalendarUpdate) => Promise<boolean>;
  accounts: CalendarAccountsController | null;
  groups?: readonly UserCalendarGroup[];
  groupActions?: CalendarGroupActions | null;
  setup?: CalendarSetup | null;
}

export function getCalendarOptions(
  calendars: readonly Calendar[],
  describe: (calendar: Calendar) => Partial<CommandOption> = () => ({}),
): CommandOption[] {
  const labels = getCalendarLabels(calendars);

  return groupCalendars(calendars).flatMap((group) =>
    group.calendars.map((calendar) => ({
      value: calendar.id,
      label: calendar.name,
      input: labels.get(calendar.id),
      group: group.account ? `${group.provider}, ${group.account}` : group.provider,
      color: calendar.color,
      ...describe(calendar),
    })),
  );
}

export function createAccountCommands({
  calendars,
  updateCalendar,
  accounts,
  groups = [],
  groupActions = null,
  setup = null,
}: AccountCommandContext): CommandRegistry {
  const enabled = calendars.length > 0;
  const unavailable = "No calendars are loaded yet.";
  const labels = getCalendarLabels(calendars);
  const visibility = () =>
    getCalendarOptions(calendars, ({ id, visible, groupVisible }) => ({
      detail: !visible ? "Hidden" : groupVisible === false ? "Hidden with its group" : "Shown",
      title: `${visible ? "Hide" : "Show"} ${labels.get(id)}`,
    }));
  const setVisible = (id: string | undefined, next: (visible: boolean) => boolean) => {
    const calendar = calendars.find((item) => item.id === id);

    if (calendar && next(calendar.visible) !== calendar.visible) {
      void updateCalendar({ id: calendar.id, visible: next(calendar.visible) });
    }
  };
  const connected = accounts?.accounts ?? [];

  async function synchronize(accountId?: string) {
    for (const { id } of connected) {
      if (!accountId || accountId === id) await accounts?.synchronize(id);
    }
  }

  return {
    "calendars.toggle": {
      enabled,
      unavailable,
      options: visibility,
      execute: (_, id) => setVisible(id, (visible) => !visible),
    },
    "calendars.show": {
      enabled,
      unavailable,
      options: visibility,
      execute: (_, id) => setVisible(id, () => true),
    },
    "calendars.hide": {
      enabled,
      unavailable,
      options: visibility,
      execute: (_, id) => setVisible(id, () => false),
    },
    "calendars.default": {
      enabled,
      unavailable,
      options: () =>
        getCalendarOptions(calendars.filter(isWritableCalendar), ({ isDefault }) => ({
          selected: isDefault,
        })),
      execute: (_, id) => {
        const calendar = calendars.find((item) => item.id === id);

        if (calendar && isWritableCalendar(calendar)) {
          void updateCalendar({ id: calendar.id, isDefault: true });
        }
      },
    },
    "calendars.add": {
      enabled: setup !== null,
      execute: () => setup?.open(),
    },
    "calendars.import": {
      enabled: setup?.canImport ?? false,
      unavailable: "Importing is only available in the installed app.",
      execute: () => setup?.open({ id: "import" }),
    },
    "calendars.export": {
      enabled: enabled && Boolean(setup?.exportCalendar),
      unavailable: enabled ? "Exporting is only available in the installed app." : unavailable,
      options: () => getCalendarOptions(calendars.filter(({ accessLost }) => !accessLost)),
      execute: (_, id) => {
        if (id) setup?.exportCalendar?.(id, "ics");
      },
    },
    "calendars.newGroup": {
      enabled: groupActions !== null,
      resolve: (text) => {
        const name = text.trim();

        return name && name.length <= 80
          ? { ok: true, value: name, description: `Create ${name}` }
          : { ok: false, message: "Enter a name between 1 and 80 characters." };
      },
      execute: (_, name) => {
        if (name) void groupActions?.create(name);
      },
    },
    "calendars.toggleGroup": {
      enabled: groupActions !== null && groups.length > 0,
      unavailable: "There are no calendar groups yet.",
      options: () =>
        groups.map(({ id, name, visible }) => ({
          value: id,
          label: name,
          detail: visible ? "Shown" : "Hidden",
        })),
      execute: (_, id) => {
        const group = groups.find((item) => item.id === id);

        if (group) void groupActions?.update({ id: group.id, visible: !group.visible });
      },
    },
    "sync.run": {
      enabled: connected.length > 0 && accounts?.operation === null,
      unavailable:
        connected.length > 0
          ? "Another account operation is still running."
          : "Add an account in Settings first.",
      options: () =>
        connected.map(({ id, email, provider }) => ({
          value: id,
          label: email,
          title: `Sync ${email}`,
          detail: PROVIDER_TEXT[provider].name,
        })),
      execute: (_, id) => void synchronize(id),
    },
  };
}
