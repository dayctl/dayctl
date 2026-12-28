import { act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { state, native, start, settle, poll, store } from "./useConfigurationFile.testSupport";

const invoke = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  state.file = null;
  state.broken = false;
  state.holdWrites = false;
  state.releaseWrite = null;
  state.writes = [];
  invoke.mockReset();
  invoke.mockImplementation(native);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("does not create a file while every setting is at its default", async () => {
  await start();

  expect(state.writes).toEqual([]);
});

it("migrates stored preferences once and lets the file win", async () => {
  store({ density: "spacious", eventStyle: "minimal", timeFormat: "12h" });
  state.file = { appearance: { density: "compact" } };
  await start();

  expect(state.file).toEqual({
    appearance: { density: "compact" },
    events: { style: "minimal" },
    general: { time_format: "12h" },
  });
  expect(state.controller.preferences).toMatchObject({ density: "compact", eventStyle: "minimal" });

  state.file = null;
  await poll();
  cleanup();
  await start();

  expect(state.file).toBeNull();
  expect(state.controller.preferences.eventStyle).toBe("soft");
});

it("saves every change made in quick succession", async () => {
  await start();
  act(() => {
    state.controller.update({ density: "compact" });
    state.controller.update({ accent: "#112233" });
  });
  await settle();

  expect(state.file).toMatchObject({ appearance: { density: "compact", accent: "#112233" } });
});

it("keeps a change made while an earlier write is running", async () => {
  await start();
  state.holdWrites = true;
  act(() => state.controller.update({ density: "compact" }));
  await settle();
  act(() => state.controller.update({ density: "spacious" }));
  state.holdWrites = false;
  state.releaseWrite?.();
  await settle();

  expect(state.controller.preferences.density).toBe("spacious");
  expect(state.file).toMatchObject({ appearance: { density: "spacious" } });
});

it("picks up an external edit that a write returns", async () => {
  await start();
  state.file = { events: { style: "solid" } };
  act(() => state.controller.update({ density: "compact" }));
  await settle();

  expect(state.controller.preferences).toMatchObject({ density: "compact", eventStyle: "solid" });
});

it("applies the default when a line is removed from the file", async () => {
  state.file = { appearance: { density: "compact" } };
  await start();
  expect(state.controller.preferences.density).toBe("compact");

  state.file = {};
  await poll();

  expect(state.controller.preferences.density).toBe("comfortable");
});
