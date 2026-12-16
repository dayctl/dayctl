import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";
import type { FixtureEvent } from "./overlapFixture";

test.use({ viewport: { width: 1440, height: 900 } });

const events: FixtureEvent[] = Array.from({ length: 120 }, (_, index) => ({
  id: `rapid-${index}`,
  title: `Rapid ${index}`,
  day: `2026-${String(1 + Math.floor(index / 28)).padStart(2, "0")}-${String(1 + (index % 28)).padStart(2, "0")}`,
  start: `${String(8 + (index % 8)).padStart(2, "0")}:00`,
  end: `${String(9 + (index % 8)).padStart(2, "0")}:00`,
}));

for (const view of ["week", "month"] as const) {
  test(`stays correct after rapid ${view} navigation`, async ({ page }) => {
    await openOverlapCalendar(page, events, { view, realTimeProfiling: true });

    const heading = page.locator("h1");
    const next = page.getByRole("button", { name: "Next period" });
    const previous = page.getByRole("button", { name: "Previous period" });
    const start = await heading.textContent();
    const seen = new Set<string>([start ?? ""]);

    for (let step = 0; step < 8; step += 1) {
      await next.click({ delay: 0 });
      seen.add((await heading.textContent()) ?? "");
    }

    await expect.poll(async () => (await heading.textContent()) ?? "").not.toBe(start);

    for (let step = 0; step < 8; step += 1) await previous.click({ delay: 0 });

    await expect(heading).toHaveText(start ?? "");
    expect(seen.size).toBeGreaterThan(2);

    const segments = await page
      .locator("[data-pager-current] [data-gesture='event']")
      .evaluateAll((nodes) =>
        nodes.map(
          (node) =>
            `${node.getAttribute("data-event-id")}|${node.getAttribute("data-date") ?? node.closest("[data-date]")?.getAttribute("data-date")}`,
        ),
      );

    expect(new Set(segments).size).toBe(segments.length);
    await expect(page.locator("[data-pager-page][data-pager-current]")).toHaveCount(
      view === "month" ? 1 : 2,
    );
  });
}
