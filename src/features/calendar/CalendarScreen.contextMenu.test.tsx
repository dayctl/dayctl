import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { Calendar } from "../calendars/calendar.types";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import type { CalendarEvent } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { CalendarScreen } from "./CalendarScreen";
import { findDetails, overlay } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
const press = (key: string) => fireEvent.keyDown(window, { key });

function timed(id: string, day: string, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id,
    calendarId: "google-work",
    title: id,
    startsAt: localDateTimeToIso(day, "09:00"),
    endsAt: localDateTimeToIso(day, "10:00"),
    ...extra,
  };
}

interface SetupOptions {
  events?: CalendarEvent[];
  accessLevel?: Calendar["accessLevel"];
  view?: string;
}

async function setup({
  events = [timed("Review", "2026-12-08"), timed("Planning", "2026-12-09")],
  accessLevel = "writer",
  view = "w",
}: SetupOptions = {}) {
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "listRange").mockResolvedValue({ events, failures: [] });
  const calendarRepository = createMemoryCalendarRepository();
  const [local] = await calendarRepository.list();
  const list = vi.spyOn(calendarRepository, "list").mockResolvedValue([
    local,
    {
      ...local,
      id: "google-work",
      name: "Work",
      source: "google",
      accessLevel,
      isDefault: false,
    },
  ]);

  let notify = () => {};
  calendarRepository.subscribe = (listener) => {
    notify = () => listener();
    return Promise.resolve(() => undefined);
  };

  render(
    <PreferencesProvider>
      <CalendarScreen repository={repository} calendarRepository={calendarRepository} />
    </PreferencesProvider>,
  );
  await flush();
  press(view);
  await flush();

  return { repository, list, notifyCalendars: () => notify() };
}

const current = (selector: string) =>
  document.querySelector<HTMLElement>(`[data-pager-current] ${selector}`)!;
const chip = (id: string) => current(`[data-gesture="event"][data-event-id="${id}"]`);
const item = (name: string) => screen.getByRole("menuitem", { name });
const disabled = (name: string) => item(name).hasAttribute("data-disabled");
const menu = () => screen.queryByRole("menu");

async function openMenu(element: Element, init: MouseEventInit = {}) {
  const allowed = fireEvent.contextMenu(element, init);
  await flush();
  return allowed;
}

async function choose(name: string) {
  fireEvent.click(item(name));
  await flush();
}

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

describe("empty calendar context menu", () => {
  it("creates and pastes at the clicked time", async () => {
    const { repository } = await setup();
    const create = vi.spyOn(repository, "create");
    await openMenu(current('[data-gesture="slot"]'));
    expect(disabled("Paste event")).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await flush();

    await openMenu(chip("Review"));
    await choose("Copy event");
    const column = current('[data-gesture="slot"][data-date="2026-12-10"]');
    const { gridStart, gridEnd } = column.dataset;
    const height = Number(gridEnd) - Number(gridStart);
    vi.spyOn(column, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, height));
    await openMenu(column, { clientY: 14 * 60 + 40 - Number(gridStart) });
    await choose("Paste event");
    fireEvent.click(await screen.findByRole("button", { name: "Create event" }));
    await flush();

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        calendarId: "google-work",
        title: "Review",
        startsAt: localDateTimeToIso("2026-12-10", "14:30"),
        endsAt: localDateTimeToIso("2026-12-10", "15:30"),
      }),
      { minutes: [] },
    );
  });

  it("keeps the default start time of a month cell", async () => {
    await setup({ view: "m" });
    await openMenu(current('[data-gesture="day"][data-date="2026-12-10"]'));
    await choose("New event");

    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
  });

  it("creates an all-day event from the all-day row", async () => {
    await setup();
    await openMenu(current('[data-gesture="allday"][data-date="2026-12-10"]'));
    await choose("New event");

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("supports contextual copy and paste shortcuts", async () => {
    await setup();
    await openMenu(chip("Review"));

    fireEvent.keyDown(item("Open event"), {
      key: "y",
    });

    await flush();
    expect(menu()).toBeNull();

    await openMenu(current('[data-gesture="slot"]'));

    expect(disabled("Paste event")).toBe(false);

    fireEvent.keyDown(item("New event"), {
      key: "p",
    });

    expect(
      await screen.findByRole("button", {
        name: "Create event",
      }),
    ).toBeTruthy();
  });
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

describe("multi-day and timeline targets", () => {
  const trip: CalendarEvent = {
    id: "Trip",
    calendarId: "google-work",
    title: "Trip",
    allDay: true,
    startsAt: "2026-12-08",
    endsAt: "2026-12-11",
  };

  it("anchors a multi-day event at the clicked date", async () => {
    await setup({ events: [trip], view: "m" });
    const bar = chip("Trip");
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 20));
    await openMenu(bar, { clientX: 250 });
    await choose("Open event");

    expect(await findDetails()).toBeTruthy();
  });

  it("opens a timeline event from outside the visible range", async () => {
    const repository = createMemoryEventRepository();
    await repository.create({
      title: "Offsite",
      startsAt: localDateTimeToIso("2027-03-02", "09:00"),
      endsAt: localDateTimeToIso("2027-03-02", "10:00"),
    });
    render(
      <PreferencesProvider>
        <CalendarScreen repository={repository} />
      </PreferencesProvider>,
    );
    await flush();

    expect(document.querySelector('[data-gesture="event"]')).toBeNull();
    await openMenu(document.querySelector("[data-timeline-event]")!);
    await choose("Open event");

    expect((await findDetails()).textContent).toContain("Offsite");
  });
});
