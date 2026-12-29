// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { SESSION_STORAGE_KEY, loadSessionDate, saveSessionDate } from "./session";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it("stores only the selected calendar date", () => {
  expect(loadSessionDate()).toBeNull();
  saveSessionDate("2026-03-29");

  expect(loadSessionDate()).toBe("2026-03-29");
  expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)!)).toEqual({
    version: 1,
    selectedDate: "2026-03-29",
  });
});

it.each([
  "{not json",
  "null",
  '"2026-03-29"',
  '{"version":2,"selectedDate":"2026-03-29"}',
  '{"version":1,"selectedDate":"2026-02-29"}',
  '{"version":1,"selectedDate":"2026-03-29T00:00:00Z"}',
  '{"version":1,"selectedDate":20260329}',
])("ignores the stored value %s", (stored) => {
  localStorage.setItem(SESSION_STORAGE_KEY, stored);

  expect(loadSessionDate()).toBeNull();
});

it("survives unavailable storage", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("denied");
  });

  expect(() => saveSessionDate("2026-03-29")).not.toThrow();
  expect(loadSessionDate()).toBeNull();
});
