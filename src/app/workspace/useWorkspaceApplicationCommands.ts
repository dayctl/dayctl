import { useState } from "react";
import { changelog } from "virtual:dayctl-changelog";

import type { CommandId, CommandOutput, CommandRegistry } from "../commands/command.types";
import { COMMAND_IDS, getCommandDefinition } from "../commands/commandCatalog";
import { usePreferences } from "../preferences/PreferencesProvider";
import { useDarkMode } from "../preferences/useActiveTheme";
import { useKeymap } from "../keyboard/useKeymap";
import { useUpdates } from "../updates/useUpdates";
import { getAppInfo } from "../../platform/tauri/appInfo";
import { useOptionalCalendarAccounts } from "../../features/accounts/hooks/CalendarAccountsProvider";
import { useCalendarSetup } from "../../features/calendars/setup/calendarSetupContext";
import type { useCalendars } from "../../features/calendars/useCalendars";
import { createAccountCommands } from "../../features/calendar/utils/calendarAccountCommands";
import { createPreferenceCommands } from "../../features/calendar/utils/calendarPreferenceCommands";
import { createReminderCommands } from "../../features/calendar/utils/calendarReminderCommands";
import { useReminders } from "../../features/reminders/reminderContext";
import {
  getCalendarListReport,
  getHelpReport,
  getSyncReport,
} from "../../features/calendar/utils/commandReports";
import { getDiagnosticsReport } from "../../features/calendar/utils/diagnosticsReports";
import { getVersionReport } from "../../features/calendar/utils/diagnosticsReports";
import { getConfigurationReport } from "../../features/calendar/utils/diagnosticsReports";

type Report =
  | { id: "help"; command?: CommandId }
  | { id: "calendars" | "sync" | "configuration" }
  | { id: "version" | "diagnostics"; version: string | null }
  | { id: "message"; output: CommandOutput };

interface WorkspaceApplicationCommandsOptions {
  calendars: ReturnType<typeof useCalendars>;
  installationLocked: boolean;
  openShortcuts: () => void;
  openNextEvent: () => Promise<void>;
}

export function useWorkspaceApplicationCommands({
  calendars: { calendars, update: updateCalendar, groups, groupActions },
  installationLocked,
  openShortcuts,
  openNextEvent,
}: WorkspaceApplicationCommandsOptions) {
  const updates = useUpdates();
  const reminders = useReminders();
  const accounts = useOptionalCalendarAccounts();
  const setup = useCalendarSetup();
  const { preferences, update, configuration } = usePreferences();
  const { profile, aliases, custom, shortcuts } = useKeymap();
  const darkMode = useDarkMode(preferences);
  const [report, setReport] = useState<Report | null>(null);
  const configurable = {
    enabled: configuration.supported,
    unavailable: "The configuration file is only available in the installed app.",
  };

  async function showVersioned(id: "version" | "diagnostics") {
    const version = await getAppInfo().then(
      (info) => info.version,
      () => null,
    );

    setReport({ id, version });
  }

  function showFailure(title: string, task: Promise<void>) {
    task.catch((error: unknown) => {
      const message =
        typeof error === "object" && error !== null && "message" in error
          ? String(error.message)
          : "Something went wrong.";

      showOutput({ title, description: message, rows: [] });
    });
  }

  function showOutput(output: CommandOutput) {
    setReport({ id: "message", output });
  }

  function getOutput(): CommandOutput | null {
    switch (report?.id) {
      case undefined:
        return null;
      case "help":
        return getHelpReport(report.command, aliases, shortcuts);
      case "calendars":
        return getCalendarListReport(calendars);
      case "sync":
        return getSyncReport(
          accounts?.accounts ?? [],
          preferences.dateFormat,
          preferences.timeFormat,
        );
      case "configuration":
        return getConfigurationReport(configuration);
      case "version":
        return getVersionReport(report.version, changelog);
      case "diagnostics":
        return getDiagnosticsReport({
          version: report.version,
          configuration,
          update: updates.state,
          updatesSupported: updates.supported,
          profile,
          aliasCount: Object.keys(aliases).length,
          bindingCount: custom.length,
          calendars,
          accounts: accounts?.accounts ?? [],
        });
      case "message":
        return report.output;
    }
  }

  const commands: CommandRegistry = {
    ...createPreferenceCommands({ preferences, darkMode, update }),
    ...createAccountCommands({
      calendars,
      updateCalendar,
      accounts,
      groups,
      groupActions,
      setup,
    }),
    ...createReminderCommands({
      reminders,
      snoozeMinutes: preferences.snoozeMinutes,
      run: showFailure,
    }),
    "event.openNext": { execute: () => showFailure("Next event", openNextEvent()) },
    "calendars.list": { execute: () => setReport({ id: "calendars" }) },
    "sync.status": { execute: () => setReport({ id: "sync" }) },
    "updates.check": {
      enabled: updates.supported && !installationLocked,
      unavailable: updates.supported
        ? "An update is being installed."
        : "Updates are only available in the installed app.",
      execute: () => void updates.check(),
    },
    "config.open": {
      ...configurable,
      execute: () => showFailure("Configuration", configuration.open()),
    },
    "config.reveal": {
      ...configurable,
      execute: () => showFailure("Configuration", configuration.reveal()),
    },
    "config.reload": {
      ...configurable,
      execute: () => void configuration.reload(),
    },
    "config.validate": {
      ...configurable,
      execute: () => void configuration.reload().then(() => setReport({ id: "configuration" })),
    },
    "config.export": {
      ...configurable,
      execute: () => showFailure("Configuration", configuration.exportFile()),
    },
    "application.version": { execute: () => void showVersioned("version") },
    "application.diagnostics": { execute: () => void showVersioned("diagnostics") },
    "application.help": {
      options: () =>
        COMMAND_IDS.flatMap((id) => {
          const { names, label } = getCommandDefinition(id);

          return (names ?? []).map((name) => ({ value: id, label, input: name }));
        }),
      execute: (_, id) => {
        const command = COMMAND_IDS.find((item) => item === id);

        if (command) setReport({ id: "help", command });
        else openShortcuts();
      },
    },
    "application.commands": { execute: () => setReport({ id: "help" }) },
    "application.quit": { execute: () => void updates.requestQuit() },
  };

  return { commands, output: getOutput(), showOutput, closeOutput: () => setReport(null) };
}
