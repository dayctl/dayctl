import { useState } from "react";

import { clampPanelWidth } from "../../design-system/components/resizeLimits";

export const SETTINGS_NAVIGATION_WIDTH = { default: 188, min: 152, max: 248, step: 12 } as const;

const STORAGE_KEY = "dayctl.settingsNavigation.v1";

function load() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return clampPanelWidth(stored ? Number(stored) : undefined, SETTINGS_NAVIGATION_WIDTH);
  } catch {
    return SETTINGS_NAVIGATION_WIDTH.default;
  }
}

export function useSettingsNavigationWidth() {
  const [width, setWidth] = useState(load);

  function resize(next: number) {
    const clamped = clampPanelWidth(next, SETTINGS_NAVIGATION_WIDTH);
    setWidth(clamped);
    try {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    } catch {
      return;
    }
  }

  return [width, resize] as const;
}
