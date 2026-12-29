import type { Command, CommandId, CommandRegistry } from "../../../app/commands/command.types";
import type { Preferences } from "../../../app/preferences/preferenceDefaults";
import {
  EVENT_STYLE_OPTIONS,
  LAYOUT_PRESET_OPTIONS,
  MOTION_OPTIONS,
} from "../../settings/utils/settingsOptions";
import { createScaleCommands } from "./calendarScaleCommands";
import { choose, createAccentCommand, createThemeCommand } from "./calendarThemeCommands";

export interface PreferenceCommandContext {
  preferences: Preferences;
  darkMode: boolean;
  update: (patch: Partial<Preferences>) => void;
}

type ToggleKey = {
  [Key in keyof Preferences]: Preferences[Key] extends boolean ? Key : never;
}[keyof Preferences];

const PREFERENCE_TOGGLES: Partial<Record<CommandId, ToggleKey>> = {
  "view.toggleStatusBar": "showStatusBar",
  "view.toggleCursor": "showCursor",
  "view.toggleToolbar": "showToolbar",
  "view.toggleContextPanel": "showContextPanel",
  "view.toggleGridLines": "showGridLines",
  "view.toggleWeekNumbers": "showWeekNumbers",
  "view.togglePastEvents": "dimPastEvents",
  "view.toggleScheduledTime": "showScheduledTime",
  "menuBar.toggle": "showMenuBar",
};

const VISIBILITY = ["toggle", "show", "hide"];
const SWITCH = ["toggle", "on", "off"];

export function createToggleCommand(
  visible: boolean,
  toggle: () => void,
  words: readonly string[] = VISIBILITY,
): Command {
  return {
    options: () =>
      words.map((value) => ({ value, label: `${value.charAt(0).toUpperCase()}${value.slice(1)}` })),
    execute: (_, argument) => {
      const wanted = [undefined, words[0]].includes(argument) ? !visible : argument === words[1];

      if (wanted !== visible) toggle();
    },
  };
}

export function createPreferenceCommands(context: PreferenceCommandContext): CommandRegistry {
  const { preferences, update } = context;
  const { sidebarSections } = preferences;
  const timeline = sidebarSections.some(({ id, visible }) => id === "timeline" && visible);

  return {
    ...Object.fromEntries(
      Object.entries(PREFERENCE_TOGGLES).map(([id, key]) => [
        id,
        createToggleCommand(
          preferences[key],
          () => update({ [key]: !preferences[key] }),
          key === "dimPastEvents" ? SWITCH : VISIBILITY,
        ),
      ]),
    ),
    "view.toggleTimeline": createToggleCommand(timeline, () =>
      update({
        sidebarSections: sidebarSections.map((section) =>
          section.id === "timeline" ? { ...section, visible: !timeline } : section,
        ),
      }),
    ),
    ...createScaleCommands(context),
    "appearance.theme": createThemeCommand(context),
    "appearance.accent": createAccentCommand(context),
    "appearance.eventStyle": choose(
      EVENT_STYLE_OPTIONS,
      preferences.eventStyle,
      (label) => `Use ${label} event style`,
      (eventStyle) => update({ eventStyle }),
    ),
    "appearance.motion": choose(
      MOTION_OPTIONS,
      preferences.motion,
      (label) => `Use ${label} motion`,
      (motion) => update({ motion }),
    ),
    "appearance.layout": choose(
      LAYOUT_PRESET_OPTIONS,
      preferences.layoutPreset,
      (label) => `Use ${label} layout`,
      (layoutPreset) => update({ layoutPreset }),
    ),
    "keyboard.profile": choose(
      [
        { value: "standard", label: "Standard" },
        { value: "vim", label: "Vim" },
      ],
      preferences.vimEnabled ? "vim" : "standard",
      (label) => `Use ${label} keyboard profile`,
      (profile) => update({ vimEnabled: profile === "vim" }),
    ),
  };
}
