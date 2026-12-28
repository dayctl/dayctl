import { useEffect, useRef, useState } from "react";

import type { Calendar } from "../calendar.types";
import { isWritableCalendar } from "../calendarLabels";
import type { CalendarRepository } from "../calendarRepository";
import type {
  ImportMapping,
  ImportPreview,
  OpenedImport,
  TransferRepository,
} from "./transfer.types";

const message = (reason: unknown, fallback: string) =>
  reason instanceof Error ? reason.message : fallback;

export function useCalendarImport(
  repository: TransferRepository,
  calendarRepository: CalendarRepository,
  initialFile: File | undefined,
  onBusyChange: (busy: boolean) => void,
) {
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [calendarId, setCalendarId] = useState("");
  const [opened, setOpened] = useState<OpenedImport | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [includeSimilar, setIncludeSimilar] = useState(false);
  const [confirmedUpload, setConfirmedUpload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const request = useRef(0);
  const started = useRef(false);

  useEffect(() => {
    let active = true;
    calendarRepository.list().then(
      (loaded) => {
        if (!active) return;
        const writable = loaded.filter((item) => isWritableCalendar(item) && !item.accessLost);
        setCalendars(writable);
        setCalendarId(
          (
            writable.find((item) => item.isDefault && item.source === "local") ??
            writable.find((item) => item.source === "local") ??
            writable[0]
          )?.id ?? "",
        );
      },
      () => active && setError("Unable to load calendars."),
    );
    return () => {
      active = false;
    };
  }, [calendarRepository]);

  async function open(file: File) {
    setBusy(true);
    setError(null);
    try {
      const next = await repository.open(file);
      setOpened(next);
      setMapping(next.table?.mapping ?? null);
    } catch (reason) {
      setError(message(reason, "Unable to read this file."));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!initialFile || started.current) return;
    started.current = true;
    void open(initialFile);
  });

  const token = opened?.token;

  useEffect(
    () => (token ? () => void repository.close().catch(() => undefined) : undefined),
    [repository, token],
  );

  const ready = Boolean(token && calendarId) && (mapping === null || mapping.start !== null);

  useEffect(() => {
    if (!token || !ready) return;
    const id = ++request.current;

    repository.preview({ token, calendarId, mapping }).then(
      (next) => {
        if (id !== request.current) return;
        setPreview(next);
        setError(null);
      },
      (reason: unknown) => {
        if (id !== request.current) return;
        setPreview(null);
        setError(message(reason, "Unable to read these events."));
      },
    );
  }, [repository, token, ready, calendarId, mapping]);

  async function confirm() {
    if (!token || busy) return;
    setBusy(true);
    onBusyChange(true);
    setError(null);
    try {
      const result = await repository.confirm({
        token,
        calendarId,
        mapping,
        includeSimilar,
        confirmedUpload,
      });
      setImported(result.imported);
    } catch (reason) {
      setError(message(reason, "Unable to import these events."));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  function reset() {
    request.current++;
    setPreview(null);
    setConfirmedUpload(false);
    setIncludeSimilar(false);
  }

  return {
    calendars,
    calendarId,
    opened,
    mapping,
    preview: ready ? preview : null,
    includeSimilar,
    confirmedUpload,
    busy,
    error,
    imported,
    open,
    confirm,
    setIncludeSimilar,
    setConfirmedUpload,
    chooseCalendar: (id: string) => {
      reset();
      setCalendarId(id);
    },
    changeMapping: (next: ImportMapping) => {
      reset();
      setMapping(next);
    },
  };
}
