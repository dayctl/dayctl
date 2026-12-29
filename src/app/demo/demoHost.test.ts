// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";

import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import { check, invoke, isTauri, listen } from "../../platform/browser/nativeUnavailable";
import { readAppearance } from "./demoMessages";
import { readDemoPreferences } from "./demoPreferences";
import { replaceBrowserStorage } from "./memoryStorage";
import { buildDemoTasks } from "./demoTasks";
import { createMemoryCalendarRepository } from "../../features/calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../../features/events/repositories/memoryEventRepository";
import { createMemoryTaskRepository } from "../../features/tasks/memoryTaskRepository";
import { seedDemoData } from "./seedDemoData";

afterEach(() => vi.restoreAllMocks());

const message = (data: unknown, origin = window.location.origin) =>
  new MessageEvent("message", { data, origin, source: window });

test("keeps stored values in memory", () => {
  const target = {} as Window;
  replaceBrowserStorage(target);
  target.localStorage.setItem("key", "value");

  expect(target.localStorage.getItem("key")).toBe("value");
  expect(target.sessionStorage.getItem("key")).toBeNull();
  expect(window.localStorage.getItem("key")).toBeNull();
});

test("refuses every native operation", async () => {
  expect(isTauri()).toBe(false);
  for (const operation of [invoke, listen, check]) {
    await expect(operation()).rejects.toThrow("only available in the installed app");
  }
});

test("accepts appearance messages only from the host page", () => {
  const data = { type: "dayctl-demo:set-appearance", appearance: { theme: "nord" } };

  expect(readAppearance(message(data))).toEqual({ theme: "nord" });
  expect(readAppearance(message(data, "https://example.com"))).toBeNull();
  expect(readAppearance(message({ type: "other" }))).toBeNull();
  expect(readAppearance(message(null))).toBeNull();
});

test("reads valid appearance parameters and ignores the rest", () => {
  const preferences = readDemoPreferences("?appearance=dark&theme=nord&accent=url(x)&vimEnabled=0");

  expect(preferences).toMatchObject({ appearance: "dark", theme: "nord", vimEnabled: true });
  expect(preferences.accent).toBe("theme");
  expect(readDemoPreferences("?theme=missing").theme).toBe(DEFAULT_PREFERENCES.theme);
});

test("keeps sample events clear of task time blocks", async () => {
  const events = createMemoryEventRepository();
  const today = new Date(2026, 11, 29);
  await seedDemoData(events, createMemoryCalendarRepository(), createMemoryTaskRepository(), today);
  const timed = (await events.list()).filter(({ allDay }) => !allDay);
  const { blocks = [] } = buildDemoTasks(today);

  expect(timed.length).toBeGreaterThan(20);
  for (const block of blocks) {
    expect(
      timed.filter((item) => item.startsAt < block.endsAt && item.endsAt > block.startsAt),
    ).toEqual([]);
  }
});
