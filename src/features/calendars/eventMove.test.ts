import { expect, it } from "vitest";

import type { Calendar } from "./calendar.types";
import { canMoveEventBetween } from "./eventMove";

const calendar = (overrides: Partial<Calendar>): Calendar => ({
  id: "a",
  name: "A",
  color: "#64748b",
  source: "local",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: null,
  accountEmail: null,
  ...overrides,
});

it("allows local to local and Google to Google within one account only", () => {
  const local = calendar({});
  const google = calendar({ id: "g1", source: "google", canMoveEvents: true, accountId: "one" });
  expect(canMoveEventBetween(local, calendar({ id: "b" }))).toBe(true);
  expect(canMoveEventBetween(local, google)).toBe(false);
  expect(
    canMoveEventBetween(
      google,
      calendar({ id: "g2", source: "google", canMoveEvents: true, accountId: "one" }),
    ),
  ).toBe(true);
  expect(
    canMoveEventBetween(
      google,
      calendar({ id: "g3", source: "google", canMoveEvents: true, accountId: "two" }),
    ),
  ).toBe(false);
  expect(canMoveEventBetween(google, local)).toBe(false);
  expect(
    canMoveEventBetween(
      google,
      calendar({
        id: "g4",
        source: "google",
        canMoveEvents: true,
        accountId: "one",
        accessLevel: "reader",
      }),
    ),
  ).toBe(false);
  expect(
    canMoveEventBetween(
      calendar({ source: "caldav", accountId: "c" }),
      calendar({ id: "d", source: "caldav", accountId: "c" }),
    ),
  ).toBe(false);
});
