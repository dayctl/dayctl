import type { CommandId, CommandOutput } from "../../../app/commands/command.types";
import type { CommandAliases } from "../../../app/commands/commandAliases";
import {
  COMMAND_IDS,
  COMMAND_SHORTHANDS,
  getCommandDefinition,
  getCommandUsage,
} from "../../../app/commands/commandCatalog";
import type { DateFormat } from "../../../shared/dateFormat";
import type { TimeFormat } from "../../../shared/formatters";
import type { CalendarAccount } from "../../accounts/account.types";
import type { Calendar } from "../../calendars/calendar.types";
import {
  getCalendarLabels,
  isCalendarShown,
  isWritableCalendar,
} from "../../calendars/calendarLabels";
import { groupCalendars } from "../../calendars/groupCalendars";
import { formatLastSync } from "../../settings/utils/formatLastSync";

const ACCOUNT_STATUS: Readonly<Record<CalendarAccount["status"], string>> = {
  connected: "Connected",
  offline: "Offline",
  attention: "Needs attention",
  revoked: "Needs to be connected again",
};

export function count(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? "" : "s"}`;
}

export function getHelpReport(
  id: CommandId | undefined,
  aliases: CommandAliases,
  shortcuts: Readonly<Record<string, string>>,
): CommandOutput {
  const named = COMMAND_IDS.filter((item) => getCommandDefinition(item).names);

  if (!id) {
    return {
      title: "Commands",
      description: "Type a command after a colon in the command line, or bind it to a shortcut.",
      rows: named.map((item) => {
        const definition = getCommandDefinition(item);

        return {
          term: getCommandUsage(definition.names![0], definition),
          detail: definition.label,
        };
      }),
    };
  }

  const definition = getCommandDefinition(id);
  const names = definition.names ?? [];
  const short = [...COMMAND_SHORTHANDS, ...Object.entries(aliases)].flatMap(([name, target]) =>
    names.some((item) => target === item || target.startsWith(`${item} `))
      ? [`${name} (${target})`]
      : [],
  );
  const other = [...names.slice(1), ...short].join(", ");

  return {
    title: definition.label,
    description: definition.argument?.prompt,
    rows: [
      ...(names[0] ? [{ term: "Usage", detail: getCommandUsage(names[0], definition) }] : []),
      ...(other ? [{ term: "Other names", detail: other }] : []),
      ...(shortcuts[id] ? [{ term: "Shortcut", detail: shortcuts[id] }] : []),
    ],
  };
}

export function getCalendarListReport(calendars: readonly Calendar[]): CommandOutput {
  const labels = getCalendarLabels(calendars);

  return {
    title: "Calendars",
    rows: groupCalendars(calendars).flatMap((group) =>
      group.calendars.map((calendar) => ({
        term: labels.get(calendar.id)!,
        detail: [
          isCalendarShown(calendar) ? "Shown" : "Hidden",
          calendar.isDefault && "default",
          !isWritableCalendar(calendar) && "read-only",
          group.account ?? group.provider,
        ]
          .filter(Boolean)
          .join(", "),
      })),
    ),
  };
}

export function getSyncReport(
  accounts: readonly CalendarAccount[],
  dateFormat: DateFormat,
  timeFormat: TimeFormat,
): CommandOutput {
  return {
    title: "Sync status",
    description: accounts.length === 0 ? "No accounts are connected." : undefined,
    rows: accounts.map((account) => ({
      term: account.email,
      detail: [
        account.syncError ?? ACCOUNT_STATUS[account.status],
        account.lastSyncedAt
          ? `last synced ${formatLastSync(account.lastSyncedAt, dateFormat, timeFormat)}`
          : "not synced yet",
        account.pendingCount > 0 && `${count(account.pendingCount, "change")} waiting`,
        account.conflictCount > 0 && count(account.conflictCount, "conflict"),
      ]
        .filter(Boolean)
        .join(", "),
    })),
  };
}
