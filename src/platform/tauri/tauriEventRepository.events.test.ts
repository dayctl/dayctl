import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { beforeEach, expect, it, vi } from "vitest";
import { EventRangeTooLargeError } from "../../features/events/repositories/eventRepository";
import { tauriEventRepository } from "./tauriEventRepository";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ label: "main" }) }));

const input = {
  title: "Meeting",
  startsAt: "2026-12-17T09:00:00.000Z",
  endsAt: "2026-12-17T10:00:00.000Z",
};

beforeEach(() => vi.resetAllMocks());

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
