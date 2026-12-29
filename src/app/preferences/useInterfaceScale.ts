import { useLayoutEffect } from "react";

import { tauriInterfaceScale } from "../../platform/tauri/interfaceScale";
import type { InterfaceScale } from "./preferenceOptions";

export function useInterfaceScale(scale: InterfaceScale): void {
  useLayoutEffect(() => {
    if (!tauriInterfaceScale.supported()) return;

    document.documentElement.style.setProperty("--interface-scale", String(scale / 100));
    void tauriInterfaceScale.apply(scale).catch(() => undefined);
  }, [scale]);
}
