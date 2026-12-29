// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { createMemoryEventRepository } from "../repositories/memoryEventRepository";
import { useEventLibrary } from "./useEventLibrary";

afterEach(cleanup);

const input = {
  title: "Far away",
  startsAt: "2031-05-01T09:00:00.000Z",
  endsAt: "2031-05-01T10:00:00.000Z",
};

it("loads every event once and reloads after the data changed", async () => {
  const repository = createMemoryEventRepository();
  await repository.create(input);
  const list = vi.spyOn(repository, "list");
  const { result, rerender } = renderHook(({ revision }) => useEventLibrary(repository, revision), {
    initialProps: { revision: 0 },
  });

  await waitFor(() => expect(result.current.events).toHaveLength(1));
  rerender({ revision: 0 });
  expect(list).toHaveBeenCalledTimes(1);

  await repository.create({ ...input, title: "Another" });
  rerender({ revision: 1 });
  expect(result.current.events).toHaveLength(1);
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.events).toHaveLength(2));
  expect(list).toHaveBeenCalledTimes(2);
});

it("reports a failed load without discarding earlier events", async () => {
  const repository = createMemoryEventRepository();
  await repository.create(input);
  const { result, rerender } = renderHook(({ revision }) => useEventLibrary(repository, revision), {
    initialProps: { revision: 0 },
  });
  await waitFor(() => expect(result.current.loaded).toBe(true));

  vi.spyOn(repository, "list").mockRejectedValueOnce(new Error("Unable to access."));
  rerender({ revision: 1 });

  await waitFor(() => expect(result.current.error).toBe("Unable to access."));
  expect(result.current.events).toHaveLength(1);
});
