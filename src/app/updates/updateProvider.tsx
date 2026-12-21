import {
  useLayoutEffect,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { createUpdateCheckScheduler } from "./updateCheckScheduler";
import type { UpdateCheckScheduler } from "./updateCheckScheduler";
import { usePreferences } from "../preferences/PreferencesProvider";
import { getAppInfo } from "../../platform/tauri/appInfo";
import { quitApplication } from "../../platform/tauri/lifecycle";
import { createUpdateQuitController } from "./updateQuitController";
import { tauriUpdateBackend } from "../../platform/tauri/updater";
import { supportsAutomaticUpdates } from "./updatePolicy";
import { UpdateContext } from "./updateContext";
import { createUpdateManager } from "./updateManager";

export function UpdateProvider({ children }: { children: ReactNode }) {
  const { preferences } = usePreferences();
  const [supported, setSupported] = useState(false);
  const [manager] = useState(() => createUpdateManager(tauriUpdateBackend));
  const [quitController] = useState(() => createUpdateQuitController(manager, quitApplication));
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const automatic = useRef(preferences.automaticPatchUpdates);
  const installSafety = useRef<(() => (() => void) | null) | null>(null);
  const scheduler = useRef<UpdateCheckScheduler | null>(null);
  const state = useSyncExternalStore(
    (listener) => manager.subscribe(listener),
    () => manager.getSnapshot(),
    () => manager.getSnapshot(),
  );

  useLayoutEffect(() => {
    automatic.current = preferences.automaticPatchUpdates;
  }, [preferences.automaticPatchUpdates]);

  useEffect(() => {
    if (!supported || !preferences.automaticPatchUpdates || state.status !== "available") {
      return;
    }

    let active = true;

    void manager.downloadAutomaticPatch(() => active && automatic.current);

    return () => {
      active = false;
    };
  }, [supported, preferences.automaticPatchUpdates, state.status, manager]);

  useEffect(() => {
    const native = isTauri();
    if (!import.meta.env.PROD || !native) return undefined;

    let active = true;
    void getAppInfo().then(
      (info) =>
        active &&
        setSupported(supportsAutomaticUpdates(import.meta.env.PROD, native, info.platform)),
      () => active && setSupported(false),
    );
    return () => {
      active = false;
      void manager.dispose();
    };
  }, [manager]);

  const manualCheck = useCallback(async () => {
    setDismissedVersion(null);
    await scheduler.current?.request("manual");
  }, []);

  const download = useCallback(async () => {
    if (supported) {
      setDismissedVersion(null);
      await manager.download();
    }
  }, [manager, supported]);

  const install = useCallback(
    () =>
      quitController.isPending()
        ? Promise.resolve(false)
        : manager.install(() => installSafety.current?.() ?? null),
    [manager, quitController],
  );

  const requestQuit = useCallback(
    () =>
      quitController.request({
        supported,
        automaticPatchUpdates: () => automatic.current,
        acquireLock: () => installSafety.current?.() ?? null,
      }),
    [quitController, supported],
  );

  const registerInstallSafety = useCallback((guard: () => (() => void) | null) => {
    installSafety.current = guard;
    return () => {
      if (installSafety.current === guard) installSafety.current = null;
    };
  }, []);

  useEffect(() => {
    if (!supported) return;

    const checks = createUpdateCheckScheduler(manager, () => automatic.current);

    scheduler.current = checks;

    const onFocus = () => {
      void checks.request("focus");
    };

    const onOnline = () => {
      void checks.request("online");
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checks.request("focus");
      }
    };

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      checks.dispose();

      if (scheduler.current === checks) {
        scheduler.current = null;
      }

      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);

      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [supported, manager]);

  const version = "update" in state ? state.update.version : null;
  const dismiss = useCallback(() => setDismissedVersion(version), [version]);
  const value = useMemo(
    () => ({
      supported,
      state,
      dismissed: version !== null && dismissedVersion === version,
      check: manualCheck,
      download,
      install,
      retryActivation: () => manager.retryActivation(),
      requestQuit,
      registerInstallSafety,
      dismiss,
    }),
    [
      supported,
      state,
      version,
      dismissedVersion,
      manualCheck,
      download,
      install,
      manager,
      requestQuit,
      registerInstallSafety,
      dismiss,
    ],
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}
