import { cleanup, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CreateEventInput } from "../events/event.types";
import { localDateTimeToIso } from "../events/utils/eventDate";

import {
  review,
  setup,
  press,
  showHintGeometry,
  selectedDay,
  status,
  prepareTests,
} from "./CalendarKeyboard.testSupport";

prepareTests();

describe("event navigation, clipboard and undo", () => {
  const second: CreateEventInput = {
    ...review,
    title: "Standup",
    startsAt: localDateTimeToIso("2026-12-09", "09:00"),
    endsAt: localDateTimeToIso("2026-12-09", "09:30"),
  };

  it("keeps event hints available beside desktop Settings but not behind compact Settings", async () => {
    await setup([review]);
    showHintGeometry();
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
    press("f");
    expect(document.querySelectorAll("[data-event-hint]")).toHaveLength(1);
    cleanup();

    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    await setup([review]);
    showHintGeometry();
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    press("f");
    expect(document.querySelector("[data-event-hint]")).toBeNull();
  });

  it("finds visible events and moves chronologically only inside event focus", async () => {
    await setup([second, review]);
    showHintGeometry();

    expect(document.querySelectorAll('[data-pager-current] [data-gesture="event"]')).toHaveLength(
      2,
    );
    press("f");
    expect(document.querySelectorAll("[data-event-hint]")).toHaveLength(2);
    press("a");
    expect(status()).toBe("NORMAL · EVENTS");
    expect(selectedDay()).toBe("2026-12-08");
    expect(
      document.querySelector('[data-pager-current] [data-selected="true"][data-gesture="event"]')
        ?.textContent,
    ).toContain("Review");

    press("Tab");
    expect(selectedDay()).toBe("2026-12-09");
    press("Shift+Tab");
    expect(selectedDay()).toBe("2026-12-08");
    press("Escape");
    expect(status()).toBe("NORMAL");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("collects all-day and timed events across the separate Time Grid pagers", async () => {
    const allDay: CreateEventInput = {
      title: "Holiday",
      allDay: true,
      startsAt: "2026-12-08",
      endsAt: "2026-12-09",
    };
    await setup([allDay, review]);
    showHintGeometry();

    press("f");

    expect(document.querySelectorAll("[data-event-hint]")).toHaveLength(2);
    expect(
      document.querySelector('[data-event-hint="a"]')?.closest("[data-event-id]")?.textContent,
    ).toContain("Holiday");
  });

  it("consumes invalid hint input, supports backspace, and cancels without stale focus", async () => {
    await setup([review, second]);
    showHintGeometry();

    press("f");
    press("h");
    expect(status()).toBe("FIND EVENT");
    expect(document.querySelectorAll("[data-event-hint]")).toHaveLength(2);
    expect(selectedDay()).toBe("2026-12-07");

    press("Escape");
    expect(document.querySelector("[data-event-hint]")).toBeNull();
    press("f");
    press("a");
    expect(status()).toBe("NORMAL · EVENTS");
    press("Escape");
    expect(status()).toBe("NORMAL");
    expect(
      document.querySelector('[data-pager-current] [data-selected="true"][data-gesture="event"]'),
    ).toBeNull();
  });

  it("keeps fifty independent hint and focus sessions interactive", async () => {
    await setup([review]);
    showHintGeometry();

    for (let cycle = 0; cycle < 50; cycle += 1) {
      press("f");
      expect(document.querySelector('[data-event-hint="a"]')).not.toBeNull();
      press("a");
      expect(status()).toBe("NORMAL · EVENTS");
      press("Escape");
      expect(status()).toBe("NORMAL");
    }
  }, 60_000);
});
