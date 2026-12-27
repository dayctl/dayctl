import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import { isNativeMacOS } from "./nativePlatform";

const NAVIGATE_EVENT = "settings-navigate";

function readParameter(name: string): string | null {
  return typeof window === "undefined"
    ? null
    : new URLSearchParams(window.location.search).get(name);
}

export const tauriSettingsWindow = {
  supported: (): boolean => isNativeMacOS(),
  isCurrent: (): boolean => readParameter("window") === "settings",
  requestedSection: (): string | null => readParameter("section"),
  open: (section?: string): Promise<void> =>
    invoke("open_settings_window", { section: section ?? null }),
  subscribe(handler: (section: string) => void): () => void {
    if (!isNativeMacOS()) return () => undefined;

    const unlisten = listen<string>(NAVIGATE_EVENT, ({ payload }) => handler(payload));

    return () => void unlisten.then((stop) => stop()).catch(() => undefined);
  },
};
