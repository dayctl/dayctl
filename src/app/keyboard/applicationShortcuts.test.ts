import { expect, it } from "vitest";

import {
  APPLICATION_SHORTCUTS,
  formatApplicationShortcut,
  matchesApplicationShortcut,
  PALETTE_SHORTCUT,
} from "./applicationShortcuts";

const key = (overrides: Partial<KeyboardEvent>) => ({
  key: ",",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
});

it("opens settings with Cmd+, on Apple platforms only", () => {
  expect(matchesApplicationShortcut(key({ metaKey: true }), true)?.command).toBe("settings.open");
  expect(matchesApplicationShortcut(key({ ctrlKey: true }), true)).toBeNull();
});

it("opens settings with Ctrl+, elsewhere only", () => {
  expect(matchesApplicationShortcut(key({ ctrlKey: true }), false)?.command).toBe("settings.open");
  expect(matchesApplicationShortcut(key({ metaKey: true }), false)).toBeNull();
});

it("ignores unmodified, extra-modified and other keys", () => {
  expect(matchesApplicationShortcut(key({}), true)).toBeNull();
  expect(matchesApplicationShortcut(key({ metaKey: true, shiftKey: true }), true)).toBeNull();
  expect(matchesApplicationShortcut(key({ metaKey: true, altKey: true }), true)).toBeNull();
  expect(matchesApplicationShortcut(key({ metaKey: true, key: "x" }), true)).toBeNull();
});

it("labels shortcuts for the platform", () => {
  expect(formatApplicationShortcut(APPLICATION_SHORTCUTS[0], true)).toBe("⌘,");
  expect(formatApplicationShortcut(APPLICATION_SHORTCUTS[0], false)).toBe("Ctrl+,");
});

it("labels search with the conventional uppercase key", () => {
  expect(formatApplicationShortcut(PALETTE_SHORTCUT, true)).toBe("⌘K");
  expect(formatApplicationShortcut(PALETTE_SHORTCUT, false)).toBe("Ctrl+K");
});

it("opens search with Caps-Lock-safe platform modifiers", () => {
  expect(matchesApplicationShortcut(key({ key: "K", metaKey: true }), true)?.command).toBe(
    "palette.open",
  );
  expect(matchesApplicationShortcut(key({ key: "K", ctrlKey: true }), false)?.command).toBe(
    "palette.open",
  );
  expect(
    matchesApplicationShortcut(key({ key: "k", metaKey: true, ctrlKey: true }), true),
  ).toBeNull();
});
