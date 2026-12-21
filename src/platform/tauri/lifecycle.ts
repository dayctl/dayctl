import { invoke } from "@tauri-apps/api/core";

export function quitApplication(afterUpdate = false): Promise<void> {
  return invoke("quit_application", { afterUpdate });
}

export function restartApplication(): Promise<void> {
  return invoke("restart_application");
}
