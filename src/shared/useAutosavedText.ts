import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "./useStableCallback";

export function useAutosavedText(
  value: string,
  onSave: (text: string) => void,
  delay: number | null = null,
) {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<{ text: string; timer?: number } | null>(null);

  const save = useStableCallback(() => {
    const current = pending.current;
    if (!current) return;

    window.clearTimeout(current.timer);
    pending.current = null;
    if (current.text !== value) onSave(current.text);
  });

  useEffect(() => () => save(), [save]);

  return {
    text: draft ?? value,
    change: (text: string) => {
      window.clearTimeout(pending.current?.timer);
      pending.current = {
        text,
        timer: delay === null ? undefined : window.setTimeout(save, delay),
      };
      setDraft(text);
    },
    commit: () => {
      save();
      setDraft(null);
    },
    discard: () => {
      window.clearTimeout(pending.current?.timer);
      pending.current = null;
      setDraft(null);
    },
  };
}
