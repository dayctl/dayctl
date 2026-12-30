import { LAYOUT_PRESET_OPTIONS, SIDEBAR_POSITION_OPTIONS } from "../../utils/settingsOptions";
import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

const advanced = true;

export const WORKSPACE_SETTINGS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.keymap, "keyboard", "Navigation", "Keymap", {
    advanced,
    options: ["Standard", "Vim"],
    keywords: ["keyboard navigation", "modal", "profile", "vim mode"],
  }),
  definition(SETTINGS_SEARCH_IDS.showCursor, "keyboard", "Navigation", "Keyboard cursor", {
    advanced,
    description: "Highlight the day and time that keys act on.",
    keywords: ["cursor visibility"],
  }),
  definition(SETTINGS_SEARCH_IDS.shortcutHints, "keyboard", "Navigation", "Shortcut hints", {
    advanced,
    description: "Show shortcuts in tooltips and the status bar.",
    keywords: ["tooltips", "status bar"],
  }),
  definition(SETTINGS_SEARCH_IDS.workspaceOrder, "workspace", "Workspaces", "Order", {
    description: "The order in the sidebar footer. Shortcuts stay the same.",
    keywords: ["calendar", "tasks", "switcher", "module"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.calendarSections,
    "workspace",
    "Calendar sidebar",
    "Calendar sections",
    { keywords: ["mini calendar", "timeline", "order", "hide"] },
  ),
  definition(SETTINGS_SEARCH_IDS.taskSections, "workspace", "Tasks sidebar", "Task sections", {
    keywords: ["views", "lists", "tags", "order", "hide"],
  }),
  definition(SETTINGS_SEARCH_IDS.resetWorkspace, "workspace", "Reset", "Reset workspace layout", {
    description:
      "Restores everything on this page and the task list layout. Tasks and events stay as they are.",
    keywords: ["default", "customize sidebar"],
  }),
  definition(SETTINGS_SEARCH_IDS.layoutPreset, "workspace", "Layout", "Layout", {
    description: "A starting point for the arrangement below.",
    options: LAYOUT_PRESET_OPTIONS.map(({ label }) => label),
    keywords: ["preset", "workspace", "focus", "classic", "essential"],
  }),
  definition(SETTINGS_SEARCH_IDS.sidebarPosition, "workspace", "Sidebar", "Sidebar position", {
    options: SIDEBAR_POSITION_OPTIONS.map(({ label }) => label),
    keywords: ["left", "right", "side"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.activityIndicators,
    "workspace",
    "Sidebar",
    "Activity indicators",
    {
      description: "Mark days with events in the small calendar.",
      keywords: ["dots", "mini calendar", "events"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.showToolbar, "workspace", "Calendar", "Show toolbar", {
    keywords: ["header", "hide toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showScheduledTime, "workspace", "Calendar", "Scheduled time", {
    description: "Show the hours booked in the visible days.",
    keywords: ["workload", "toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showContextPanel, "workspace", "Calendar", "Show context panel", {
    description: "The day agenda and selected event details.",
    keywords: ["right panel", "details", "agenda"],
  }),
  definition(SETTINGS_SEARCH_IDS.showStatusBar, "workspace", "Calendar", "Status bar", {
    description: "Keyboard mode and hints.",
    keywords: ["footer", "hide"],
  }),
];
