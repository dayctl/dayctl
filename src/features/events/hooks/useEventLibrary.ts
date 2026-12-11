import { useEffect, useState } from "react";

import type { CalendarEvent } from "../event.types";
import type { EventRepository } from "../repositories/eventRepository";
import { errorMessage } from "../utils/errorMessage";

interface LibraryState {
  revision: number;
  events: CalendarEvent[];
  error: string | null;
}

export function useEventLibrary(repository: EventRepository, revision: number) {
  const [state, setState] = useState<LibraryState | null>(null);
  const [failure, setFailure] = useState<{ revision: number; message: string } | null>(null);
  const current = state?.revision === revision;
  const failedNow = failure?.revision === revision;

  useEffect(() => {
    if (current || failedNow) return;
    let cancelled = false;

    repository
      .list()
      .then((events) => {
        if (!cancelled) setState({ revision, events, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setFailure({ revision, message: errorMessage(error, "Unable to load events.") });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [repository, current, failedNow, revision]);

  return {
    events: state?.events ?? [],
    loaded: state !== null,
    loading: !current && !failedNow,
    error: failedNow ? failure.message : null,
  };
}
