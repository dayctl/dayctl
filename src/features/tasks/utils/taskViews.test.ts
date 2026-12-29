import { describe, expect, it } from "vitest";
import { makeBlock, makeIndex, makeList, makeTask, TODAY } from "../tasks.testSupport";
import { getPlanDay } from "./taskIndex";
import { countTasks, TASK_VIEWS, taskMatchesView } from "./taskViews";

const DAYS = [null, "2027-01-11", TODAY, "2027-01-20"];
const BLOCKS = [[], [11], [14], [20], [11, 20]];

const cases = [null, "list"].flatMap((listId) =>
  DAYS.flatMap((dueDate) =>
    BLOCKS.flatMap((days) => [
      ...DAYS.map((scheduledDate) => ({ listId, dueDate, days, scheduledDate, someday: false })),
      { listId, dueDate, days, scheduledDate: null, someday: true },
    ]),
  ),
);

describe("built-in views", () => {
  it.each(cases)("keeps $listId/$dueDate/$scheduledDate/$days/$someday visible", (entry) => {
    const { days, ...patch } = entry;
    const task = makeTask(patch);
    const blocks = days.map((day) => makeBlock(task, new Date(2027, 0, day, 9)));
    const views = TASK_VIEWS.filter((view) => taskMatchesView(view, task, blocks, TODAY));
    const plan = getPlanDay(task, blocks, TODAY);
    const homes = views.filter((view) => ["inbox", "anytime", "someday"].includes(view));

    expect(homes.length === 1 || (homes.length === 0 && plan !== null && plan > TODAY)).toBe(true);
    expect(views).not.toEqual([]);
    expect(views.includes("today") && views.includes("upcoming")).toBe(false);
  });

  it("uses the earliest planned day that is not over, else the latest past one", () => {
    const task = makeTask({ scheduledDate: "2027-01-18" });
    const block = (day: number) => makeBlock(task, new Date(2027, 0, day, 23, 30));

    expect(getPlanDay(task, [block(10), block(16)], TODAY)).toBe("2027-01-16");
    expect(getPlanDay(makeTask(), [block(10), block(12)], TODAY)).toBe("2027-01-12");
    expect(getPlanDay({ ...task, someday: true }, [block(16)], TODAY)).toBeNull();
  });

  it("counts open top-level tasks only", () => {
    const work = makeList("Work");
    const inbox = makeTask({ tags: ["Errand"] });
    const listed = makeTask({ listId: work.id, dueDate: TODAY, tags: ["errand"] });
    const index = makeIndex({
      lists: [work],
      tasks: [
        inbox,
        listed,
        makeTask({ parentId: listed.id }),
        makeTask({ listId: work.id, completedAt: "2027-01-02T08:00:00.000Z" }),
      ],
    });

    expect(countTasks(index)).toEqual({
      inbox: 1,
      today: 1,
      lists: new Map([[work.id, 1]]),
      tags: [{ tag: "Errand", count: 2 }],
    });
  });
});
