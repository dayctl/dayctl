import type {
  Command,
  CommandId,
  CommandOption,
  CommandRegistry,
} from "../../../app/commands/command.types";
import { resolveChoice } from "../../../app/commands/commandArguments";
import { chooseAccentSource, resolveAccentSource } from "../../../app/preferences/accent";
import {
  APPEARANCES,
  AUTOMATIC_ACCENT,
  SYSTEM_ACCENT,
  THEME_ACCENT,
  parseAccent,
} from "../../../app/preferences/preferences";
import type { Preferences } from "../../../app/preferences/preferences";
import { THEMES } from "../../../design-system/themes/themes";
import {
  ACCENT_OPTIONS,
  EVENT_STYLE_OPTIONS,
  LAYOUT_PRESET_OPTIONS,
  MOTION_OPTIONS,
} from "../../settings/utils/settingsOptions";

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

function choose<T extends string>(
  items: readonly { value: T; label: string }[],
  selected: string,
  title: (label: string) => string,
  apply: (value: T) => void,
): Command {
  return {
    options: () =>
      items.map(({ value, label }) => ({
        value,
        label,
        title: title(label),
        selected: value === selected,
      })),
    execute: (_, argument) => {
      const item = items.find(({ value }) => value === argument);

      if (item) apply(item.value);
    },
  };
}

function createThemeCommand({ preferences, darkMode, update }: PreferenceCommandContext): Command {
  const current = darkMode ? preferences.darkTheme : preferences.theme;
  const options: CommandOption[] = [
    ...APPEARANCES.map((value) => ({
      value,
      label: `${value.charAt(0).toUpperCase()}${value.slice(1)} appearance`,
      title: `Use ${value} appearance`,
      group: "Mode",
      selected: preferences.appearance === value,
    })),
    ...THEMES.map(({ id, label }) => ({
      value: id,
      label,
      title: `Use ${label} theme`,
      group: darkMode ? "Dark theme" : "Light theme",
      selected: current === id,
    })),
  ];

  return {
    options: () => options,
    execute: (_, argument) => {
      const appearance = APPEARANCES.find((value) => value === argument);

      if (appearance) update({ appearance });
      else if (argument) update(darkMode ? { darkTheme: argument } : { theme: argument });
    },
  };
}

function createAccentCommand({ preferences, darkMode, update }: PreferenceCommandContext): Command {
  const theme = darkMode ? preferences.darkTheme : preferences.theme;
  const selected = resolveAccentSource(preferences.accent, theme);
  const options: CommandOption[] = [
    { value: AUTOMATIC_ACCENT, label: "Automatic" },
    { value: SYSTEM_ACCENT, label: "System" },
    { value: THEME_ACCENT, label: "Theme" },
    ...ACCENT_OPTIONS.map(({ value, label }) => ({
      value,
      label,
      input: label.toLowerCase(),
      color: value,
    })),
  ].map((option) => ({
    ...option,
    title: `Use ${option.label.toLowerCase()} accent color`,
    selected: option.value === selected,
  }));

  return {
    options: () => options,
    resolve: (text) => {
      const color = parseAccent(text, "");

      return color.startsWith("#")
        ? { ok: true, value: color, description: color }
        : resolveChoice(options, text);
    },
    execute: (_, argument) => {
      if (argument) update({ accent: chooseAccentSource(argument, theme) });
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
