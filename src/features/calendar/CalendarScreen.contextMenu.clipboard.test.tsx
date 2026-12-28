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
  current,
  chip,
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

describe("delete confirmation", () => {
  const confirmButton = () => screen.getByRole("button", { name: "Cancel" });

  async function confirmFrom(path: "menu" | "vim" | "details") {
    const { repository } = await setup();
    const remove = vi.spyOn(repository, "delete").mockResolvedValue();

    if (path === "menu") {
      await openMenu(chip("Review"));
      await choose("Delete event");
    } else {
      fireEvent.click(chip("Review"));
      await findDetails();
      if (path === "vim") press("x");
      else fireEvent.click(screen.getByRole("button", { name: "Delete event" }));
      await flush();
    }

    return remove;
  }

  it.each(["menu", "vim", "details"] as const)(
    "focuses Cancel and confirms with modified Enter from the %s path",
    async (path) => {
      const remove = await confirmFrom(path);
      expect(document.activeElement).toBe(confirmButton());

      fireEvent.keyDown(document.activeElement!, { key: "Enter", metaKey: true });
      fireEvent.keyDown(document.activeElement!, { key: "Enter", metaKey: true });
      await flush();

      expect(remove.mock.calls).toEqual([["Review"]]);
      expect(menu()).toBeNull();
      expect(overlay()).toBeNull();
    },
  );

  it("confirms when focus is elsewhere in the dialog", async () => {
    const remove = await confirmFrom("menu");
    const heading = screen.getByRole("heading", { name: "Review" });

    fireEvent.keyDown(heading, { key: "Enter", ctrlKey: true });
    await flush();

    expect(remove).toHaveBeenCalledOnce();
  });

  it("ignores plain Enter and returns focus to Delete on Escape", async () => {
    const remove = await confirmFrom("details");

    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await flush();

    expect(remove).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Delete event" }));
  });
});

describe("clipboard calendar", () => {
  const source = timed("Review", "2026-12-08", { location: "Room 4", description: "Agenda" });
  const create = () => screen.getByRole("button", { name: "Create event" });
  const slot = () => current('[data-gesture="slot"][data-date="2026-12-10"]');
  const refused = "Choose a calendar you can write to.";

  async function copy() {
    await openMenu(chip("Review"));
    await choose("Copy event");
  }

  async function pasteFromMenu() {
    await openMenu(slot());
    await choose("Paste event");
  }

  it.each(["menu", "vim"] as const)("keeps the source calendar through %s", async (path) => {
    const { repository } = await setup({ events: [source] });
    const save = vi.spyOn(repository, "create");

    if (path === "menu") {
      await copy();
      await pasteFromMenu();
    } else {
      fireEvent.click(chip("Review"));
      await findDetails();
      press("y");
      press("Escape");
      await flush();
      press("p");
      await flush();
    }
    fireEvent.click(create());
    await flush();

    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][0]).toMatchObject({
      calendarId: "google-work",
      title: "Review",
      location: "Room 4",
      description: "Agenda",
    });
    expect(save.mock.calls[0][0]).not.toHaveProperty("id");
  });

  it("keeps the draft until a writable calendar is chosen", async () => {
    const { repository } = await setup({ events: [source], accessLevel: "reader" });
    const save = vi.spyOn(repository, "create");
    await copy();
    await pasteFromMenu();
    fireEvent.click(create());
    await flush();

    expect(screen.getByRole("alert").textContent).toBe(refused);
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Review");
    expect(save).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Calendar" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: /Personal/ }));
    fireEvent.click(create());
    await flush();

    expect(save.mock.calls[0][0]).toMatchObject({ calendarId: "local-personal" });
  });

  it.each([
    ["is removed", []],
    ["becomes read-only", [{ accessLevel: "reader" as const }]],
  ])("refuses to save once the source calendar %s", async (_name, replacement) => {
    const { repository, list, notifyCalendars } = await setup({ events: [source] });
    const save = vi.spyOn(repository, "create");
    await copy();
    const [local, google] = (await list.mock.results[0].value) as Calendar[];
    list.mockResolvedValue([local, ...replacement.map((change) => ({ ...google, ...change }))]);
    act(() => notifyCalendars());
    await flush();
    await pasteFromMenu();
    fireEvent.click(create());
    await flush();

    expect(screen.getByRole("alert").textContent).toBe(refused);
    expect(save).not.toHaveBeenCalled();
  });

  it("uses the default calendar for a new event", async () => {
    const { repository } = await setup();
    const save = vi.spyOn(repository, "create");
    await openMenu(slot());
    await choose("New event");
    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Fresh" } });
    fireEvent.click(create());
    await flush();

    expect(save.mock.calls[0][0]).toMatchObject({ calendarId: "local-personal" });
  });
});
