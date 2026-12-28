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
  definition(SETTINGS_SEARCH_IDS.layoutPreset, "workspace", "Layout", "Layout", {
    advanced,
    description: "A starting point for the arrangement below.",
    options: LAYOUT_PRESET_OPTIONS.map(({ label }) => label),
    keywords: ["preset", "workspace", "focus", "classic", "essential"],
  }),
  definition(SETTINGS_SEARCH_IDS.sidebarPosition, "workspace", "Sidebar", "Sidebar position", {
    advanced,
    options: SIDEBAR_POSITION_OPTIONS.map(({ label }) => label),
    keywords: ["left", "right", "side"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.activityIndicators,
    "workspace",
    "Sidebar",
    "Activity indicators",
    {
      advanced,
      description: "Mark days with events in the small calendar.",
      keywords: ["dots", "mini calendar", "events"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.showToolbar, "workspace", "Calendar", "Show toolbar", {
    advanced,
    keywords: ["header", "hide toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showScheduledTime, "workspace", "Calendar", "Scheduled time", {
    advanced,
    description: "Show the hours booked in the visible days.",
    keywords: ["workload", "toolbar"],
  }),
  definition(SETTINGS_SEARCH_IDS.showContextPanel, "workspace", "Calendar", "Show context panel", {
    advanced,
    description: "The day agenda and selected event details.",
    keywords: ["right panel", "details", "agenda"],
  }),
  definition(SETTINGS_SEARCH_IDS.showStatusBar, "workspace", "Calendar", "Status bar", {
    advanced,
    description: "Keyboard mode and hints.",
    keywords: ["footer", "hide"],
  }),
];
