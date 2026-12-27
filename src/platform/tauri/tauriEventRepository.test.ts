import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { beforeEach, expect, it, vi } from "vitest";

import { EventRangeTooLargeError } from "../../features/events/repositories/eventRepository";
import { tauriEventRepository } from "./tauriEventRepository";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }));

beforeEach(() => vi.resetAllMocks());

const input = {
  title: "Meeting",
  startsAt: "2026-12-17T09:00:00.000Z",
  endsAt: "2026-12-17T10:00:00.000Z",
};

it("maps every operation to a narrow native command", async () => {
  vi.mocked(invoke).mockResolvedValue(undefined);

  await tauriEventRepository.list();
  await tauriEventRepository.create(input);
  await tauriEventRepository.update("id", input);
  await tauriEventRepository.delete("id");

  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["list_events", undefined],
    ["create_event", { input }],
    ["update_event", { id: "id", input }],
    ["delete_event", { id: "id" }],
  ]);
});

it("surfaces sanitized native messages and hides unstructured failures", async () => {
  vi.mocked(invoke).mockRejectedValueOnce({ code: "EVENT_NOT_FOUND", message: "Gone." });
  await expect(tauriEventRepository.delete("id")).rejects.toThrow("Gone.");

  vi.mocked(invoke).mockRejectedValueOnce('invalid args: "private title"');
  await expect(tauriEventRepository.create(input)).rejects.toThrow(
    /^Unable to access the event database\.$/,
  );
});

