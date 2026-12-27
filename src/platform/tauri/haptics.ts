import { invoke } from "@tauri-apps/api/core";

import { isNativeMacOS } from "./nativePlatform";

export type HapticPattern = "alignment" | "levelChange";

const MINIMUM_INTERVAL_MS = 50;

let lastFeedback = -Infinity;

export const tauriHaptics = {
  supported: (): boolean => isNativeMacOS(),
  perform(pattern: HapticPattern) {
    const now = performance.now();

    if (!isNativeMacOS() || now - lastFeedback < MINIMUM_INTERVAL_MS) return;

    lastFeedback = now;
    void invoke("perform_haptic_feedback", { pattern }).catch(() => {});
  },
};
