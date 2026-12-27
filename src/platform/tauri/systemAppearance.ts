import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import { isNativeMacOS } from "./nativePlatform";

export interface SystemAppearance {
  accent: string | null;
  reduceTransparency: boolean;
}

const CHANGED_EVENT = "system-appearance-changed";

export const tauriSystemAppearance = {
  supported: (): boolean => isNativeMacOS(),
  read: (): Promise<SystemAppearance> => invoke("system_appearance"),
  applyToWindow: (theme: "light" | "dark" | null, translucent: boolean): Promise<void> =>
    invoke("set_window_appearance", { theme, translucent }),
  subscribe(handler: (appearance: SystemAppearance) => void): () => void {
    const unlisten = listen<SystemAppearance>(CHANGED_EVENT, ({ payload }) => handler(payload));

    return () => void unlisten.then((stop) => stop()).catch(() => undefined);
  },
};
