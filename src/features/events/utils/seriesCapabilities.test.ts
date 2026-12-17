import { expect, it } from "vitest";

import type { RecurringOccurrence } from "../event.types";
import { canCreateRecurrence } from "./recurrenceForm";
import { providerRepeat, scopeRestrictions } from "./seriesCapabilities";

const occurrence = { pending: false, recurrence: undefined } as unknown as RecurringOccurrence;

it("treats a CalDAV series like other provider series", () => {
  expect(providerRepeat("caldav", "event", null)).toMatchObject({
    convertible: true,
    locked: false,
  });
  expect(providerRepeat("caldav", "event", occurrence).note).toBe(
    "This repeat pattern can only be changed in another calendar app.",
  );
  expect(Object.keys(scopeRestrictions(occurrence, true))).toEqual(["following"]);
});

it("allows new series only in writable calendars", () => {
  const calendar = {
    id: "dav",
    name: "Work",
    color: "#64748b",
    source: "caldav",
    visible: true,
    isDefault: false,
    accountId: "account",
    accountEmail: "user",
  } as const;

  expect(canCreateRecurrence({ ...calendar, accessLevel: "writer" })).toBe(true);
  expect(canCreateRecurrence({ ...calendar, accessLevel: "reader" })).toBe(false);
});
