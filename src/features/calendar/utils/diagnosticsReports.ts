import type { CommandOutput } from "../../../app/commands/command.types";
import type { ConfigurationFileController } from "../../../app/configuration/configurationFile.types";
import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarAccount } from "../../accounts/account.types";
import { getUpdateStatusLabel } from "../../../app/updates/updatePresentation";
import type { UpdateState } from "../../../app/updates/update.types";
import type { ChangelogRelease } from "../../changelog/changelog.types";
import { count } from "./commandReports";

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
