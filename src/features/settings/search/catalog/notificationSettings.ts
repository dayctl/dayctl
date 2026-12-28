import {
  ALERT_HISTORY_OPTIONS,
  MISSED_REMINDER_OPTIONS,
  SNOOZE_OPTIONS,
} from "../../utils/settingsOptions";
import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

const advanced = true;

export const NOTIFICATION_SETTINGS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.nativeAlerts, "notifications", "Alerts", "macOS notifications", {
    description: "Banners from macOS, also when the calendar window is closed.",
    keywords: ["alerts", "reminders", "banner", "native"],
  }),
  definition(SETTINGS_SEARCH_IDS.notificationPermission, "notifications", "Alerts", "Permission", {
    keywords: ["allow notifications", "denied", "system settings"],
  }),
  definition(SETTINGS_SEARCH_IDS.inAppAlerts, "notifications", "Alerts", "In-app alerts", {
    description:
      "Shown inside the calendar window while it is in front, or when macOS cannot notify you.",
    keywords: ["calendar window", "reminders", "snackbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.alertSound, "notifications", "Alerts", "Play a sound", {
    keywords: ["silent", "mute", "notification sound"],
  }),
  definition(SETTINGS_SEARCH_IDS.testNotification, "notifications", "Alerts", "Test notification", {
    keywords: ["try", "check"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.defaultReminders,
    "notifications",
    "Reminders for new events",
    "Events with a time",
    { keywords: ["default reminder", "alarm", "notify before"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.allDayReminders,
    "notifications",
    "Reminders for new events",
    "All-day events",
    { keywords: ["default reminder", "alarm"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.showMenuBar,
    "notifications",
    "Menu bar",
    "Show calendar in the menu bar",
    {
      description: "dayctl keeps running when you close its window.",
      keywords: ["status item", "tray", "upcoming events", "popover"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.menuBarCountdown,
    "notifications",
    "Menu bar",
    "Time until the next event",
    { advanced, keywords: ["countdown", "status item"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.runInBackground,
    "notifications",
    "Delivery",
    "Keep running when the window is closed",
    { advanced, description: "Quit dayctl to stop it.", keywords: ["background", "close"] },
  ),
  definition(
    SETTINGS_SEARCH_IDS.syncedReminders,
    "notifications",
    "Delivery",
    "Reminders from connected calendars",
    {
      advanced,
      description: "Google Calendar pop-ups and CalDAV alarms.",
      keywords: ["google", "caldav", "sync", "alarm"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.alertDetails, "notifications", "Delivery", "Show event details", {
    advanced,
    description: "When off, notifications hide the title and location.",
    keywords: ["privacy", "lock screen", "title"],
  }),
  definition(SETTINGS_SEARCH_IDS.snoozeMinutes, "notifications", "Delivery", "Snooze for", {
    advanced,
    options: SNOOZE_OPTIONS.map(({ label }) => label),
    keywords: ["remind again", "later"],
  }),
  definition(SETTINGS_SEARCH_IDS.missedReminders, "notifications", "Delivery", "Missed reminders", {
    advanced,
    description: "From when your Mac was asleep or dayctl was not running.",
    options: MISSED_REMINDER_OPTIONS.map(({ label }) => label),
    keywords: ["late", "overdue", "sleep"],
  }),
  definition(SETTINGS_SEARCH_IDS.alertHistory, "notifications", "Delivery", "Keep history", {
    advanced,
    options: ALERT_HISTORY_OPTIONS.map(({ label }) => label),
    keywords: ["notification history", "retention"],
  }),
];
