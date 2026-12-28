import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  flush,
  review,
  setup,
  press,
  selectedDay,
  status,
  draftColumns,
  prepareTests,
} from "./CalendarKeyboard.testSupport";

prepareTests();

describe("modes and safety", () => {
  it("shows the mode and pending keys", async () => {
    await setup();

    expect(status()).toBe("NORMAL");
    press("2g");
    expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("2g");
    press("Escape");
    expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");
    press("v");
    expect(status()).toBe("VISUAL");
    press("Escape");
    press("V");
    expect(status()).toBe("VISUAL LINE");
    press("Escape");
    press("a");
    expect(status()).toBe("INSERT");
  });

  it("never runs bindings while typing in the editor or the command line", async () => {
    await setup();
    press("a");
    const title = screen.getByLabelText<HTMLInputElement>("Event title");

    press("jjll3t", title);
    fireEvent.change(title, { target: { value: "hjkl" } });

    expect(title.value).toBe("hjkl");
    expect(selectedDay()).toBe("2026-12-07");
  });

  it("ignores platform shortcuts and keys already handled elsewhere", async () => {
    await setup();

    fireEvent.keyDown(window, { key: "l", metaKey: true });
    fireEvent.keyDown(window, { key: "l", ctrlKey: true });
    fireEvent.keyDown(window, { key: "l", isComposing: true });

    expect(selectedDay()).toBe("2026-12-07");
  });

  it("keeps Vim letters inert and moves with arrows when Vim mode is off", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));
    press("l");

    expect(selectedDay()).toBe("2026-12-07");
    expect(status()).toBe("Vim off");

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(selectedDay()).toBe("2026-12-08");
  });

  it("lets Tab keep its native behaviour outside event focus", async () => {
    await setup([review]);
    const event = new KeyboardEvent("keydown", { key: "Tab", cancelable: true, bubbles: true });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});

describe("sidebar", () => {
  it("toggles the persisted desktop sidebar without moving the cursor", async () => {
    await setup();
    const shell = document.querySelector<HTMLElement>(".app-shell")!;

    press("3l");
    const before = shell.dataset.sidebarVisible;
    press("b");

    expect(shell.dataset.sidebarVisible).not.toBe(before);
    expect(selectedDay()).toBe("2026-12-10");
    press("b");
    expect(shell.dataset.sidebarVisible).toBe(before);
  });
});

describe("interaction ownership", () => {
  function startDrag() {
    const source = document.querySelector<HTMLElement>(
      '[data-pager-current] [data-gesture="event"]',
    )!;
    const column = document.querySelector<HTMLElement>(
      '[data-pager-current] [data-gesture="slot"][data-date="2026-12-08"]',
    )!;
    const pointer = (y: number) => ({
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: y,
    });

    column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
    document.elementFromPoint = () => column;
    fireEvent.pointerDown(source, pointer(600));
    fireEvent.pointerMove(source, pointer(700));

    return { source, pointer };
  }

  afterEach(() => {
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });

  it("rejects calendar commands while an event drag owns the pointer", async () => {
    const { update } = await setup([review]);
    const { source, pointer } = startDrag();

    press("3lva");
    expect(selectedDay()).toBe("2026-12-07");
    expect(status()).toBe("NORMAL");

    press("Escape");
    fireEvent.pointerUp(source, pointer(700));
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it("clears a keyboard selection when the pointer takes over", async () => {
    await setup();

    press("v2l");
    fireEvent.pointerDown(document.body, { pointerType: "mouse", pointerId: 1 });

    expect(status()).toBe("NORMAL");
    expect(draftColumns()).toEqual([]);
  });

  it("undoes the last reschedule once, and refuses over a newer change", async () => {
    const { repository, update } = await setup([review]);
    const { source, pointer } = startDrag();

    fireEvent.pointerUp(source, pointer(700));
    await flush();
    expect(update).toHaveBeenCalledTimes(1);

    press("u");
    await flush();

    expect((await repository.list())[0].startsAt).toBe(review.startsAt);
    expect(update).toHaveBeenCalledTimes(2);

    press("u");
    await flush();
    expect(update).toHaveBeenCalledTimes(2);
  });
});
