import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "../browser/overlapFixture";
import { OVERLAP_WEEK } from "../browser/overlapEvents";
import { FIXTURES } from "./performanceFixtures";
import type { Counters, Probe } from "./performanceProbe";
import { instrument } from "./performanceInstrumentation";
import { getDomStats, measure, nextFrame, resizeSidebar, settle } from "./performanceActions";
import {
  navigateCalendar,
  navigateMiniCalendar,
  scrollTimeline,
  selectTimelineEvents,
  switchPanelsAndCollapse,
  VIEWS,
} from "./performanceNavigation";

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
