import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CreateEventInput } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";

import { PREFERENCES_STORAGE_KEY, PREFERENCES_VERSION } from "../../app/preferences/preferences";
import { DEFAULT_PREFERENCES } from "../../app/preferences/preferenceDefaults";

import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import type { CalendarRepository } from "../calendars/calendarRepository";
import {
  flush,
  review,
  setup,
  press,
  showHintGeometry,
  status,
  prepareTests,
} from "./CalendarKeyboard.testSupport";

function readStoredVisibleHours(value: string | null): unknown {
  if (!value) {
    return null;
  }

  return (JSON.parse(value) as { visibleHours?: unknown }).visibleHours;
}

prepareTests();

describe("event navigation, clipboard and undo", () => {
  const second: CreateEventInput = {
    ...review,
    title: "Standup",
    startsAt: localDateTimeToIso("2026-12-09", "09:00"),
    endsAt: localDateTimeToIso("2026-12-09", "09:30"),
  };

  it("does not offer an event hidden outside the current viewport", async () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        version: PREFERENCES_VERSION,
        ...DEFAULT_PREFERENCES,
        visibleHours: { fullDay: false, startHour: 8, endHour: 18 },
      }),
    );
    const savedPreferences = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    const hidden: CreateEventInput = {
      ...review,
      startsAt: localDateTimeToIso("2026-12-08", "06:00"),
      endsAt: localDateTimeToIso("2026-12-08", "07:00"),
    };

    await setup([hidden]);

    expect(document.querySelector('[data-pager-current] [data-gesture="event"]')).toBeNull();
    const scroll = document.querySelector<HTMLElement>(".time-grid__scroll")!;
    scroll.scrollTop = 600;
    showHintGeometry();
    press("f");

    expect(screen.queryByRole("button", { name: "Restore hours" })).toBeNull();
    expect(document.querySelector("[data-event-hint]")).toBeNull();
    expect(scroll.scrollTop).toBe(600);
    expect(readStoredVisibleHours(localStorage.getItem(PREFERENCES_STORAGE_KEY))).toEqual(
      readStoredVisibleHours(savedPreferences),
    );

    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).not.toBeNull();
  });

  it("backs out of a partial multi-character label without selecting an event", async () => {
    const many = Array.from({ length: 27 }, (_, index) => ({
      ...review,
      title: `Event ${index}`,
    }));
    await setup(many);
    showHintGeometry();

    press("f");
    expect(document.querySelectorAll("[data-event-hint]")).toHaveLength(27);
    press("a");
    expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("a");
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");
    press("a");
    expect(status()).toBe("FIND EVENT");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector("[data-event-hint]")).toBeNull();
  });

  it("keeps read-only selected events openable but not editable or deletable", async () => {
    const repository = createMemoryCalendarRepository();
    const calendarRepository: CalendarRepository = {
      ...repository,
      list: async () => [
        ...(await repository.list()),
        {
          id: "shared-calendar",
          name: "Shared",
          color: "#64748b",
          source: "google",
          accessLevel: "reader",
          visible: true,
          isDefault: false,
          accountId: "account",
          accountEmail: "calendar@example.com",
        },
      ],
    };
    await setup([{ ...review, calendarId: "shared-calendar" }], "w", calendarRepository);
    showHintGeometry();

    press("fa");
    press("e");
    expect(screen.queryByLabelText("Event title")).toBeNull();
    press("x");
    expect(screen.queryByText(/Delete “Review”\?/)).toBeNull();
    expect(status()).toBe("NORMAL · EVENTS");
    press("Enter");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("opens details with Enter, edits with e and confirms deletion with x", async () => {
    const { repository } = await setup([review]);

    showHintGeometry();
    press("f");
    press("a");
    press("Enter");
    expect(screen.getByRole("dialog")).toBeTruthy();
    press("Escape");
    press("e");
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Review");
    fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "Escape" });
    expect(status()).toBe("NORMAL");
    press("Escape");
    expect(screen.getByRole("dialog")).toBeTruthy();

    press("x");
    expect(screen.getByText(/Delete “Review”\?/)).toBeTruthy();
    expect(await repository.list()).toHaveLength(1);
  });

  it("moves selection to a surviving event after deletion", async () => {
    await setup([review, second]);

    showHintGeometry();
    press("f");
    press("a");
    press("x");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await flush();

    expect(
      document.querySelector('[data-pager-current] [data-selected="true"][data-gesture="event"]')
        ?.textContent,
    ).toContain("Standup");
  });

  it("copies an event and pastes an unsaved draft at the cursor", async () => {
    const { repository, create } = await setup([review]);

    showHintGeometry();
    press("fay");
    press("Escape");
    press("2l");
    press("p");

    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Review");
    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("11:30");
    expect(create).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    await flush();

    const events = await repository.list();

    expect(events).toHaveLength(2);
    expect(new Set(events.map((event) => event.id)).size).toBe(2);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("does nothing for p without a copied event and for u without an undoable change", async () => {
    const { create, update } = await setup([review]);

    press("pu");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
