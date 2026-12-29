import { DATE_FORMAT_OPTIONS, TIME_FORMAT_OPTIONS } from "../../utils/settingsOptions";
import { STARTUP_WORKSPACE_OPTIONS } from "../../utils/taskSettingsOptions";
import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

export const GENERAL_SETTINGS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.launchAtLogin, "general", "Startup", "Launch at login", {
    keywords: ["startup", "open at login"],
  }),
  definition(SETTINGS_SEARCH_IDS.startupWorkspace, "general", "Startup", "Open dayctl in", {
    options: STARTUP_WORKSPACE_OPTIONS.map(({ label }) => label),
    keywords: ["workspace", "calendar", "tasks"],
  }),
  definition(SETTINGS_SEARCH_IDS.restoreSession, "general", "Startup", "Return to the last date", {
    description: "Otherwise dayctl opens on today.",
    keywords: ["remember", "restore last session", "resume", "selected date"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.restoreWindow,
    "general",
    "Startup",
    "Restore window size and position",
    { keywords: ["window restoration", "geometry"] },
  ),
  definition(SETTINGS_SEARCH_IDS.dateFormat, "general", "Date and time", "Date format", {
    options: DATE_FORMAT_OPTIONS.map(({ label }) => label),
    keywords: ["regional", "dates"],
  }),
  definition(SETTINGS_SEARCH_IDS.timeFormat, "general", "Date and time", "Time format", {
    options: TIME_FORMAT_OPTIONS.map(({ label }) => label),
    keywords: ["regional", "12-hour", "24-hour", "clock"],
  }),
  definition(SETTINGS_SEARCH_IDS.accounts, "accounts", "Accounts", "Calendar accounts", {
    keywords: ["connect", "Google", "CalDAV", "synchronization"],
  }),
];
