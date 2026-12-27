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
import { useUpdateHost } from "./updateBridge";
import { readDismissal, writeDismissal } from "./updateMemory";
import { getUpdateNotice, isNoticeDismissed } from "./updateNotice";
import type { UpdateDismissal } from "./updateNotice";

export function UpdateProvider({ children }: { children: ReactNode }) {
  const { preferences } = usePreferences();
  const [supported, setSupported] = useState(false);
  const [manager] = useState(() => createUpdateManager(tauriUpdateBackend));
  const [quitController] = useState(() => createUpdateQuitController(manager, quitApplication));
  const [dismissal, setDismissal] = useState(readDismissal);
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

  const changeDismissal = useCallback((next: UpdateDismissal | null) => {
    setDismissal(next);
    writeDismissal(next);
  }, []);

  const manualCheck = useCallback(async () => {
    changeDismissal(null);
    await scheduler.current?.request("manual");
  }, [changeDismissal]);

  const download = useCallback(async () => {
    if (supported) {
      changeDismissal(null);
      await manager.download();
    }
  }, [changeDismissal, manager, supported]);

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

  const notice = useMemo(
    () => getUpdateNotice(state, preferences.automaticPatchUpdates),
    [state, preferences.automaticPatchUpdates],
  );
  const noticeVisible = supported && notice !== null && !isNoticeDismissed(notice, dismissal);
  const dismiss = useCallback(
    () => notice && changeDismissal({ version: notice.update.version, stage: notice.stage }),
    [changeDismissal, notice],
  );
  const value = useMemo(
    () => ({
      supported,
      state,
      noticeVisible,
      check: manualCheck,
      download,
      install,
      retry: () => manager.retry(),
      retryActivation: () => manager.retryActivation(),
      requestQuit,
      registerInstallSafety,
      dismiss,
    }),
    [
      supported,
      state,
      noticeVisible,
      manualCheck,
      download,
      install,
      manager,
      requestQuit,
      registerInstallSafety,
      dismiss,
    ],
  );

  useUpdateHost(value);

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}
