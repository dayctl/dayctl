import { useLayoutEffect } from "react";

import { resolveAccent } from "./accent";
import { DEFAULT_PREFERENCES } from "./preferenceDefaults";
import { useActiveTheme } from "./useActiveTheme";
import type { Preferences } from "./preferenceDefaults";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";
import { applyTheme } from "../../design-system/themes/applyTheme";
import { applyFont } from "../../design-system/typography/applyFont";

export function useAppearanceTokens(
  preferences: Preferences,
  system: SystemAppearance | null,
): void {
  const {
    appearance,
    coloredIcons,
    taskBlockStyle,
    theme,
    darkTheme,
    font,
    calendarFont,
    fontSize,
    calendarFontSize,
    motion,
    dragTilt,
    density,
    showGridLines,
    eventStyle,
    dimPastEvents,
    radius,
  } = preferences;
  const accent = resolveAccent(preferences.accent, useActiveTheme(preferences), system);
  const reduceTransparency = system?.reduceTransparency ?? false;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = appearance;
  }, [appearance]);

  useLayoutEffect(() => applyTheme(theme, darkTheme, appearance), [theme, darkTheme, appearance]);

  useLayoutEffect(() => applyFont(font), [font]);

  useLayoutEffect(() => applyFont(calendarFont, "calendarFont"), [calendarFont]);

  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const scale = (size: number, base: number) => String(size / base);

    style.setProperty("--ui-font-scale", scale(fontSize, DEFAULT_PREFERENCES.fontSize));
    style.setProperty(
      "--calendar-font-scale",
      scale(calendarFontSize, DEFAULT_PREFERENCES.calendarFontSize),
    );
  }, [fontSize, calendarFontSize]);

  useLayoutEffect(() => {
    document.documentElement.dataset.reduceTransparency = String(reduceTransparency);
  }, [reduceTransparency]);

  useLayoutEffect(() => {
    document.documentElement.dataset.coloredIcons = String(coloredIcons);
    document.documentElement.dataset.taskBlocks = taskBlockStyle;
  }, [coloredIcons, taskBlockStyle]);

  useLayoutEffect(() => {
    document.documentElement.dataset.motion = motion;
    document.documentElement.dataset.dragTilt = String(dragTilt);
  }, [motion, dragTilt]);

  useLayoutEffect(() => {
    const root = document.documentElement;

    root.dataset.density = density;
    root.dataset.gridLines = String(showGridLines);
    root.dataset.eventStyle = eventStyle;
    root.dataset.dimPast = String(dimPastEvents);
    root.style.setProperty("--radius-base", `${radius}px`);

    if (accent) {
      root.dataset.accent = "custom";
      root.style.setProperty("--accent-custom", accent);
    } else {
      delete root.dataset.accent;
      root.style.removeProperty("--accent-custom");
    }
  }, [density, showGridLines, eventStyle, dimPastEvents, radius, accent]);
}
