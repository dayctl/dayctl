import type { CommandId, CommandOutput } from "../../../app/commands/command.types";
import type { CommandAliases } from "../../../app/commands/commandAliases";
import {
  COMMAND_IDS,
  COMMAND_SHORTHANDS,
  getCommandDefinition,
  getCommandUsage,
} from "../../../app/commands/commandCatalog";
import type { ConfigurationFileController } from "../../../app/configuration/useConfigurationFile";
import type { UpdateState } from "../../../app/updates/update.types";
import { getUpdateStatusLabel } from "../../../app/updates/updatePresentation";
import type { DateFormat } from "../../../shared/dateFormat";
import type { TimeFormat } from "../../../shared/formatters";
import type { CalendarAccount } from "../../accounts/account.types";
import type { Calendar } from "../../calendars/calendar.types";
import { getCalendarLabels, isWritableCalendar } from "../../calendars/calendarLabels";
import { groupCalendars } from "../../calendars/groupCalendars";
import type { ChangelogRelease } from "../../changelog/changelog.types";
import { formatLastSync } from "../../settings/utils/formatLastSync";

const ACCOUNT_STATUS: Readonly<Record<CalendarAccount["status"], string>> = {
  connected: "Connected",
  offline: "Offline",
  attention: "Needs attention",
  revoked: "Needs to be connected again",
};

function count(total: number, noun: string): string {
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
          calendar.visible ? "Shown" : "Hidden",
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

export function getConfigurationReport({
  error,
  issues,
  file,
}: Pick<ConfigurationFileController, "error" | "issues" | "file">): CommandOutput {
  const rows = [
    ...(error ? [{ term: "File", detail: error.message }] : []),
    ...issues.map(({ message }) => ({ term: message })),
  ];

  return {
    title: "Configuration",
    description:
      rows.length === 0
        ? "The configuration file is valid."
        : `${count(rows.length, "problem")} found. Other settings still apply.`,
    rows: rows.length === 0 && file ? [{ term: "File", detail: file }] : rows,
  };
}

export function getVersionReport(
  version: string | null,
  releases: readonly ChangelogRelease[],
): CommandOutput {
  const release = releases.find((item) => item.version === version);

  return {
    title: version ? `dayctl ${version}` : "dayctl",
    description: release ? "What’s new in this version." : "No release notes for this version.",
    rows: (release?.entries ?? []).map(({ type, description }) => ({
      term: type,
      detail: description,
    })),
  };
}

export function getDiagnosticsReport({
  version,
  configuration,
  update,
  updatesSupported,
  profile,
  aliasCount,
  bindingCount,
  calendars,
  accounts,
}: {
  version: string | null;
  configuration: Pick<ConfigurationFileController, "supported" | "error" | "issues">;
  update: UpdateState;
  updatesSupported: boolean;
  profile: string;
  aliasCount: number;
  bindingCount: number;
  calendars: readonly Calendar[];
  accounts: readonly CalendarAccount[];
}): CommandOutput {
  const problems = configuration.issues.length + (configuration.error ? 1 : 0);
  const attention = accounts.filter(
    ({ status, syncError, conflictCount }) =>
      status !== "connected" || syncError || conflictCount > 0,
  ).length;
  const waiting = accounts.reduce((total, { pendingCount }) => total + pendingCount, 0);

  return {
    title: "Diagnostics",
    rows: [
      { term: "Version", detail: version ?? "Unknown" },
      {
        term: "Updates",
        detail: !updatesSupported
          ? "Not available in this build"
          : update.status === "idle"
            ? "Not checked yet"
            : getUpdateStatusLabel(update),
      },
      {
        term: "Configuration",
        detail: !configuration.supported
          ? "Not available in this build"
          : problems === 0
            ? "Valid"
            : count(problems, "problem"),
      },
      {
        term: "Keyboard",
        detail: `${profile === "vim" ? "Vim" : "Standard"} profile, ${count(bindingCount, "custom shortcut")}, ${count(aliasCount, "custom name")}`,
      },
      {
        term: "Calendars",
        detail: `${calendars.length}, ${calendars.filter(({ visible }) => visible).length} shown`,
      },
      {
        term: "Accounts",
        detail: attention
          ? `${accounts.length}, ${attention} need attention`
          : String(accounts.length),
      },
      { term: "Waiting to sync", detail: count(waiting, "change") },
    ],
  };
}
