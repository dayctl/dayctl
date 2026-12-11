import { expect, it } from "vitest";

import { createMemoryEventRepository } from "./memoryEventRepository";

it("lists events overlapping a half-open range, including all-day and multi-day events", async () => {
  const repository = createMemoryEventRepository();
  const day = (startsAt: string, endsAt: string) =>
    repository.create({ title: startsAt, allDay: true, startsAt, endsAt });
  await day("2026-06-09", "2026-06-10");
  const crossing = await day("2026-06-09", "2026-06-12");
  const inside = await day("2026-06-10", "2026-06-11");
  await day("2026-06-11", "2026-06-12");
  const timed = await repository.create({
    title: "Timed",
    startsAt: new Date(2026, 5, 10, 23, 0).toISOString(),
    endsAt: new Date(2026, 5, 11, 1, 0).toISOString(),
  });
  await repository.create({
    title: "Ends at midnight",
    startsAt: new Date(2026, 5, 9, 22, 0).toISOString(),
    endsAt: new Date(2026, 5, 10, 0, 0).toISOString(),
  });

  const result = await repository.listRange({
    startDate: "2026-06-10",
    endDate: "2026-06-11",
    timeZone: "UTC",
  });

  expect(result.events.map((event) => event.id).sort()).toEqual(
    [crossing.id, inside.id, timed.id].sort(),
  );
  expect(result.failures).toEqual([]);
});
