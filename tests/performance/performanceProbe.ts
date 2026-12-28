import type { Page } from "@playwright/test";

export interface Counters {
  reactCommits: number;
  reactCommitMs: number;
  resizeObserverCallbacks: number;
  frameRequests: number;
}

export interface Probe {
  frames: number[];
  handlers: number[];
  mutations: number;
  widthWrites: number;
  resizeObserverCallbacks: number;
  reactCommits: number;
  reactCommitMs: number;
  frameRequests: number;
  probeFrameRequests: number;
  running: boolean;
  last: number;
  frame: number | null;
  stop: () => void;
}

export async function startProbe(page: Page) {
  await page.evaluate(() => {
    const controller = new AbortController();
    const shell = document.querySelector<HTMLElement>(".app-shell");

    let previousWidth = shell?.style.getPropertyValue("--sidebar-width");
    let started: number | null = null;

    const probe: Probe = {
      frames: [],
      handlers: [],
      mutations: 0,
      widthWrites: 0,
      resizeObserverCallbacks: window.__counters.resizeObserverCallbacks,
      reactCommits: window.__counters.reactCommits,
      reactCommitMs: window.__counters.reactCommitMs,
      frameRequests: window.__counters.frameRequests,
      probeFrameRequests: 0,
      running: true,
      last: performance.now(),
      frame: null,
      stop: () => undefined,
    };

    window.__probe = probe;

    if (window.__componentRenders) window.__componentRenders = {};

    const recordMutations = (records: MutationRecord[]) => {
      probe.mutations += records.length;

      if (
        records.some(
          (record) =>
            record.target === shell &&
            record.type === "attributes" &&
            record.attributeName === "style",
        )
      ) {
        const width = shell?.style.getPropertyValue("--sidebar-width");

        if (width !== previousWidth) {
          probe.widthWrites += 1;
          previousWidth = width;
        }
      }
    };

    const observer = new MutationObserver(recordMutations);

    observer.observe(document.body, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });

    const handlerEvents = ["pointermove", "click", "wheel", "pointerdown", "pointerup"] as const;

    for (const type of handlerEvents) {
      window.addEventListener(
        type,
        () => {
          started = performance.now();
        },
        {
          capture: true,
          signal: controller.signal,
        },
      );

      window.addEventListener(
        type,
        () => {
          if (started === null) return;

          probe.handlers.push(performance.now() - started);
          started = null;
        },
        {
          signal: controller.signal,
        },
      );
    }

    probe.stop = () => {
      probe.running = false;

      if (probe.frame !== null) {
        cancelAnimationFrame(probe.frame);
        probe.frame = null;
      }

      recordMutations(observer.takeRecords());
      observer.disconnect();
      controller.abort();
    };

    const schedule = () => {
      probe.probeFrameRequests += 1;
      probe.frame = requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      probe.frame = null;

      if (!probe.running) return;

      probe.frames.push(now - probe.last);
      probe.last = now;

      schedule();
    };

    schedule();
  });
}

export async function stopProbe(page: Page) {
  return page.evaluate(() => {
    const probe = window.__probe;

    probe.stop();

    const stats = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const count = sorted.length;

      if (!count) {
        return {
          count: 0,
          mean: 0,
          median: 0,
          p95: 0,
          max: 0,
        };
      }

      const sum = sorted.reduce((total, value) => total + value, 0);
      const percentile = (fraction: number) => sorted[Math.max(0, Math.ceil(count * fraction) - 1)];

      return {
        count,
        mean: sum / count,
        median: (sorted[Math.floor((count - 1) / 2)] + sorted[Math.ceil((count - 1) / 2)]) / 2,
        p95: percentile(0.95),
        max: sorted[count - 1],
      };
    };

    const frames = probe.frames.slice(1);
    const overBudget = frames.filter((value) => value > 20).length;

    return {
      frame: stats(frames),
      handler: stats(probe.handlers),
      frames: frames.length,
      overBudget,
      overBudgetPercent: frames.length ? (overBudget / frames.length) * 100 : 0,
      mutations: probe.mutations,
      widthWrites: probe.widthWrites,
      resizeObserverCallbacks:
        window.__counters.resizeObserverCallbacks - probe.resizeObserverCallbacks,
      components: Object.entries(window.__componentRenders ?? {})
        .sort(([, a], [, b]) => b.ms - a.ms)
        .slice(0, 10)
        .map(([name, entry]) => `${name}:${entry.count}:${entry.ms.toFixed(1)}`),
      reactCommits: window.__counters.reactCommits - probe.reactCommits,
      reactCommitMs: window.__counters.reactCommitMs - probe.reactCommitMs,
      frameRequests:
        window.__counters.frameRequests - probe.frameRequests - probe.probeFrameRequests,
    };
  });
}
