import { useEffect } from "react";

import { saveSessionDate } from "./session";

export const SESSION_SAVE_DELAY_MS = 500;

export function useSessionDate(selectedDate: string, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const save = () => saveSessionDate(selectedDate);
    const timer = window.setTimeout(save, SESSION_SAVE_DELAY_MS);
    window.addEventListener("pagehide", save);
    window.addEventListener("blur", save);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("blur", save);
    };
  }, [selectedDate, enabled]);
}
