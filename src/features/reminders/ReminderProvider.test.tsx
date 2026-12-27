import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import type { ReminderDeliveries, ReminderDelivery } from "../../platform/tauri/reminders";
import { useReminders } from "./reminderContext";
import { ReminderProvider } from "./ReminderProvider";

const native = vi.hoisted(() => ({
  changed: (): void => undefined,
  list: vi.fn<() => Promise<ReminderDeliveries>>(),
  open: vi.fn(() => Promise.resolve()),
  snooze: vi.fn(() => Promise.resolve()),
  dismiss: vi.fn<(id: string) => Promise<void>>(() => Promise.resolve()),
  clearHistory: vi.fn(() => Promise.resolve()),
  markRead: vi.fn(() => Promise.resolve()),
}));

vi.mock("../../platform/tauri/reminders", () => ({
  tauriReminders: {
    ...native,
    supported: () => true,
    subscribe: (handler: () => void) => {
      native.changed = handler;
      return () => undefined;
    },
  },
}));

const reminder = (id: string, change: Partial<ReminderDelivery> = {}): ReminderDelivery => ({
  id,
  eventId: id,
  title: `Event ${id}`,
  allDay: false,
  startsAt: new Date(Date.now() + 600_000).toISOString(),
  endsAt: new Date(Date.now() + 4_200_000).toISOString(),
  remindAt: new Date().toISOString(),
  missed: false,
  unread: false,
  ...change,
});

function OpenHistory() {
  const { setHistoryOpen, unread } = useReminders();

  return <button onClick={() => setHistoryOpen(true)}>History {unread}</button>;
}

async function show(deliveries: Partial<ReminderDeliveries>) {
  native.list.mockResolvedValue({ active: [], history: [], ...deliveries });
  render(
    <PreferencesProvider>
      <ReminderProvider>
        <OpenHistory />
      </ReminderProvider>
    </PreferencesProvider>,
  );
  await act(async () => Promise.resolve());
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("opens, snoozes and dismisses an alert, and follows the scheduler", async () => {
  const shown = reminder("a");
  await show({ active: [shown] });

  expect(screen.getByRole("alert").textContent).toBe("Event a");
  click("Snooze");
  expect(native.snooze).toHaveBeenCalledWith("a");
  click("Dismiss");
  expect(native.dismiss).toHaveBeenCalledWith("a");
  click("Open");
  await waitFor(() => expect(native.open).toHaveBeenCalledWith(shown));

  native.list.mockResolvedValue({ active: [], history: [] });
  act(() => native.changed());
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("offers no event actions for a test notification", async () => {
  await show({ active: [reminder("test", { eventId: "", title: "Test notification" })] });

  expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Snooze" })).toBeNull();
  click("Dismiss");
  expect(native.dismiss).toHaveBeenCalledWith("test");
});

it("keeps many alerts compact and dismisses them together", async () => {
  await show({ active: ["a", "b", "c", "d"].map((id) => reminder(id)) });

  expect(screen.getAllByRole("alert")).toHaveLength(3);
  click("Dismiss all 4 reminders");
  expect(native.dismiss.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d"]);
});

it("reports an action that failed", async () => {
  native.dismiss.mockRejectedValueOnce(new Error("disk"));
  await show({ active: [reminder("a")] });

  click("Dismiss");
  expect(await screen.findByText("This reminder could not be changed. Try again.")).toBeTruthy();
});

it("lists the history, marks it read when closed and clears it", async () => {
  await show({ history: [reminder("a", { unread: true, missed: true }), reminder("b")] });

  click("History 1");
  const dialog = screen.getByRole("dialog", { name: "Notifications" });
  expect(within(dialog).getByRole("button", { name: /^Unread:\s*Event a.*Missed/ })).toBeTruthy();
  click("Remove Event b");
  expect(native.clearHistory).toHaveBeenCalledWith("b");
  click("Clear all");
  expect(native.clearHistory).toHaveBeenLastCalledWith();
  expect(native.markRead).not.toHaveBeenCalled();
  click("Close");
  expect(native.markRead).toHaveBeenCalledOnce();
});
