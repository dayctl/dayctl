import { useCallback, useEffect, useRef, useState } from "react";

import { tauriLoginItem } from "../../../platform/tauri/loginItem";
import type { LoginItemStatus } from "../../../platform/tauri/loginItem";

export function useLoginItem() {
  const [supported] = useState(tauriLoginItem.supported);
  const [status, setStatus] = useState<LoginItemStatus | "loading">("loading");
  const [pendingValue, setPendingValue] = useState<boolean | null>(null);
  const [error, setError] = useState("");

  const changing = useRef(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (changing.current) return;

    const request = ++generation.current;

    try {
      const next = await tauriLoginItem.status();

      if (request === generation.current) {
        setStatus(next);
        setError("");
      }
    } catch {
      if (request === generation.current) {
        setStatus("loading");
        setError("Unable to check launch at login.");
      }
    }
  }, []);

  useEffect(() => {
    if (!supported) return;

    const reload = () => void refresh();

    reload();
    window.addEventListener("focus", reload);

    return () => {
      generation.current += 1;
      window.removeEventListener("focus", reload);
    };
  }, [supported, refresh]);

  const setEnabled = useCallback(
    async (enabled: boolean) => {
      if (
        !supported ||
        changing.current ||
        status === "loading" ||
        status === "unsupported" ||
        enabled === (status === "enabled")
      ) {
        return;
      }

      changing.current = true;
      generation.current += 1;

      setPendingValue(enabled);
      setError("");

      try {
        setStatus(await tauriLoginItem.setEnabled(enabled));
      } catch {
        try {
          setStatus(await tauriLoginItem.status());
        } catch {
          setStatus("loading");
        }

        setError("Unable to change launch at login.");
      } finally {
        changing.current = false;
        setPendingValue(null);
      }
    },
    [supported, status],
  );

  return {
    status: supported ? status : ("unsupported" as const),
    checked: pendingValue ?? status === "enabled",
    pending: pendingValue !== null,
    error,
    setEnabled,
  };
}
