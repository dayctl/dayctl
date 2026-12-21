import type { UpdateManager } from "./updateManager";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

const STARTUP_DELAY = 3 * SECOND;
const CHECK_INTERVAL = 30 * MINUTE;
const FOCUS_INTERVAL = 5 * MINUTE;
const ONLINE_INTERVAL = 15 * SECOND;

const RETRY_INTERVALS = [MINUTE, 5 * MINUTE, 15 * MINUTE, CHECK_INTERVAL] as const;

export type UpdateCheckTrigger = "timer" | "focus" | "online" | "manual";

type CheckManager = Pick<UpdateManager, "check" | "getSnapshot">;

export function createUpdateCheckScheduler(
  manager: CheckManager,
  automaticPatchUpdates: () => boolean,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | null = null;
  let lastAttempt: number | null = null;
  let failures = 0;
  let disposed = false;

  function clearTimer() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function schedule(delay: number) {
    clearTimer();

    if (disposed) return;

    timer = setTimeout(() => {
      timer = undefined;
      void request("timer");
    }, delay);
  }

  function nextDelay(failed: boolean): number {
    if (!failed) {
      failures = 0;
      return CHECK_INTERVAL;
    }

    const index = Math.min(failures, RETRY_INTERVALS.length - 1);

    failures = Math.min(failures + 1, RETRY_INTERVALS.length);

    return RETRY_INTERVALS[index];
  }

  async function request(trigger: UpdateCheckTrigger): Promise<void> {
    if (disposed) return;
    if (inFlight) return inFlight;

    const { status } = manager.getSnapshot();

    if (status === "ready" || status === "installed") {
      if (trigger === "timer") schedule(CHECK_INTERVAL);
      return;
    }

    if (status === "checking" || status === "downloading" || status === "installing") {
      if (trigger === "timer") schedule(MINUTE);
      return;
    }

    const elapsed = lastAttempt === null ? Number.POSITIVE_INFINITY : Date.now() - lastAttempt;

    if (trigger === "focus" && elapsed >= 0 && elapsed < FOCUS_INTERVAL) {
      return;
    }

    if (trigger === "online" && elapsed >= 0 && elapsed < ONLINE_INTERVAL) {
      return;
    }

    clearTimer();
    lastAttempt = Date.now();

    let failed = false;

    const operation = Promise.resolve()
      .then(() => manager.check(automaticPatchUpdates))
      .then(() => {
        failed = manager.getSnapshot().status === "error";
      })
      .catch(() => {
        failed = true;
      })
      .finally(() => {
        inFlight = null;
        schedule(nextDelay(failed));
      });

    inFlight = operation;

    return operation;
  }

  function dispose() {
    disposed = true;
    clearTimer();
  }

  schedule(STARTUP_DELAY);

  return { request, dispose };
}

export type UpdateCheckScheduler = ReturnType<typeof createUpdateCheckScheduler>;
