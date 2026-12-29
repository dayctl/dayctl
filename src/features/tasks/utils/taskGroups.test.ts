import { expect, it } from "vitest";
import { makeBlock, makeIndex, makeList, makeTask } from "../tasks.testSupport";
import { createCompletedGroups } from "./completedGroups";
import { createTaskFilter } from "./taskFilter";
import { createTaskGroups } from "./taskGroups";
import type { TaskViewOptions } from "./taskGroups";

const options: TaskViewOptions = {
  view: "today",
  sort: "manual",
  filter: null,
  expanded: new Set(),
  kept: new Map(),
  completed: "all",
};

function titles(groups: ReturnType<typeof createTaskGroups>) {
  return groups.map((group) => group.rows.map((row) => row.task.title));
}

it("splits Today into overdue, scheduled in time order, and unscheduled by priority", () => {
  const missed = makeTask({ title: "Missed", dueDate: "2027-01-12" });
  const late = makeTask({ title: "Late", dueDate: "2027-01-12" });
  const early = makeTask({ title: "Early" });
  const low = makeTask({ title: "Low", scheduledDate: "2027-01-11" });
  const high = makeTask({ title: "High", priority: 3, scheduledDate: "2027-01-14" });
  const index = makeIndex({
    tasks: [missed, late, early, low, high],
    blocks: [
      makeBlock(late, new Date(2027, 0, 14, 15)),
      makeBlock(early, new Date(2027, 0, 13, 23, 30)),
    ],
  });

  const groups = createTaskGroups(index, options);

  expect(groups.map(({ key }) => key)).toEqual(["overdue", "scheduled", "unscheduled"]);
  expect(titles(groups)).toEqual([["Missed"], ["Early", "Late"], ["High", "Low"]]);
});

it("groups Upcoming by day and Anytime by list", () => {
  const work = makeList("Work");
  const index = makeIndex({
    lists: [work],
    tasks: [
      makeTask({ title: "B", dueDate: "2027-01-22" }),
      makeTask({ title: "A", scheduledDate: "2027-01-20", dueDate: "2027-02-01" }),
      makeTask({ title: "Listed", listId: work.id }),
      makeTask({ title: "Past", scheduledDate: "2027-01-02" }),
    ],
  });

  const upcoming = createTaskGroups(index, { ...options, view: "upcoming" });
  expect(upcoming.map((group) => group.day)).toEqual(["2027-01-20", "2027-01-22"]);
  const anytime = createTaskGroups(index, { ...options, view: "anytime" });
  expect(titles(anytime)).toEqual([["Past"], ["Listed"]]);
});

it("keeps a task completed in this view where it was", () => {
  const task = makeTask({ title: "Planned" });
  const block = makeBlock(task, new Date(2027, 0, 14, 18));
  const done = { ...task, completedAt: "2027-01-14T11:00:00.000Z" };
  const index = makeIndex({ tasks: [done] });

  expect(createTaskGroups(index, options)).toEqual([]);
  const kept = new Map([[task.id, { task, blocks: [block] }]]);
  const [group] = createTaskGroups(index, { ...options, kept });
  expect(group.rows[0]).toMatchObject({ task: done, block });
});

it("shows subtasks of expanded tasks and finds a task by its subtask", () => {
  const parent = makeTask({ title: "Workshop" });
  const child = makeTask({ title: "Book a room", parentId: parent.id });
  const index = makeIndex({ tasks: [parent, child] });
  const view = { ...options, view: "inbox" as const, expanded: new Set([parent.id]) };

  expect(titles(createTaskGroups(index, view))).toEqual([["Workshop", "Book a room"]]);
  const filtered = { ...view, filter: createTaskFilter("room") };
  expect(titles(createTaskGroups(index, filtered))[0]).toContain("Workshop");
  expect(createTaskGroups(index, { ...view, filter: createTaskFilter("paper") })).toEqual([]);
});

it("filters by tag and priority", () => {
  const task = makeTask({ title: "Paper", tags: ["errand"], priority: 3 });

  expect(createTaskFilter("  ")).toBeNull();
  expect(createTaskFilter("#err !high pap")?.(task)).toBe(true);
  expect(createTaskFilter("!low")?.(task)).toBe(false);
});

it("shows completed tasks down to the last loaded one", () => {
  const at = (day: number) => new Date(2027, 0, day, 9).toISOString();
  const parent = makeTask({ completedAt: at(12) });
  const index = makeIndex({
    tasks: [
      parent,
      makeTask({ parentId: parent.id, completedAt: at(12), completedWithParent: true }),
      makeTask({ completedAt: at(10) }),
      makeTask({ completedAt: at(2) }),
    ],
  });
  const completed = { completedAt: at(10), id: "" };
  const groups = createCompletedGroups(index, { ...options, completed });

  expect(groups.map((group) => [group.day, group.rows.length])).toEqual([
    ["2027-01-12", 1],
    ["2027-01-10", 1],
  ]);
});
