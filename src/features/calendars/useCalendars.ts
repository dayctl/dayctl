import { useCallback, useEffect, useMemo, useState } from "react";
import type { Calendar, CalendarUpdate } from "./calendar.types";
import { isCalendarShown } from "./calendarLabels";
import type { CalendarRepository } from "./calendarRepository";

export function useCalendars(repository: CalendarRepository) {
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const visibleCalendarIds = useMemo(
    () => new Set(calendars.filter(isCalendarShown).map((calendar) => calendar.id)),
    [calendars],
  );

  useEffect(() => {
    let active = true;
    const refresh = () =>
      repository.list().then(
        (loaded) => {
          if (active) {
            setCalendars(loaded);
            setLoading(false);
            setError(null);
          }
        },
        (reason: unknown) => {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Unable to load calendars.");
            setLoading(false);
          }
        },
      );
    void refresh();
    let unlisten: (() => void) | undefined;
    const subscription = repository.subscribe?.(() => void refresh());
    if (subscription) {
      void subscription
        .then((cleanup) => {
          if (active) unlisten = cleanup;
          else cleanup();
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
      unlisten?.();
    };
  }, [repository]);

  const write = useCallback(
    async (change: CalendarUpdate, request: () => Promise<Calendar>, failure: string) => {
      try {
        const saved = await request();
        setCalendars((current) =>
          current.map((calendar) =>
            calendar.id === saved.id
              ? saved
              : change.isDefault
                ? { ...calendar, isDefault: false }
                : calendar,
          ),
        );
        setError(null);
        return true;
      } catch {
        setError(failure);
        return false;
      }
    },
    [],
  );
  const update = useCallback(
    (change: CalendarUpdate) =>
      write(
        change,
        () => repository.updatePresentation(change),
        "Unable to update calendar settings.",
      ),
    [repository, write],
  );
  const save = useCallback(
    (calendar: Calendar, change: CalendarUpdate) =>
      calendar.source === "local"
        ? write(change, () => repository.updateLocal(change), "Unable to update this calendar.")
        : update(change),
    [repository, update, write],
  );

  const deleteLocal = useCallback(
    async (id: string) => {
      try {
        await repository.deleteLocal(id);
        setCalendars(await repository.list());
        setError(null);
        return true;
      } catch {
        setError("Unable to delete this calendar.");
        return false;
      }
    },
    [repository],
  );

  const run = useCallback(
    async (task: Promise<unknown> | undefined, fallback: string) => {
      try {
        await task;
        const loaded = await repository.list();
        setCalendars(loaded);
        setError(null);
        return true;
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : fallback);
        return false;
      }
    },
    [repository],
  );
  const discardInaccessible = useCallback(
    (id: string) => run(repository.discardInaccessible?.(id), "Unable to discard these changes."),
    [repository, run],
  );

  return {
    calendars,
    discardInaccessible,
    visibleCalendarIds,
    update,
    save,
    deleteLocal,
    error,
    loading,
  };
}
