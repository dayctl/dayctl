import { expect, it, vi } from "vitest";

import { addCalendarDays } from "../../events/utils/eventDate";
import { createMemoryTaskRepository } from "../memoryTaskRepository";
import { createTaskStore } from "../store/taskStore";
import { makeIndex, makeTask } from "../tasks.testSupport";
import { createTaskActions } from "./taskActions";
import { getTaskCalendarItems } from "./taskCalendarItems";
import { createTaskIndex } from "./taskIndex";
import type { TaskIndex } from "./taskIndex";

const DAYS = ["2027-01-14", "2027-03-14", "2027-03-28", "2027-10-31", "2027-11-07"];

async function setup() {
  const store = createTaskStore(createMemoryTaskRepository());
  await store.load();
  const task = makeTask({ dueDate: DAYS[0] });
  store.change({ tasks: [task] }, "New task");
  const getIndex = (): TaskIndex => createTaskIndex(store.getSnapshot().data, DAYS[0]);

  return { actions: createTaskActions({ store, getIndex, onNotice: vi.fn() }), getIndex, task };
}

it.each(DAYS)("places a block at local wall time with its full length on %s", async (date) => {
  const { actions, task } = await setup();
  const block = actions.addBlock(task.id, { date, minute: 9 * 60, duration: 90 });
  const start = new Date(block?.startsAt ?? "");

  expect([start.getHours(), start.getMinutes()]).toEqual([9, 0]);
  expect(Date.parse(block?.endsAt ?? "") - start.getTime()).toBe(90 * 60_000);
});

it.each(DAYS)("shows a block that crosses midnight on both days around %s", async (date) => {
  const { actions, getIndex, task } = await setup();
  actions.addBlock(task.id, { date, minute: 23 * 60, duration: 120 });
  const following = addCalendarDays(date, 1);
  const shown = (startDate: string, endDate: string) =>
    getTaskCalendarItems(getIndex(), { startDate, endDate, blocks: true, dueDates: false }).length;

  expect(shown(date, following)).toBe(1);
  expect(shown(following, addCalendarDays(following, 1))).toBe(1);
});

it("keeps a due date on its day in every time zone", () => {
  const task = makeTask({ dueDate: "2027-03-28" });

  expect(
    getTaskCalendarItems(makeIndex({ tasks: [task] }), {
      startDate: "2027-03-28",
      endDate: "2027-03-29",
      blocks: true,
      dueDates: true,
    }),
  ).toMatchObject([{ allDay: true, startsAt: "2027-03-28", endsAt: "2027-03-29" }]);
});
