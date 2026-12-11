import { useEffect, useState } from "react";

export function getViewerTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function useViewerTimeZone(): string {
  const [timeZone, setTimeZone] = useState(getViewerTimeZone);

  useEffect(() => {
    const refresh = () => setTimeZone(getViewerTimeZone());

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return timeZone;
}
