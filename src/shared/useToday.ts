import { useEffect, useState } from "react";

import { getDateKey } from "./calendarDate";

const readToday = () => getDateKey(new Date());

export function useToday(): string {
  const [today, setToday] = useState(readToday);

  useEffect(() => {
    const update = () => setToday(readToday());
    const interval = window.setInterval(update, 15_000);

    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return today;
}
