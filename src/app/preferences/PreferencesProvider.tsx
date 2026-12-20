import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { parseVisibleHours } from "./visibleHours";
import { applyTheme } from "../../design-system/themes/applyTheme";
import { applyFont } from "../../design-system/typography/applyFont";

import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from "./preferences";
import type { Preferences } from "./preferences";

export interface PreferencesController {
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
}

const PreferencesContext = createContext<PreferencesController>({
  preferences: DEFAULT_PREFERENCES,
  update: () => undefined,
});

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(loadPreferences);
  const latest = useRef(preferences);

  const update = useCallback((patch: Partial<Preferences>) => {
    const current = latest.current;

    const normalized: Partial<Preferences> =
      patch.visibleHours === undefined
        ? patch
        : {
            ...patch,
            visibleHours: parseVisibleHours(patch.visibleHours),
          };

    if (normalized.visibleHours) {
      const previous = current.visibleHours;
      const next = normalized.visibleHours;

      if (
        previous.fullDay === next.fullDay &&
        previous.startHour === next.startHour &&
        previous.endHour === next.endHour
      ) {
        normalized.visibleHours = previous;
      }
    }

    const changed = (Object.keys(normalized) as (keyof Preferences)[]).some(
      (key) => normalized[key] !== current[key],
    );

    if (!changed) {
      return;
    }

    const next = { ...current, ...normalized };

    latest.current = next;
    setPreferences(next);
    savePreferences(next);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = preferences.appearance;
  }, [preferences.appearance]);

  useLayoutEffect(() => applyTheme(preferences.theme), [preferences.theme]);

  useLayoutEffect(() => applyFont(preferences.font), [preferences.font]);

  useLayoutEffect(
    () => applyFont(preferences.calendarFont, "calendarFont"),
    [preferences.calendarFont],
  );

  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const scale = (size: number, base: number) => String(size / base);

    style.setProperty("--ui-font-scale", scale(preferences.fontSize, DEFAULT_PREFERENCES.fontSize));
    style.setProperty(
      "--calendar-font-scale",
      scale(preferences.calendarFontSize, DEFAULT_PREFERENCES.calendarFontSize),
    );
  }, [preferences.fontSize, preferences.calendarFontSize]);

  useLayoutEffect(() => {
    document.documentElement.dataset.motion = preferences.motion;
  }, [preferences.motion]);

  const value = useMemo(() => ({ preferences, update }), [preferences, update]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesController {
  return useContext(PreferencesContext);
}
