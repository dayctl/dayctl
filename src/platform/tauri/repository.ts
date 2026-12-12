import { invoke } from "@tauri-apps/api/core";

export const REPOSITORY_URL = "https://github.com/yllwey/yellowey";

export async function openRepository(): Promise<boolean> {
  try {
    await invoke("open_repository");

    return true;
  } catch {
    return false;
  }
}
