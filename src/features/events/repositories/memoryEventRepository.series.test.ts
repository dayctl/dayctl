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

async function stored(recurrence: CreateSeriesInput["recurrence"]) {
  const repository = createMemoryEventRepository();
  const { seriesId } = await repository.createSeries!(input(recurrence));

  const target = async (day: string) => {
    const { events } = await repository.listRange(window);
    const occurrence = events.find((event) => event.occurrence?.seriesId === seriesId)?.occurrence;

    return { seriesId, originalStart: day, revision: occurrence?.revision ?? "" };
  };

  return { repository, seriesId, target };
}

const daily = { frequency: "daily", interval: 1, end: { kind: "afterCount", count: 5 } } as const;
const moved = {
  title: "Moved",
  allDay: true,
  startsAt: "2026-03-30",
  endsAt: "2026-03-31",
} as const;

it("changes one occurrence without changing its identity or the others", async () => {
  const { repository, seriesId, target } = await stored(daily);

  await repository.updateOccurrence!({
    target: await target("20260328"),
    scope: "occurrence",
    event: moved,
    timeZone: "UTC",
  });
  await repository.updateOccurrence!({
    target: await target("20260328"),
    scope: "occurrence",
    event: { ...moved, title: "Moved again" },
    timeZone: "UTC",
  });
  const { events } = await repository.listRange(window);
  const changed = events.find((event) => event.id === `${seriesId}/20260328`);

  expect(events).toHaveLength(5);
  expect(changed).toMatchObject({ title: "Moved again", startsAt: "2026-03-30" });
  expect(changed?.occurrence?.modified).toBe(true);
  expect(events.filter((event) => event.title === "Series")).toHaveLength(4);
});

it("cancels one occurrence and keeps it out of later expansions", async () => {
  const { repository, target } = await stored(daily);

  await repository.deleteOccurrence!({ target: await target("20260329"), scope: "occurrence" });

  expect((await repository.listRange(window)).events.map((event) => event.startsAt)).toEqual([
    "2026-03-27",
    "2026-03-28",
    "2026-03-30",
    "2026-03-31",
  ]);
  expect((await repository.listRange(window)).events).toHaveLength(4);
});

it("splits at the original position and moves later changes to the new series", async () => {
  const { repository, seriesId, target } = await stored({ ...daily, end: { kind: "never" } });

  const result = await repository.updateOccurrence!({
    target: await target("20260330"),
    scope: "following",
    event: { ...moved, title: "From Monday", startsAt: "2026-03-30", endsAt: "2026-03-31" },
    timeZone: "UTC",
  });
  const { events } = await repository.listRange(window);

  expect(result.createdSeriesId).toBeDefined();
  expect(events.filter((event) => event.occurrence?.seriesId === seriesId)).toHaveLength(3);
  expect(
    events.filter((event) => event.occurrence?.seriesId === result.createdSeriesId)[0],
  ).toMatchObject({ title: "From Monday", startsAt: "2026-03-30" });
});

it("deletes this and following events by truncating, or the whole series", async () => {
  const { repository, target } = await stored(daily);

  await repository.deleteOccurrence!({ target: await target("20260329"), scope: "following" });
  expect((await repository.listRange(window)).events).toHaveLength(2);

  const result = await repository.deleteOccurrence!({
    target: await target("20260327"),
    scope: "series",
  });
  expect(result.deleted).toBe(true);
  expect((await repository.listRange(window)).events).toEqual([]);
});

it("refuses an occurrence of a series that no longer exists", async () => {
  const { repository } = await stored(daily);

  await expect(
    repository.deleteOccurrence!({
      target: { seriesId: "gone", originalStart: "20260327", revision: "1" },
      scope: "occurrence",
    }),
  ).rejects.toThrow("no longer exists");
});

it("refuses a request made against an older revision and writes nothing", async () => {
  const { repository, target } = await stored(daily);
  const seen = await target("20260328");

  await repository.deleteOccurrence!({ target: seen, scope: "occurrence" });
  await expect(
    repository.updateOccurrence!({
      target: seen,
      scope: "series",
      event: moved,
      timeZone: "UTC",
    }),
  ).rejects.toMatchObject({ code: "OCCURRENCE_STALE" });
  expect((await repository.listRange(window)).events).toHaveLength(4);
});
