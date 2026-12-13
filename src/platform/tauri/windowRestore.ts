import { invoke } from "@tauri-apps/api/core";

import { isNativeMacOS } from "./nativePlatform";

export const tauriWindowRestore = {
  supported: (): boolean => isNativeMacOS(),
  setEnabled: (enabled: boolean): Promise<void> => invoke("set_window_restore", { enabled }),
};
