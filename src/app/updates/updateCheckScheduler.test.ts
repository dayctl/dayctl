import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createUpdateManager } from "./updateManager";
import { createUpdateCheckScheduler } from "./updateCheckScheduler";

const MINUTE = 60_000;

describe("updateCheckScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  function setup() {
    const check = vi.fn(() => Promise.resolve(null));
    const manager = createUpdateManager({ check });
    const scheduler = createUpdateCheckScheduler(manager, () => true);

    return { check, manager, scheduler };
  }

  it("checks automatically after startup", async () => {
    const { check, scheduler } = setup();

    await vi.advanceTimersByTimeAsync(2_999);
    expect(check).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledOnce();

    scheduler.dispose();
  });

  it("checks every thirty minutes", async () => {
    const { check, scheduler } = setup();

    await vi.advanceTimersByTimeAsync(3_000);
    await vi.advanceTimersByTimeAsync(30 * MINUTE);

    expect(check).toHaveBeenCalledTimes(2);

    scheduler.dispose();
  });

  it("throttles focus checks", async () => {
    const { check, scheduler } = setup();

    await scheduler.request("manual");
    await scheduler.request("focus");

    expect(check).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    await scheduler.request("focus");

    expect(check).toHaveBeenCalledTimes(2);

    scheduler.dispose();
  });

  it("checks immediately when requested manually", async () => {
    const { check, scheduler } = setup();

    await scheduler.request("manual");
    await scheduler.request("manual");

    expect(check).toHaveBeenCalledTimes(2);

    scheduler.dispose();
  });

  it("deduplicates concurrent triggers", async () => {
    const { check, scheduler } = setup();

    await Promise.all([
      scheduler.request("manual"),
      scheduler.request("focus"),
      scheduler.request("online"),
    ]);

    expect(check).toHaveBeenCalledOnce();

    scheduler.dispose();
  });

  it("throttles network recovery checks", async () => {
    const { check, scheduler } = setup();

    await scheduler.request("manual");
    await scheduler.request("online");

    expect(check).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(15_000);
    await scheduler.request("online");

    expect(check).toHaveBeenCalledTimes(2);

    scheduler.dispose();
  });

  it("retries after a failed check", async () => {
    const { check, scheduler } = setup();

    check.mockRejectedValueOnce(new Error("offline"));

    await vi.advanceTimersByTimeAsync(3_000);

    expect(check).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(MINUTE);

    expect(check).toHaveBeenCalledTimes(2);

    scheduler.dispose();
  });

  it("increases the retry interval after repeated failures", async () => {
    const { check, scheduler } = setup();

    check.mockRejectedValue(new Error("offline"));

    await vi.advanceTimersByTimeAsync(3_000);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(check).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(check).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(15 * MINUTE);
    expect(check).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(30 * MINUTE);
    expect(check).toHaveBeenCalledTimes(5);

    scheduler.dispose();
  });

  it("stops scheduling after disposal", async () => {
    const { check, scheduler } = setup();

    scheduler.dispose();

    await vi.advanceTimersByTimeAsync(60 * MINUTE);
    await scheduler.request("manual");

    expect(check).not.toHaveBeenCalled();
  });
});
