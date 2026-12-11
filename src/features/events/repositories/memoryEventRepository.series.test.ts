import { expect, it } from "vitest";

import type { CreateSeriesInput } from "../event.types";
import { createMemoryEventRepository } from "./memoryEventRepository";

const window = { startDate: "2026-03-01", endDate: "2026-06-01", timeZone: "UTC" };

function input(recurrence: CreateSeriesInput["recurrence"], allDay = true): CreateSeriesInput {
  return {
    event: allDay
      ? {
          title: "Series",
          allDay: true,
          startsAt: "2026-03-27",
          endsAt: "2026-03-28",
          calendarId: "local-personal",
        }
      : {
          title: "Series",
          startsAt: "2026-03-27T09:00:00.000Z",
          endsAt: "2026-03-27T10:00:00.000Z",
          calendarId: "local-personal",
        },
    timeZone: "UTC",
    recurrence,
  };
}

async function starts(recurrence: CreateSeriesInput["recurrence"]) {
  const repository = createMemoryEventRepository();
  await repository.createSeries!(input(recurrence));
  const { events } = await repository.listRange(window);

  return events.map((event) => event.startsAt);
}

it("previews bounded occurrences without storing ordinary events", async () => {
  const repository = createMemoryEventRepository();
  const created = await repository.createSeries!(
    input({ frequency: "daily", interval: 2, end: { kind: "afterCount", count: 3 } }),
  );

  const { events } = await repository.listRange(window);

  expect(await repository.list()).toEqual([]);
  expect(events.map((event) => event.startsAt)).toEqual(["2026-03-27", "2026-03-29", "2026-03-31"]);
  expect(events[0].occurrence?.seriesId).toBe(created.seriesId);
});

it("follows weekday, weekday-position and date end rules", async () => {
  expect(
    await starts({
      frequency: "weekly",
      interval: 2,
      weekdays: ["friday", "monday"],
      end: { kind: "onDate", date: "2026-04-14" },
    }),
  ).toEqual(["2026-03-27", "2026-04-06", "2026-04-10"]);
  expect(
    await starts({
      frequency: "monthly",
      interval: 1,
      monthly: { kind: "weekdayPosition", position: -1 },
      end: { kind: "afterCount", count: 3 },
    }),
  ).toEqual(["2026-03-27", "2026-04-24", "2026-05-29"]);
});
