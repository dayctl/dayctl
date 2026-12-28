import type { Preferences } from "../preferences/preferenceDefaults";
import type { LayoutPreset } from "../preferences/preferenceOptions";

export type LayoutPresetPreferences = Pick<
  Preferences,
  | "sidebarPosition"
  | "showToolbar"
  | "showContextPanel"
  | "showStatusBar"
  | "showGridLines"
  | "density"
  | "eventStyle"
>;

export interface LayoutPresetDefinition {
  id: LayoutPreset;
  label: string;
  description: string;
  preferences: LayoutPresetPreferences;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
}

export const LAYOUT_PRESET_DEFINITIONS: readonly LayoutPresetDefinition[] = [
  {
    id: "workspace",
    label: "Workspace",
    description: "Navigation sidebar, toolbar and an optional context panel.",
    preferences: {
      sidebarPosition: "left",
      showToolbar: true,
      showContextPanel: false,
      showStatusBar: true,
      showGridLines: true,
      density: "comfortable",
      eventStyle: "soft",
    },
    sidebarCollapsed: false,
    sidebarWidth: 256,
  },
  {
    id: "essential",
    label: "Essential",
    description: "A slim sidebar and a calendar-first workspace.",
    preferences: {
      sidebarPosition: "left",
      showToolbar: true,
      showContextPanel: false,
      showStatusBar: false,
      showGridLines: true,
      density: "comfortable",
      eventStyle: "soft",
    },
    sidebarCollapsed: false,
    sidebarWidth: 200,
  },
  {
    id: "focus",
    label: "Focus",
    description: "A distraction-free calendar driven from the keyboard.",
    preferences: {
      sidebarPosition: "left",
      showToolbar: false,
      showContextPanel: false,
      showStatusBar: true,
      showGridLines: true,
      density: "comfortable",
      eventStyle: "minimal",
    },
    sidebarCollapsed: true,
    sidebarWidth: 256,
  },
  {
    id: "classic",
    label: "Classic",
    description: "The familiar dayctl layout with dense calendar rendering.",
    preferences: {
      sidebarPosition: "left",
      showToolbar: true,
      showContextPanel: false,
      showStatusBar: true,
      showGridLines: true,
      density: "compact",
      eventStyle: "classic",
    },
    sidebarCollapsed: false,
    sidebarWidth: 256,
  },
];

export function findLayoutPreset(id: unknown): LayoutPresetDefinition | undefined {
  return LAYOUT_PRESET_DEFINITIONS.find((preset) => preset.id === id);
}

export function layoutPresetMatching(
  preferences: LayoutPresetPreferences,
): LayoutPreset | undefined {
  return LAYOUT_PRESET_DEFINITIONS.find((preset) =>
    (Object.keys(preset.preferences) as (keyof LayoutPresetPreferences)[]).every(
      (key) => preset.preferences[key] === preferences[key],
    ),
  )?.id;
}
