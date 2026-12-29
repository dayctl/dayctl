// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { flushPendingWrites, registerPendingWrites } from "./pendingWrites";

afterEach(() => vi.useRealTimers());

it("commits the focused field before waiting for writes", async () => {
  const order: string[] = [];
  const field = document.body.appendChild(document.createElement("input"));
  field.addEventListener("blur", () => order.push("blur"));
  field.focus();
  const release = registerPendingWrites(() => {
    order.push("flush");
    return Promise.resolve();
  });

  await flushPendingWrites();
  release();
  field.remove();

  expect(order).toEqual(["blur", "flush"]);
});

it("does not block quitting when a write hangs or fails", async () => {
  vi.useFakeTimers();
  const releases = [
    registerPendingWrites(() => new Promise(() => {})),
    registerPendingWrites(() => Promise.reject(new Error("disk"))),
  ];
  const flushed = flushPendingWrites();
  await vi.runAllTimersAsync();

  await expect(flushed).resolves.toBeUndefined();
  releases.forEach((release) => release());
});
