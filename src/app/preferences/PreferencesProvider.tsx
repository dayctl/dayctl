import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { parseVisibleHours } from "./visibleHours";
import { useAppearanceTokens } from "./useAppearanceTokens";
import { useInterfaceScale } from "./useInterfaceScale";
import { useSidebarMaterial } from "./useSidebarMaterial";
import { useSystemAppearance } from "./useSystemAppearance";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";
import { findLayoutPreset } from "../layouts/layoutPresets";
import { useConfigurationFile } from "../configuration/useConfigurationFile";
import type { ConfigurationFileController } from "../configuration/configurationFile.types";

import { loadPreferences, savePreferences } from "./preferences";
import { DEFAULT_PREFERENCES } from "./preferenceDefaults";
import type { Preferences } from "./preferenceDefaults";

const UNAVAILABLE_CONFIGURATION: ConfigurationFileController = {
  file: null,
  error: null,
  issues: [],
  recovered: false,
  unsaved: false,
  supported: false,
  reload: () => Promise.resolve(),
  open: () => Promise.resolve(),
  reveal: () => Promise.resolve(),
  exportFile: () => Promise.resolve(),
  importText: () => Promise.resolve(),
  reset: () => Promise.resolve(),
  resetKey: () => undefined,
  persist: () => undefined,
};

export interface PreferencesController {
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
  configuration: ConfigurationFileController;
  system: SystemAppearance | null;
}

const PreferencesContext = createContext<PreferencesController>({
  preferences: DEFAULT_PREFERENCES,
  update: () => undefined,
  configuration: UNAVAILABLE_CONFIGURATION,
  system: null,
});

function normalize(patch: Partial<Preferences>, current: Preferences): Partial<Preferences> {
  const expanded =
    patch.layoutPreset === undefined
      ? patch
      : { ...findLayoutPreset(patch.layoutPreset)?.preferences, ...patch };

  if (expanded.visibleHours === undefined) {
    return expanded;
  }

  const next = parseVisibleHours(expanded.visibleHours);
  const previous = current.visibleHours;
  const unchanged =
    previous.fullDay === next.fullDay &&
    previous.startHour === next.startHour &&
    previous.endHour === next.endHour;

  return { ...expanded, visibleHours: unchanged ? previous : next };
}

interface PreferencesProviderProps {
  ownsLastView?: boolean;
  hasSidebar?: boolean;
  children: ReactNode;
}

export function PreferencesProvider({
  ownsLastView = true,
  hasSidebar = true,
  children,
}: PreferencesProviderProps) {
  const [preferences, setPreferences] = useState(loadPreferences);
  const latest = useRef(preferences);
  const persist = useRef(UNAVAILABLE_CONFIGURATION.persist);

  const commit = useCallback(
    (next: Preferences) => {
      latest.current = next;
      setPreferences(next);
      savePreferences(ownsLastView ? next : { ...next, lastView: loadPreferences().lastView });
    },
    [ownsLastView],
  );

  const apply = useCallback(
    (next: Preferences) => {
      if (next !== latest.current) commit(next);
    },
    [commit],
  );

  const update = useCallback(
    (patch: Partial<Preferences>) => {
      const current = latest.current;
      const normalized = normalize(patch, current);
      const changed = (Object.keys(normalized) as (keyof Preferences)[]).some(
        (key) => normalized[key] !== current[key],
      );

      if (!changed) {
        return;
      }

      const next = { ...current, ...normalized };

      commit(next);
      persist.current(Object.keys(normalized) as (keyof Preferences)[], current, next);
    },
    [commit],
  );

  const configuration = useConfigurationFile({ latest, apply });

  useEffect(() => {
    persist.current = configuration.persist;
  }, [configuration.persist]);

  const system = useSystemAppearance();

  useAppearanceTokens(preferences, system);
  useInterfaceScale(preferences.interfaceScale);
  useSidebarMaterial(preferences, hasSidebar ? system : null);

  const value = useMemo(
    () => ({ preferences, update, configuration, system }),
    [preferences, update, configuration, system],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesController {
  return useContext(PreferencesContext);
}
