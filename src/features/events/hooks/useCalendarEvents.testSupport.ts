import { renderHook } from "@testing-library/react";

import { createMemoryEventRepository } from "../repositories/memoryEventRepository";
import { useCalendarEvents } from "./useCalendarEvents";

export const validEvent = {
  title: "Project meeting",
  startsAt: "2026-12-17T09:00:00.000Z",
  endsAt: "2026-12-17T10:00:00.000Z",
};

const december = [{ startDate: "2026-12-01", endDate: "2027-01-01" }];

export function setup(repository = createMemoryEventRepository()) {
  return renderHook(() => useCalendarEvents(repository, december, "UTC"));
}
