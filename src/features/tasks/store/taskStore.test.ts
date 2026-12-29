import { expect, it, vi } from "vitest";
import { createMemoryTaskRepository } from "../memoryTaskRepository";
import { makeList, makeTask } from "../tasks.testSupport";
import { createTaskStore } from "./taskStore";

async function setup() {
  const repository = createMemoryTaskRepository();
  const task = makeTask({ title: "Stored" });
  await repository.change({ tasks: [task] });
  const store = createTaskStore(repository);
  await store.load();

  return { repository, store, task };
}

const title = (store: Awaited<ReturnType<typeof setup>>["store"], id: string) =>
  store.getSnapshot().data.tasks.get(id)?.title;

it("shows a change at once, saves in order and undoes it", async () => {
  const { repository, store, task } = await setup();
  const save = vi.spyOn(repository, "change");

  store.change({ tasks: [{ ...task, title: "One" }] }, "Rename");
  store.change({ tasks: [{ ...task, title: "Two" }] }, "Rename");
  expect(title(store, task.id)).toBe("Two");
  expect(store.getSnapshot().saving).toBe(true);

  await store.flush();
  expect(save.mock.calls.map(([change]) => change.tasks?.[0].title)).toEqual(["One", "Two"]);
  expect(store.getSnapshot().saving).toBe(false);

  expect(store.undo()?.label).toBe("Rename");
  expect(title(store, task.id)).toBe("One");
  store.undo();
  expect(store.undo()).toBeNull();
  await store.flush();
  expect((await repository.listOpen()).tasks).toEqual([task]);
});

it("takes back a failed change with the changes that followed it and retries them", async () => {
  const { repository, store, task } = await setup();
  const created = makeTask({ title: "Created" });
  vi.spyOn(repository, "change").mockRejectedValueOnce(new Error("Disk is full."));

  store.change({ tasks: [created] }, "New task");
  store.change({ tasks: [{ ...created, title: "Edited" }] }, "Rename");
  await store.flush();

  expect(title(store, created.id)).toBeUndefined();
  expect(title(store, task.id)).toBe("Stored");
  expect(store.getSnapshot()).toMatchObject({
    undo: [],
    saving: false,
    failure: { message: "Disk is full.", changes: [{ label: "New task" }, { label: "Rename" }] },
  });

  store.retry();
  expect(store.getSnapshot().failure).toBeNull();
  await store.flush();
  expect(title(store, created.id)).toBe("Edited");
  expect((await repository.listOpen()).tasks).toHaveLength(2);
});

it("a read that started earlier never replaces a newer change", async () => {
  const { repository, store, task } = await setup();
  const reload = store.load();
  const completed = store.loadCompleted();

  store.change({ tasks: [{ ...task, title: "Newer" }] }, "Rename");
  expect(title(store, task.id)).toBe("Newer");
  await Promise.all([reload, completed, store.flush()]);
  expect(title(store, task.id)).toBe("Newer");
  expect((await repository.listOpen()).tasks[0].title).toBe("Newer");
});

it("reports a failed load and recovers", async () => {
  const { repository, store } = await setup();
  vi.spyOn(repository, "listOpen").mockRejectedValueOnce(new Error("No storage."));

  await store.load();
  expect(store.getSnapshot()).toMatchObject({ status: "failed", loadError: "No storage." });
  await store.load();
  expect(store.getSnapshot().status).toBe("ready");
});

it("loads completed tasks in pages", async () => {
  const { repository, store } = await setup();
  const completed = Array.from({ length: 150 }, (_, index) =>
    makeTask({ completedAt: new Date(2027, 0, 1, 0, index).toISOString() }),
  );
  await repository.change({ tasks: completed });

  await store.loadCompleted();
  expect(store.getSnapshot().data.tasks.size).toBe(101);
  await store.loadCompleted();
  expect(store.getSnapshot().data.tasks.size).toBe(151);
  expect(store.getSnapshot().completed).toBe("all");
});

it("deleting a list keeps its tasks and ends the undo history", async () => {
  const { store, task } = await setup();
  const work = makeList("Work");
  store.change({ lists: [work], tasks: [{ ...task, listId: work.id }] }, "Move");
  store.change({ removedLists: [work.id] }, "Delete list", false);
  await store.flush();

  expect(store.getSnapshot().data.tasks.get(task.id)?.listId).toBeNull();
  expect(store.getSnapshot().undo).toEqual([]);
});

it("renames and removes a tag in every spelling, beyond ASCII letters too", async () => {
  const { repository, store } = await setup();
  const tagged = makeTask({ tags: ["émile", "ŘÍJEN"] });
  const plain = makeTask({ tags: ["emile"] });
  await repository.change({ tasks: [tagged, plain] });
  await store.load();
  const tags = (id: string) => store.getSnapshot().data.tasks.get(id)?.tags;

  await store.renameTag("Émile", "říjen");
  expect(tags(tagged.id)).toEqual(["říjen"]);
  expect(tags(plain.id)).toEqual(["emile"]);

  await store.renameTag("ŘÍJEN", null);
  expect(tags(tagged.id)).toEqual([]);
});
