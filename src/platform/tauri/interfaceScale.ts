import { invoke } from "@tauri-apps/api/core";

import { isNativeMacOS } from "./nativePlatform";

export const tauriInterfaceScale = {
  supported: (): boolean => isNativeMacOS(),
  apply: (percent: number): Promise<void> => invoke("set_interface_scale", { percent }),
};
