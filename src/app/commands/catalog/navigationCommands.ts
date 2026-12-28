import type { CommandDefinition, CommandId } from "../command.types";

export const NAVIGATION_COMMAND_DEFINITIONS = {
  "calendar.today": {
    label: "Go to today",
    category: "Navigate",
    names: ["today"],
    keywords: ["now", "current date"],
  },
  "calendar.goto": {
    label: "Go to date",
    category: "Navigate",
    names: ["goto", "go"],
    keywords: ["jump", "week", "month", "year", "time"],
    argument: { kind: "date", name: "date", prompt: "Type a date, week, month or time" },
  },
  "calendar.nextPeriod": {
    label: "Next period",
    category: "Navigate",
    names: ["next"],
    keywords: ["forward"],
  },
  "calendar.previousPeriod": {
    label: "Previous period",
    category: "Navigate",
    names: ["prev", "previous"],
    keywords: ["back"],
  },
  "calendar.nextMonth": { label: "Next month", category: "Navigate" },
  "calendar.previousMonth": {
    label: "Previous month",
    category: "Navigate",
    keywords: ["last month"],
  },
  "calendar.open": {
    label: "Open calendar",
    category: "Navigate",
    keywords: ["home"],
  },
  "calendar.view": {
    label: "Change view",
    category: "View",
    names: ["view"],
    argument: { kind: "choice", name: "day|week|month|2-6", prompt: "Choose a view" },
    palette: false,
  },
  "calendar.view.day": { label: "Day view", category: "View", keywords: ["daily"] },
  "calendar.view.2days": { label: "2 days view", category: "View" },
  "calendar.view.3days": { label: "3 days view", category: "View" },
  "calendar.view.4days": { label: "4 days view", category: "View" },
  "calendar.view.5days": { label: "5 days view", category: "View", keywords: ["work week"] },
  "calendar.view.6days": { label: "6 days view", category: "View" },
  "calendar.view.week": { label: "Week view", category: "View", keywords: ["weekly"] },
  "calendar.view.month": { label: "Month view", category: "View", keywords: ["monthly"] },
} satisfies Partial<Record<CommandId, CommandDefinition>>;
