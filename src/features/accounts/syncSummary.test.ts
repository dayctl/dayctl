import { expect, it } from "vitest";

import type { CalendarAccount } from "./account.types";
import { getSyncSummary } from "./syncSummary";

const account: CalendarAccount = {
  id: "a",
  provider: "google",
  email: "ada@example.com",
  displayName: null,
  status: "connected",
  lastSyncedAt: "2026-01-05T06:40:00Z",
  syncError: null,
  pendingCount: 0,
  conflictCount: 0,
};
const summary = (change: Partial<CalendarAccount>) =>
  getSyncSummary([account, { ...account, id: "b", ...change }], null)?.state;

it("reports the most urgent real account state", () => {
  expect(summary({})).toBe("synced");
  expect(summary({ pendingCount: 2 })).toBe("pending");
  expect(summary({ status: "offline", syncError: "unreachable", pendingCount: 2 })).toBe("offline");
  expect(summary({ status: "revoked", pendingCount: 2 })).toBe("action");
  expect(summary({ conflictCount: 1 })).toBe("action");
  expect(getSyncSummary([account], { kind: "sync", accountId: "a" })?.state).toBe("syncing");
});

it("claims nothing without accounts or before the first sync", () => {
  expect(getSyncSummary([], null)).toBeNull();
  expect(summary({ lastSyncedAt: null })).toBeUndefined();
});
