import { useEffect, useRef } from "react";

export function usePanelFocusRestore(panel: string, home = "workspace") {
  const previous = useRef(panel);

  useEffect(() => {
    const leaving = previous.current !== home && panel === home;

    previous.current = panel;

    if (leaving && (document.activeElement === document.body || document.activeElement === null)) {
      document.getElementById("main-content")?.focus({ preventScroll: true });
    }
  }, [panel, home]);
}
