// @vitest-environment jsdom
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryEventRepository } from "../repositories/memoryEventRepository";

import { validEvent, setup } from "./useCalendarEvents.testSupport";

afterEach(cleanup);

describe("useCalendarEvents", () => {
  it("normalizes the event title", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent({
        ...validEvent,
        title: "  Project meeting  ",
      });
    });

    expect(result.current.events[0].title).toBe("Project meeting");
  });

  it("rejects an empty event title", async () => {
    const { result } = setup();

    await expect(
      result.current.createEvent({
        ...validEvent,
        title: " ",
      }),
    ).rejects.toThrow("Event title is required.");

    expect(result.current.events).toEqual([]);
  });

  it("rejects invalid date ranges", async () => {
    const { result } = setup();

    await expect(
      result.current.createEvent({
        ...validEvent,
        endsAt: validEvent.startsAt,
      }),
    ).rejects.toThrow("End time must be after start time.");
  });

  it("rejects malformed timestamps before changing application state", async () => {
    const { result } = setup();

    await expect(
      result.current.createEvent({
        ...validEvent,
        startsAt: "2026-02-30T09:00:00Z",
      }),
    ).rejects.toThrow("Invalid event date or time.");
    expect(result.current.events).toEqual([]);
  });

  it("leaves the event unchanged when an update fails validation", async () => {
    const { result } = setup();

    await act(async () => {
      await result.current.createEvent(validEvent);
    });
    const original = result.current.events[0];

    await expect(
      result.current.updateEvent(original.id, {
        ...validEvent,
        title: "Invalid update",
        endsAt: validEvent.startsAt,
      }),
    ).rejects.toThrow("End time must be after start time.");
    expect(result.current.events).toEqual([original]);
  });

  it("keeps the stored event when a delete fails", async () => {
    const repository = createMemoryEventRepository();
    const saved = await repository.create(validEvent);
    vi.spyOn(repository, "delete").mockRejectedValue(new Error("Disk full"));
    const { result } = setup(repository);

    await act(async () => {
      await expect(result.current.deleteEvent(saved.id)).rejects.toThrow("Disk full");
    });

    expect(result.current.events).toEqual([saved]);
  });

  it("refuses to change a recurring occurrence through a single-event command", async () => {
    const repository = createMemoryEventRepository();
    const update = vi.spyOn(repository, "update");
    const remove = vi.spyOn(repository, "delete");
    const { result } = setup(repository);
    await waitFor(() => expect(result.current.loadState.status).toBe("ready"));
    const occurrence = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e/20261217T090000";

    await expect(result.current.updateEvent(occurrence, validEvent)).rejects.toThrow(
      "A repeating event must be changed with a scope.",
    );
    await expect(result.current.deleteEvent(occurrence)).rejects.toThrow(
      "A repeating event must be changed with a scope.",
    );
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
