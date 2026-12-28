import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Calendar } from "../calendars/calendar.types";

import { findDetails, overlay } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import {
  flush,
  press,
  timed,
  setup,
  chip,
  item,
  disabled,
  menu,
  openMenu,
  choose,
} from "./CalendarScreen.contextMenu.testSupport";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

describe("event context menu", () => {
  it("acts on the event under the pointer while another event is selected", async () => {
    await setup();
    fireEvent.click(chip("Planning"));
    await findDetails();
    press("Escape");
    await flush();

    expect(await openMenu(chip("Review"))).toBe(false);
    await choose("Delete event");

    expect((await screen.findByRole("alert")).textContent).toContain("Delete “Review”?");
  });

  it("disables mutations for a read-only calendar", async () => {
    await setup({ accessLevel: "reader" });
    await openMenu(chip("Review"));

    expect(disabled("Open event")).toBe(false);
    expect(disabled("Copy event")).toBe(false);
    expect(disabled("Edit event")).toBe(true);
    expect(disabled("Delete event")).toBe(true);
  });

  it("lets a protected invitation be removed but not edited", async () => {
    await setup({ events: [timed("Invite", "2026-12-08", { readOnly: true })] });
    await openMenu(chip("Invite"));

    expect(disabled("Edit event")).toBe(true);
    expect(disabled("Delete event")).toBe(false);
  });

  it("keeps a recurring occurrence out of the clipboard and asks for a delete scope", async () => {
    const occurrence = { seriesId: "s", originalStart: "1", revision: "1", modified: false };
    await setup({ events: [timed("Standup", "2026-12-08", { occurrence })] });
    await openMenu(chip("Standup"));

    expect(disabled("Copy event")).toBe(true);
    await choose("Delete event");

    expect((await screen.findByRole("alert")).textContent).toContain("Standup");
    expect(screen.getAllByRole("radio").length).toBeGreaterThan(1);
  });

  it("closes instead of acting when the calendar loses write access", async () => {
    const { list, notifyCalendars } = await setup();
    await openMenu(chip("Review"));
    const [local, google] = (await list.mock.results[0].value) as Calendar[];
    list.mockResolvedValue([local, { ...google, accessLevel: "reader" }]);
    act(() => notifyCalendars());
    await flush();

    expect(menu()).toBeNull();
    await openMenu(chip("Review"));
    expect(disabled("Delete event")).toBe(true);
  });

  it("opens from the keyboard with Shift+F10 and closes on Escape", async () => {
    await setup();
    const target = chip("Review");
    act(() => target.focus());
    fireEvent.keyDown(target, { key: "F10", shiftKey: true });
    await flush();

    expect(menu()).toBeTruthy();
    expect(document.activeElement).toBe(item("Open event"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await flush();

    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(target);
  });

  it("keeps Vim commands away from the open menu", async () => {
    await setup();
    await openMenu(chip("Review"));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "a" });

    expect(overlay()).toBeNull();
  });

  it("leaves the native menu to text fields and unrelated surfaces", async () => {
    await setup();

    expect(await openMenu(document.body)).toBe(true);
    expect(menu()).toBeNull();
  });

  it("stays closed while an event is being edited", async () => {
    await setup();
    fireEvent.doubleClick(chip("Review"));
    await screen.findByRole("dialog", { name: "Edit event" });
    await openMenu(chip("Planning"));

    expect(menu()).toBeNull();
  });

  it("runs a shortcut against the context target instead of the selected event", async () => {
    await setup();

    fireEvent.click(chip("Planning"));
    await findDetails();
    press("Escape");
    await flush();

    await openMenu(chip("Review"));

    fireEvent.keyDown(item("Open event"), {
      key: "x",
    });

    expect((await screen.findByRole("alert")).textContent).toContain("Delete “Review”?");

    expect(menu()).toBeNull();
  });

  it("opens the event editor using the contextual edit shortcut", async () => {
    await setup();
    await openMenu(chip("Review"));

    fireEvent.keyDown(item("Open event"), {
      key: "e",
    });

    expect(
      await screen.findByRole("dialog", {
        name: "Edit event",
      }),
    ).toBeTruthy();

    expect(menu()).toBeNull();
  });

  it("does not execute disabled contextual shortcuts", async () => {
    await setup({ accessLevel: "reader" });
    await openMenu(chip("Review"));

    fireEvent.keyDown(item("Open event"), {
      key: "e",
    });

    fireEvent.keyDown(item("Open event"), {
      key: "x",
    });

    expect(overlay()).toBeNull();
    expect(menu()).toBeTruthy();
  });
});
