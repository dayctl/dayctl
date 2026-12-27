import { useSyncExternalStore } from "react";

function subscribe(notify: () => void) {
  window.addEventListener("focus", notify);
  window.addEventListener("blur", notify);

  return () => {
    window.removeEventListener("focus", notify);
    window.removeEventListener("blur", notify);
  };
}

export function useWindowActive(): boolean {
  return useSyncExternalStore(subscribe, () => document.hasFocus());
}
