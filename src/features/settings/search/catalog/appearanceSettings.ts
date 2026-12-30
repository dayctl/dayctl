import { THEMES } from "../../../../design-system/themes/themes";
import {
  ACCENT_OPTIONS,
  APP_ICON_OPTIONS,
  MOTION_OPTIONS,
  APPEARANCE_OPTIONS,
  CALENDAR_FONT_SIZE_OPTIONS,
  FONT_OPTIONS,
  INTERFACE_FONT_SIZE_OPTIONS,
  INTERFACE_SCALE_OPTIONS,
  DENSITY_OPTIONS,
  EVENT_STYLE_OPTIONS,
  RADIUS_OPTIONS,
  SIDEBAR_MATERIAL_OPTIONS,
} from "../../utils/settingsOptions";
import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

const advanced = true;

export const APPEARANCE_SETTINGS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.colorMode, "appearance", "Color mode", "Color mode", {
    options: APPEARANCE_OPTIONS.map(({ label }) => label),
    keywords: ["light", "dark", "system default"],
  }),
  definition(SETTINGS_SEARCH_IDS.interfaceScale, "appearance", "Interface", "Interface scale", {
    description: "Makes everything in dayctl larger or smaller.",
    options: INTERFACE_SCALE_OPTIONS.map(({ label }) => label),
    keywords: ["zoom", "size", "bigger", "larger", "smaller", "magnify", "ui scale"],
  }),
  definition(SETTINGS_SEARCH_IDS.accent, "appearance", "Color", "Accent color", {
    options: ACCENT_OPTIONS.map(({ label }) => label),
    keywords: ["highlight", "system accent"],
  }),
  definition(SETTINGS_SEARCH_IDS.coloredIcons, "appearance", "Color", "Colored icons", {
    description: "Give each task view its own icon color.",
    keywords: ["semantic", "sidebar", "tasks"],
  }),
  definition(SETTINGS_SEARCH_IDS.customAccent, "appearance", "Color", "Custom accent color", {
    advanced,
    keywords: ["highlight", "hex", "color picker", "custom color"],
  }),
  definition(SETTINGS_SEARCH_IDS.sidebarMaterial, "appearance", "Color", "Sidebar background", {
    options: SIDEBAR_MATERIAL_OPTIONS.map(({ label }) => label),
    keywords: ["translucent", "transparency", "material", "vibrancy", "glass"],
  }),
  definition(SETTINGS_SEARCH_IDS.appIcon, "appearance", "App icon", "App icon", {
    description: "Shown while dayctl is running.",
    options: APP_ICON_OPTIONS.map(({ label }) => label),
    keywords: ["dock", "logo", "brand"],
  }),
  definition(SETTINGS_SEARCH_IDS.eventStyle, "appearance", "Events", "Event style", {
    options: EVENT_STYLE_OPTIONS.map(({ label }) => label),
    keywords: ["soft", "solid", "outline", "minimal", "classic", "appearance"],
  }),
  definition(SETTINGS_SEARCH_IDS.dimPastEvents, "appearance", "Events", "Dim past events", {
    keywords: ["past", "ended", "fade", "opacity"],
  }),
  definition(SETTINGS_SEARCH_IDS.animations, "appearance", "Motion", "Animations", {
    description: "Reduce Motion in macOS always turns animations off.",
    options: MOTION_OPTIONS.map(({ label }) => label),
    keywords: ["motion", "transitions", "animation", "reduce motion", "intensity"],
  }),
  definition(SETTINGS_SEARCH_IDS.theme, "appearance", "Themes", "Light theme", {
    advanced,
    description: "The palette used in light mode.",
    options: [...new Set(THEMES.flatMap(({ label, names }) => [label, names.light, names.dark]))],
    keywords: ["theme", "palette", "colors", "color scheme"],
  }),
  definition(SETTINGS_SEARCH_IDS.darkTheme, "appearance", "Themes", "Dark theme", {
    advanced,
    description: "The palette used in dark mode.",
    options: [...new Set(THEMES.flatMap(({ label, names }) => [label, names.dark]))],
    keywords: ["theme", "palette", "colors", "dark"],
  }),
  definition(SETTINGS_SEARCH_IDS.fontFamily, "appearance", "Typography", "Interface font", {
    advanced,
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["font family", "typeface", "system default", "jetbrains mono"],
  }),
  definition(SETTINGS_SEARCH_IDS.fontSize, "appearance", "Typography", "Interface font size", {
    advanced,
    options: INTERFACE_FONT_SIZE_OPTIONS.map(({ label }) => label),
    keywords: ["text size", "scale"],
  }),
  definition(SETTINGS_SEARCH_IDS.calendarFont, "appearance", "Typography", "Calendar font", {
    advanced,
    options: FONT_OPTIONS.map(({ label }) => label),
    keywords: ["font family", "typeface", "grid", "events"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.calendarFontSize,
    "appearance",
    "Typography",
    "Calendar font size",
    {
      advanced,
      options: CALENDAR_FONT_SIZE_OPTIONS.map(({ label }) => label),
      keywords: ["text size", "event text", "time labels"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.density, "appearance", "Spacing and shape", "Density", {
    advanced,
    options: DENSITY_OPTIONS.map(({ label }) => label),
    keywords: ["compact", "spacing", "comfortable"],
  }),
  definition(SETTINGS_SEARCH_IDS.radius, "appearance", "Spacing and shape", "Corner radius", {
    advanced,
    options: RADIUS_OPTIONS.map(({ label }) => label),
    keywords: ["rounded", "square", "corners"],
  }),
];
