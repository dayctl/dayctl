import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { OVERLAP_WEEK, openOverlapCalendar } from "../browser/overlapFixture";
import type { FixtureEvent } from "../browser/overlapFixture";

type View = "month" | "week" | "day";

const stamp = (hour: number, minute: number) =>
  `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

const dayOfYear = (offset: number) => {
  const date = new Date(Date.UTC(2026, 0, 1 + offset));

  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
};

const DENSE_JANUARY: FixtureEvent[] = Array.from({ length: 480 }, (_, index) => {
  const hour = 8 + (index % 10);
  const minute = (index % 4) * 15;

  return {
    id: `dense-${index}`,
    title: `Fixture ${index}`,
    day: dayOfYear(index % 28),
    start: stamp(hour, minute),
    end: stamp(hour + 1, minute),
    repeats: index % 5 === 0,
  };
});

const FOLLOWING_DAYS: FixtureEvent[] = Array.from({ length: 300 }, (_, index) => ({
  id: `following-${index}`,
  title: `Following ${index}`,
  day: dayOfYear(28 + index),
  start: stamp(9 + (index % 6), 0),
  end: stamp(10 + (index % 6), 0),
  repeats: index % 7 === 0,
}));

const DENSE_EVENTS: FixtureEvent[] = [...DENSE_JANUARY, ...FOLLOWING_DAYS];

const FIXTURES = { sparse: OVERLAP_WEEK, dense: DENSE_EVENTS };
const VIEWS: View[] = ["month", "week", "day"];

interface Counters {
  reactCommits: number;
  reactCommitMs: number;
  resizeObserverCallbacks: number;
  frameRequests: number;
}

interface Probe {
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

declare global {
  interface Window {
    __probe: Probe;
    __counters: Counters;
    __componentRenders?: Record<string, { count: number; ms: number }>;
  }
}

test.use({
  viewport: { width: 1440, height: 900 },
});

async function instrument(page: Page) {
  await page.addInitScript((profileComponents) => {
    const counters = {
      reactCommits: 0,
      reactCommitMs: 0,
      resizeObserverCallbacks: 0,
      frameRequests: 0,
    };

    window.__counters = counters;
    window.__componentRenders = profileComponents ? {} : undefined;

    Object.defineProperty(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
      configurable: true,
      value: {
        supportsFiber: true,
        renderers: new Map(),
        inject: () => 1,
        onScheduleFiberRoot: () => undefined,
        onCommitFiberUnmount: () => undefined,
        onPostCommitFiberRoot: () => undefined,
        checkDCE: () => undefined,
        onCommitFiberRoot: (_id: number, root: { current?: { actualDuration?: number } }) => {
          counters.reactCommits += 1;
          counters.reactCommitMs += root.current?.actualDuration ?? 0;

          const componentRenders = window.__componentRenders;

          if (!componentRenders) return;

          interface Fiber {
            type?: { displayName?: string; name?: string } | string | null;
            flags: number;
            actualDuration?: number;
            child: Fiber | null;
            sibling: Fiber | null;
            alternate: Fiber | null;
          }

          const visit = (fiber: Fiber | null): number => {
            let total = 0;

            for (let node = fiber; node; node = node.sibling) {
              const reused = node.alternate?.child === node.child;
              const children = reused ? 0 : visit(node.child);
              const actual = node.actualDuration ?? 0;

              if (node.flags & 1 && node.type && typeof node.type !== "string") {
                const name = node.type.displayName ?? node.type.name ?? "anonymous";
                const entry = (componentRenders[name] ??= { count: 0, ms: 0 });

                entry.count += 1;
                entry.ms += Math.max(0, actual - children);
              }

              total += actual;
            }

            return total;
          };

          visit((root.current as Fiber | undefined) ?? null);
        },
      },
    });

    const NativeResizeObserver = window.ResizeObserver;

    window.ResizeObserver = class extends NativeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          counters.resizeObserverCallbacks += 1;
          callback(entries, observer);
        });
      }
    };

    const nativeRequest = window.requestAnimationFrame.bind(window);

    window.requestAnimationFrame = (callback) => {
      counters.frameRequests += 1;
      return nativeRequest(callback);
    };
  }, process.env.PROFILE_COMPONENTS === "1");
}

async function startProbe(page: Page) {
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

async function stopProbe(page: Page) {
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

const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

async function settle(page: Page) {
  await nextFrame(page);
  await nextFrame(page);
}

async function measure(page: Page, run: () => Promise<void>) {
  await settle(page);
  await startProbe(page);

  try {
    await run();
    await settle(page);
  } catch (error) {
    await stopProbe(page);
    throw error;
  }

  return stopProbe(page);
}

async function getDomStats(page: Page) {
  return page.evaluate(() => {
    const count = (selector: string) =>
      document.querySelector(selector)?.querySelectorAll("*").length ?? 0;

    return {
      totalNodes: document.querySelectorAll("*").length,
      sidebarNodes: count(".app-shell__sidebar"),
      workspaceNodes: count(".app-shell__workspace"),
      calendarNodes: count(".calendar-gestures"),
      calendarEvents: document.querySelectorAll('.calendar-gestures [data-gesture="event"]').length,
      pagerPages: document.querySelectorAll(".calendar-gestures [data-pager-page]").length,
    };
  });
}

async function resizeSidebar(page: Page, label = "Resize sidebar") {
  const handle = page.getByRole("separator", {
    name: label,
    exact: true,
  });

  await expect(handle).toBeVisible();

  const box = await handle.boundingBox();

  if (!box) {
    throw new Error("Sidebar resize handle has no bounding box");
  }

  const width = Number(await handle.getAttribute("aria-valuenow"));
  const minimum = Number(await handle.getAttribute("aria-valuemin"));
  const maximum = Number(await handle.getAttribute("aria-valuemax"));

  expect(width).toBeGreaterThanOrEqual(minimum);
  expect(width).toBeLessThanOrEqual(maximum);
  expect(maximum).toBeGreaterThan(minimum);

  const y = box.y + box.height / 2;
  const start = box.x + box.width / 2;

  const moveToWidth = async (target: number) => {
    await page.mouse.move(start + target - width, y);
    await nextFrame(page);
  };

  const steps = 36;

  await page.mouse.move(start, y);
  await page.mouse.down();

  try {
    for (let step = 1; step <= steps; step += 1) {
      await moveToWidth(width + ((maximum - width) * step) / steps);
    }

    for (let step = 1; step <= steps; step += 1) {
      await moveToWidth(maximum - ((maximum - minimum) * step) / steps);
    }

    await moveToWidth(width);
  } finally {
    await page.mouse.up();
  }

  await expect(handle).toHaveAttribute("aria-valuenow", String(width));

  await page.mouse.move(start, y);
}

test("profiles independent Settings and event interactions", async ({ page }) => {
  test.setTimeout(60_000);
  await instrument(page);
  await openOverlapCalendar(page, OVERLAP_WEEK, { view: "week", realTimeProfiling: true });
  await settle(page);

  const settingsOpen = await measure(page, async () => {
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  });
  await page.waitForTimeout(220);

  const settingsNavigation = await measure(page, async () => {
    const navigation = page.getByRole("navigation", { name: "Settings sections" });
    for (const section of ["Appearance", "Keyboard", "General", "Appearance"]) {
      await navigation.getByRole("button", { name: section, exact: true }).click();
      await nextFrame(page);
    }
  });

  const settingsResize = await measure(page, () => resizeSidebar(page, "Resize settings"));
  const settingsNavigationResize = await measure(page, () =>
    resizeSidebar(page, "Resize settings navigation"),
  );

  const settingsClose = await measure(page, async () => {
    await page.getByRole("button", { name: "Close settings" }).click();
  });
  await page.waitForTimeout(220);

  const collapse = await measure(page, async () => {
    await page.getByRole("button", { name: "Hide sidebar" }).first().click();
  });
  await page.waitForTimeout(220);
  const expand = await measure(page, async () => {
    await page.getByRole("button", { name: "Show sidebar" }).click();
  });
  await page.waitForTimeout(220);

  const event = page.locator('[data-pager-current] [data-gesture="event"][data-event-id="alone"]');
  const drag = await measure(page, async () => {
    const bounds = await event.boundingBox();
    if (!bounds) throw new Error("Event has no bounding box");
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y + 36, { steps: 6 });
    await page.mouse.up();
  });

  const resize = await measure(page, async () => {
    const handle = page.locator(
      '[data-pager-current] [data-gesture="resize"][data-event-id="alone"][data-edge="end"]',
    );
    const bounds = await handle.boundingBox();
    if (!bounds) throw new Error("Event resize handle has no bounding box");
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 24, { steps: 5 });
    await page.mouse.up();
  });

  console.info(
    "INTERACTION_PROFILE",
    JSON.stringify({
      fixtureEvents: OVERLAP_WEEK.length,
      viewport: page.viewportSize(),
      settingsOpen,
      settingsNavigation,
      settingsResize,
      settingsNavigationResize,
      settingsClose,
      collapse,
      expand,
      drag,
      resize,
    }),
  );

  for (const result of [
    settingsOpen,
    settingsNavigation,
    settingsResize,
    settingsNavigationResize,
    settingsClose,
    collapse,
    expand,
    drag,
    resize,
  ]) {
    expect(result.frames).toBeGreaterThan(0);
  }
});

async function navigateMiniCalendar(page: Page) {
  const next = page.getByRole("button", {
    name: "Next month",
  });

  const previous = page.getByRole("button", {
    name: "Previous month",
  });

  for (let index = 0; index < 6; index += 1) {
    await next.click();
    await nextFrame(page);
  }

  for (let index = 0; index < 6; index += 1) {
    await previous.click();
    await nextFrame(page);
  }
}

async function switchPanelsAndCollapse(page: Page) {
  for (let index = 0; index < 4; index += 1) {
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();

    await nextFrame(page);

    await page.getByRole("button", { name: "Close settings" }).click();

    await nextFrame(page);

    await page.getByRole("button", { name: "Hide sidebar" }).first().click();

    await nextFrame(page);

    await page.getByRole("button", { name: "Show sidebar" }).click();

    await nextFrame(page);
  }
}

async function navigateCalendar(page: Page) {
  return page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>(".calendar-gestures");

    if (!root) {
      throw new Error("Calendar gesture root not found");
    }

    const heading = () => document.querySelector("h1")?.textContent ?? "";
    const events = () =>
      root.querySelectorAll('[data-pager-current] [data-gesture="event"]').length;
    const distance = root.clientWidth * 1.1;
    const headings = new Set([heading()]);
    let withEvents = 0;

    for (let index = 0; index < 18; index += 1) {
      const direction = index < 9 ? 1 : -1;

      root.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: distance * direction,
        }),
      );

      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      headings.add(heading());

      if (events() > 0) withEvents += 1;
    }

    return { headings: headings.size, stepsWithEvents: withEvents };
  });
}

async function scrollTimeline(page: Page) {
  return page.evaluate(async () => {
    const scroll = document
      .querySelector("[data-timeline-event]")
      ?.closest<HTMLElement>(".calendar-sidebar__section-content");

    if (!scroll) {
      throw new Error("Timeline scroll container not found");
    }

    const mounted = () => scroll.querySelectorAll("[data-timeline-event]").length;
    const peak = { rows: 0 };
    const span = scroll.scrollHeight - scroll.clientHeight;

    for (let step = 0; step <= 40; step += 1) {
      scroll.scrollTop = (span * step) / 40;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      peak.rows = Math.max(peak.rows, mounted());
    }

    scroll.scrollTop = 0;

    return { scrollSpan: span, peakMountedRows: peak.rows };
  });
}

async function selectTimelineEvents(page: Page) {
  const rows = page.locator("[data-timeline-event]");
  const count = Math.min(await rows.count(), 6);
  let confirmed = 0;

  for (let index = 0; index < count; index += 1) {
    const id = await rows.nth(index).getAttribute("data-timeline-event");
    const row = page.locator(`[data-timeline-event="${id}"]`);
    const heading = await page.locator("h1").textContent();

    await row.click();
    await nextFrame(page);

    const pressed = await row.getAttribute("aria-pressed");

    if (pressed === "true" || (await page.locator("h1").textContent()) !== heading) {
      confirmed += 1;
    }

    await page.keyboard.press("Escape");
    await nextFrame(page);
  }

  return { selected: count, confirmed };
}

for (const [density, events] of Object.entries(FIXTURES)) {
  for (const view of VIEWS) {
    test(`profiles the sidebar with ${density} events in ${view} view`, async ({ page }) => {
      test.setTimeout(120_000);

      await instrument(page);

      await openOverlapCalendar(page, events, {
        view,
        realTimeProfiling: true,
      });

      await settle(page);

      const domBefore = await getDomStats(page);

      const resize = await measure(page, () => resizeSidebar(page));

      const miniCalendar = await measure(page, () => navigateMiniCalendar(page));

      const panelAndCollapse = await measure(page, () => switchPanelsAndCollapse(page));

      let navigation = { headings: 0, stepsWithEvents: 0 };
      const calendarNavigation = await measure(page, async () => {
        navigation = await navigateCalendar(page);
      });

      await page.getByRole("button", { name: "Calendar", exact: true }).first().click();
      await settle(page);

      let timeline = { scrollSpan: 0, peakMountedRows: 0 };
      const timelineScroll = await measure(page, async () => {
        timeline = await scrollTimeline(page);
      });

      let selection = { selected: 0, confirmed: 0 };
      const timelineSelection = await measure(page, async () => {
        selection = await selectTimelineEvents(page);
      });

      const domAfter = await getDomStats(page);

      console.info(
        "SIDEBAR_PROFILE",
        JSON.stringify({
          density,
          view,
          fixtureEvents: events.length,
          domBefore,
          domAfter,
          resize,
          miniCalendar,
          panelAndCollapse,
          calendarNavigation,
          timelineScroll,
          timelineSelection,
          validation: { navigation, timeline, selection },
        }),
      );

      expect(resize.frames).toBeGreaterThan(0);
      expect(resize.handler.count).toBeGreaterThan(0);
      expect(resize.widthWrites).toBeGreaterThan(0);
      expect(miniCalendar.frames).toBeGreaterThan(0);
      expect(panelAndCollapse.frames).toBeGreaterThan(0);
      expect(calendarNavigation.frames).toBeGreaterThan(0);
      expect(navigation.headings).toBeGreaterThan(1);
      expect(selection.confirmed).toBe(selection.selected);
    });
  }
}
