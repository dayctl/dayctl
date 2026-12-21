import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { CalendarAccount } from "../../../accounts/account.types";
import { SettingsAccountsStatus } from "./SettingsAccountsStatus";

const account: CalendarAccount = {
  id: "account",
  provider: "google",
  email: "person@example.com",
  displayName: null,
  status: "connected",
  lastSyncedAt: null,
  syncError: "Some events could not be imported.",
  syncErrorCode: "invalid_timestamp",
  calendarCount: 3,
  failedCalendarCount: 1,
  pendingCount: 3,
  failedChangeCount: 1,
  conflictCount: 0,
};

afterEach(cleanup);

function show(changes: Partial<CalendarAccount>) {
  render(
    <SettingsAccountsStatus
      account={{ ...account, ...changes }}
      syncing={false}
      reconnecting={false}
      disconnecting={false}
      onCancelDisconnect={() => undefined}
    />,
  );
}

describe("account synchronization status", () => {
  it("does not present a partly failed account as healthy", () => {
    show({});

    expect(screen.getByText("Partially synced")).toBeDefined();
    expect(screen.queryByText("Connected")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("1 of 3 calendars failing.");
    expect(screen.getByText("2 pending changes")).toBeDefined();
    expect(screen.getByText("1 change could not be sent")).toBeDefined();
  });

  it.each([
    [{}, "Sync now to finish."],
    [{ failedChangeCount: 0 }, "It finishes when Google can be reached."],
    [{ status: "revoked" as const }, "Reconnect to finish."],
    [{ conflictCount: 1 }, "Review the conflict to finish."],
  ])("says how a partly applied change continues with %o", (changes, next) => {
    show({ partialChangeCount: 1, ...changes });

    expect(screen.getByText(/only partly applied in Google/).textContent).toContain(next);
  });

  it("says when queued changes may already have reached Google", () => {
    show({ uncertainChangeCount: 2 });

    expect(screen.getByText(/2 may already be in Google/)).toBeDefined();
  });

  it.each([
    [{ failedCalendarCount: 3, syncErrorCode: "network_error" }, "Offline"],
    [{ failedCalendarCount: 3 }, "Needs attention"],
    [{ status: "revoked" as const }, "Reconnect required"],
    [{ failedCalendarCount: 0, syncError: null }, "Connected"],
  ])("labels %o as %s", (changes, label) => {
    show(changes);

    expect(screen.getByText(label)).toBeDefined();
  });
});
