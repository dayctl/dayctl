import { useEffect, useState } from "react";

import { tauriSystemAppearance } from "../../platform/tauri/systemAppearance";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";

export function useSystemAppearance(): SystemAppearance | null {
  const [appearance, setAppearance] = useState<SystemAppearance | null>(null);

  useEffect(() => {
    if (!tauriSystemAppearance.supported()) return;

    let active = true;
    const apply = (next: SystemAppearance) => {
      if (active) setAppearance(next);
    };
    const read = () => void tauriSystemAppearance.read().then(apply, () => undefined);
    const unsubscribe = tauriSystemAppearance.subscribe(apply);

    read();
    window.addEventListener("focus", read);

    return () => {
      active = false;
      window.removeEventListener("focus", read);
      unsubscribe();
    };
  }, []);

  return appearance;
}
