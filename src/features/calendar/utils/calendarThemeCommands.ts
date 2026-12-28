import type { Command, CommandOption } from "../../../app/commands/command.types";
import { resolveAccentSource, chooseAccentSource } from "../../../app/preferences/accent";
import { resolveChoice } from "../../../app/commands/commandArguments";
import {
  APPEARANCES,
  THEME_ACCENT,
  SYSTEM_ACCENT,
  AUTOMATIC_ACCENT,
} from "../../../app/preferences/preferenceOptions";
import { parseAccent } from "../../../app/preferences/preferenceParsing";
import { THEMES } from "../../../design-system/themes/themes";
import { ACCENT_OPTIONS } from "../../settings/utils/settingsOptions";
import type { PreferenceCommandContext } from "./calendarPreferenceCommands";

export function createThemeCommand({
  preferences,
  darkMode,
  update,
}: PreferenceCommandContext): Command {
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

export function createAccentCommand({
  preferences,
  darkMode,
  update,
}: PreferenceCommandContext): Command {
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

export function choose<T extends string>(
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
