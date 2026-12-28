import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { localDateTimeToIso } from "../events/utils/eventDate";

import { event, flush, renderDay, current, prepareTests } from "./CalendarInteractions.testSupport";

function dragTo(minute: number, finish: "pointerUp" | "pointerCancel" | "escape" = "pointerUp") {
  const column = current('[data-gesture="slot"]');
  const source = current('[data-gesture="event"]');

  column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
  document.elementFromPoint = () => column;

  const pointer = (y: number) => ({
    pointerType: "mouse",
    pointerId: 1,
    button: 0,
    clientX: 100,
    clientY: y,
  });

  fireEvent.pointerDown(source, pointer(540));
  fireEvent.pointerMove(source, pointer(minute - 20));

  if (finish === "escape") {
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(source, pointer(minute));
  } else {
    fireEvent[finish](source, pointer(minute));
  }
}

prepareTests();

describe("event movement", () => {
  it("saves one update from the release position and undoes it", async () => {
    const { repository, update } = await renderDay();

    dragTo(660);
    await flush();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
    expect((await repository.list())[0]).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-07", "11:00"),
      endsAt: localDateTimeToIso("2026-12-07", "12:00"),
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await flush();

    expect((await repository.list())[0].startsAt).toBe(event.startsAt);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it.each(["pointerCancel", "escape"] as const)("writes nothing after %s", async (finish) => {
    const { update } = await renderDay();

    dragTo(660, finish);
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it("writes nothing for an unchanged move", async () => {
    const { update } = await renderDay();

    dragTo(540);
    await flush();

    expect(update).not.toHaveBeenCalled();
  });

  it("restores the event and reports a failed save", async () => {
    const { update } = await renderDay();
    update.mockRejectedValueOnce(new Error("disk"));

    dragTo(660);
    await flush();

    expect(screen.getByRole("alert").textContent).toContain("unchanged");
    expect(current('[data-gesture="event"]').getAttribute("aria-label")).toContain("09:00");
  });

  it("refuses to undo over a newer change", async () => {
    const { repository, update } = await renderDay();

    dragTo(660);
    await flush();
    fireEvent.click(current('[data-gesture="event"]'));
    fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await flush();

    expect((await repository.list())[0].title).toBe("Renamed");
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("opens the form for a dragged empty range without creating a record", async () => {
    const { repository } = await renderDay([]);
    const column = current('[data-gesture="slot"]');
    column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;
    document.elementFromPoint = () => column;
    const mouse = (y: number) => ({
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: 300,
      clientY: y,
    });

    fireEvent.pointerDown(column, mouse(600));
    fireEvent.pointerMove(column, mouse(680));
    fireEvent.pointerUp(column, mouse(680));

    expect(document.activeElement).toBe(screen.getByLabelText("Event title"));
    expect(screen.getByRole("dialog", { name: "New event" }).getAttribute("data-align")).toBe(
      "end",
    );
    expect(current("[data-event-draft]").textContent).toContain("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("11:30");
    expect(await repository.list()).toEqual([]);
  });

  it("keeps the drag overlay until the gesture ends", async () => {
    const { update } = await renderDay();
    const column = current('[data-gesture="slot"]');
    const source = current('[data-gesture="event"]');

    column.getBoundingClientRect = () => ({ top: 0, height: 1440 }) as DOMRect;

    document.elementFromPoint = (_, y) => (y === 540 ? source : column);

    const pointer = (y: number) => ({
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: y,
    });

    fireEvent.pointerDown(source, pointer(540));
    fireEvent.pointerMove(source, pointer(620));

    const overlay = document.querySelector(".calendar-drag-overlay");
    expect(overlay).not.toBeNull();

    fireEvent.pointerMove(source, pointer(640));

    expect(document.querySelector(".calendar-drag-overlay")).toBe(overlay);
    expect(update).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(document.querySelector(".calendar-drag-overlay")).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
