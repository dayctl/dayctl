import { useCallback, useEffect, useMemo, useState } from "react";
import type { Calendar, CalendarUpdate, UserCalendarGroup } from "./calendar.types";
import { createCalendarGroupActions } from "./calendarGroupActions";
import { isCalendarShown } from "./calendarLabels";
import type { CalendarRepository } from "./calendarRepository";

export function useCalendars(repository: CalendarRepository) {
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [groups, setGroups] = useState<UserCalendarGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const visibleCalendarIds = useMemo(
    () => new Set(calendars.filter(isCalendarShown).map((calendar) => calendar.id)),
    [calendars],
  );

  useEffect(() => {
    let active = true;
    const refresh = () =>
      Promise.all([repository.list(), repository.groups?.list() ?? []]).then(
        ([loaded, loadedGroups]) => {
          if (active) {
            setCalendars(loaded);
            setGroups(loadedGroups);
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
        const [loaded, loadedGroups] = await Promise.all([
          repository.list(),
          repository.groups?.list() ?? [],
        ]);
        setCalendars(loaded);
        setGroups(loadedGroups);
        setError(null);
        return true;
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : fallback);
        return false;
      }
    },
    [repository],
  );
  const groupActions = useMemo(
    () => createCalendarGroupActions(repository, run, setCalendars),
    [repository, run],
  );
  const discardInaccessible = useCallback(
    (id: string) => run(repository.discardInaccessible?.(id), "Unable to discard these changes."),
    [repository, run],
  );

  return {
    calendars,
    groups,
    groupActions,
    discardInaccessible,
    visibleCalendarIds,
    update,
    save,
    deleteLocal,
    error,
    loading,
  };
}