it("requests a bounded range from the native layer and keeps occurrences apart", async () => {
  const event = { id: "series", calendarId: "local-personal", ...input };
  vi.mocked(invoke).mockResolvedValue({
    items: [
      { event: { id: "single", calendarId: "local-personal", ...input } },
      {
        event,
        occurrence: {
          id: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e/20261217T090000",
          seriesId: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
          originalStart: "20261217T090000",
          modified: true,
        },
      },
    ],
    failed: [
      {
        seriesId: "broken",
        calendarId: "local-personal",
        error: { kind: "unsupported", message: "Sub-daily recurrence cannot be expanded." },
      },
    ],
  });
  const range = { startDate: "2026-12-01", endDate: "2027-01-01", timeZone: "Europe/Prague" };

  const result = await tauriEventRepository.listRange(range);

  expect(vi.mocked(invoke)).toHaveBeenCalledWith("list_event_range", { request: range });
  expect(result.events[0]).toEqual({ id: "single", calendarId: "local-personal", ...input });
  expect(result.events[1]).toMatchObject({
    id: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e/20261217T090000",
    occurrence: { seriesId: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e", modified: true },
  });
  expect(result.failures).toEqual([
    {
      seriesId: "broken",
      calendarId: "local-personal",
      kind: "unsupported",
      message: "Sub-daily recurrence cannot be expanded.",
    },
  ]);
});

it("never sends an occurrence identifier to a single-event command", async () => {
  const occurrence = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e/20261217T090000";

  await expect(tauriEventRepository.update(occurrence, input)).rejects.toThrow(
    "A repeating event must be changed with a scope.",
  );
  await expect(tauriEventRepository.delete(occurrence)).rejects.toThrow(
    "A repeating event must be changed with a scope.",
  );
  expect(vi.mocked(invoke)).not.toHaveBeenCalled();
});

it("reports a rejected range as too large with the native message", async () => {
  vi.mocked(invoke).mockRejectedValueOnce({
    code: "INVALID_RANGE",
    message: "Too many occurrences in the requested range.",
  });
  const range = { startDate: "2026-01-01", endDate: "2026-04-01", timeZone: "UTC" };

  const error: unknown = await tauriEventRepository
    .listRange(range)
    .catch((reason: unknown) => reason);

  expect(error).toBeInstanceOf(EventRangeTooLargeError);
  expect(error).toMatchObject({ message: "Too many occurrences in the requested range." });
});

it("hides unstructured range failures", async () => {
  vi.mocked(invoke).mockRejectedValueOnce("private details");
  const range = { startDate: "2026-01-01", endDate: "2026-02-01", timeZone: "UTC" };

  await expect(tauriEventRepository.listRange(range)).rejects.toThrow(
    "Unable to access the event database.",
  );
});

it("sends a series as one typed native request and returns its identity", async () => {
  vi.mocked(invoke).mockResolvedValue({ seriesId: "series", calendarId: "local-personal" });
  const recurrence = { frequency: "daily", interval: 2, end: { kind: "never" } } as const;

  const created = await tauriEventRepository.createSeries!({
    event: { ...input, calendarId: "local-personal" },
    timeZone: "Europe/Prague",
    recurrence,
  });

  expect(created).toEqual({ seriesId: "series", calendarId: "local-personal" });
  expect(vi.mocked(invoke)).toHaveBeenCalledWith("create_event_series", {
    request: {
      ...input,
      calendarId: "local-personal",
      allDay: false,
      timeZone: "Europe/Prague",
      recurrence,
    },
  });
});

it("surfaces the native reason when a series is refused", async () => {
  vi.mocked(invoke).mockRejectedValue({
    code: "INVALID_EVENT",
    message: "Recurring events can only be changed in local calendars.",
  });

  await expect(
    tauriEventRepository.createSeries!({
      event: { ...input, calendarId: "google" },
      timeZone: "UTC",
      recurrence: { frequency: "daily", interval: 1, end: { kind: "never" } },
    }),
  ).rejects.toThrow("Recurring events can only be changed in local calendars.");
});

it("sends a recurring edit with its original position and scope as one typed request", async () => {
  vi.mocked(invoke).mockResolvedValue({
    seriesId: "series",
    deleted: false,
    removedExceptions: 0,
    revision: "4",
    originalStart: "20261217T090000",
  });
  const target = { seriesId: "series", originalStart: "20261217T090000", revision: "3" };

  await tauriEventRepository.updateOccurrence!({
    target,
    scope: "following",
    event: { ...input, calendarId: "local-personal" },
    timeZone: "Europe/Prague",
    discardConfirmation: "token",
  });
  await tauriEventRepository.deleteOccurrence!({ target, scope: "occurrence" });

  expect(vi.mocked(invoke).mock.calls).toEqual([
    [
      "update_recurring_event",
      {
        request: {
          seriesId: "series",
          originalStart: "20261217T090000",
          expectedRevision: "3",
          scope: "following",
          event: { ...input, allDay: false },
          timeZone: "Europe/Prague",
          recurrence: undefined,
          discardConfirmation: "token",
        },
      },
    ],
    [
      "delete_recurring_event",
      {
        request: {
          seriesId: "series",
          originalStart: "20261217T090000",
          expectedRevision: "3",
          scope: "occurrence",
        },
      },
    ],
  ]);
});

it("keeps the structured code of a refused recurring mutation", async () => {
  vi.mocked(invoke).mockRejectedValue({
    code: "OCCURRENCE_STALE",
    message: "This occurrence has changed. Refresh the calendar.",
  });

  await expect(
    tauriEventRepository.deleteOccurrence!({
      target: { seriesId: "series", originalStart: "20261217T090000", revision: "3" },
      scope: "series",
    }),
  ).rejects.toMatchObject({ code: "OCCURRENCE_STALE" });
});

it("sends reminders beside the event and marks a change of the reminders alone", async () => {
  vi.mocked(invoke).mockResolvedValue(undefined);

  await tauriEventRepository.create(input, { minutes: [10] });
  await tauriEventRepository.update("id", input, { minutes: [], remindersOnly: true });

  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["create_event", { input, reminders: [10] }],
    ["update_event", { id: "id", input, reminders: [], remindersOnly: true }],
  ]);
});

it("ignores changes this window has already applied", async () => {
  const onChange = vi.fn();
  await tauriEventRepository.subscribe?.(onChange);
  const [, handler] = vi.mocked(listen).mock.calls[0];
  const emit = (payload: string | null) => handler({ event: "", id: 1, payload });

  emit("main");
  expect(onChange).not.toHaveBeenCalled();
  emit("agenda");
  emit(null);
  expect(onChange).toHaveBeenCalledTimes(2);
});
