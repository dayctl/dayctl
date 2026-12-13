import { invoke } from "@tauri-apps/api/core";

import { isNativeMacOS } from "./nativePlatform";

export type LoginItemStatus = "enabled" | "disabled" | "requiresApproval" | "unsupported";

export const tauriLoginItem = {
  supported: (): boolean => isNativeMacOS(),
  status: (): Promise<LoginItemStatus> => invoke("login_item_status"),
  setEnabled: (enabled: boolean): Promise<LoginItemStatus> => invoke("set_login_item", { enabled }),
};
