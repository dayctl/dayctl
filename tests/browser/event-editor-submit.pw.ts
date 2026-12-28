import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { eventBlock, openOverlapCalendar } from "./overlapFixture";

async function openEditor(page: Page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: /New event/ })
    .first()
    .click();
  const form = page.getByRole("form", { name: /event/i });
  await form.getByRole("textbox", { name: "Event title" }).fill("Submitted");
  return form;
}

const submissions = [
  ["Control+Enter", "title"],
  ...["title", "startTime", "endTime", "startDate", "endDate", "location", "description"].map(
    (field) => ["Meta+Enter", field],
  ),
];

test("Control+Enter saves an edited event", { tag: "@smoke" }, async ({ page }) => {
  const form = await openEditor(page);
  await page.keyboard.press("Control+Enter");
  await expect(form).toBeHidden();
  await page
    .getByRole("button", { name: /Submitted/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByRole("textbox", { name: "Event title" }).fill("Renamed");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: /Renamed/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Submitted/ })).toHaveCount(0);
});

test("an invalid event stays open", { tag: "@smoke" }, async ({ page }) => {
  const form = await openEditor(page);
  await form.getByRole("textbox", { name: "Event title" }).fill("");
  await page.keyboard.press("Meta+Enter");
  await expect(form).toBeVisible();
});

for (const [shortcut, field] of submissions) {
  test(`${shortcut} saves once after clicking ${field}`, async ({ page }) => {
    await openOverlapCalendar(page, [], { view: "month" });
    await page.getByRole("button", { name: "New event" }).first().click();
    const form = page.getByRole("form", { name: /event/i });
    await form.getByRole("textbox", { name: "Event title" }).fill("Submitted");
    const target = form.locator(`[data-editor-field="${field}"]`);
    const input = target.locator("input").first();
    await ((await input.count()) ? input : target).click();
    await page.keyboard.press(shortcut);
    await page.keyboard.press(shortcut);
    await expect(form).toBeHidden({ timeout: 2000 });

    const requests = await page.evaluate(
      () => (window as unknown as { createRequests: object[] }).createRequests,
    );
    const stored = await page.evaluate(
      () =>
        (
          window as unknown as {
            eventStore: {
              event: {
                id: string;
                title: string;
                calendarId: string;
                startsAt: string;
                endsAt: string;
              };
            }[];
          }
        ).eventStore,
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ calendarId: "local-personal", title: "Submitted" });
    expect(stored).toHaveLength(1);
    expect(stored[0].event).toMatchObject({
      calendarId: "local-personal",
      title: "Submitted",
      id: expect.any(String),
      startsAt: expect.any(String),
      endsAt: expect.any(String),
    });
    expect(new Set(stored.map(({ event }) => event.id)).size).toBe(1);
    await expect(eventBlock(page, stored[0].event.id)).toBeVisible();
  });
}

test("a repeated shortcut while create persistence is pending only attempts one create", async ({
  page,
}) => {
  await openOverlapCalendar(page, [], { view: "month", holdCreate: true });
  await page.getByRole("button", { name: "New event" }).first().click();
  const form = page.getByRole("form", { name: /event/i });
  await form.getByRole("textbox", { name: "Event title" }).fill("Pending");
  await page.keyboard.press("Meta+Enter");

  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { createRequests: object[] }).createRequests.length,
      ),
    )
    .toBe(1);
  await page.keyboard.press("Meta+Enter");
  expect(
    await page.evaluate(
      () => (window as unknown as { createRequests: object[] }).createRequests.length,
    ),
  ).toBe(1);
  await page.evaluate(() => (window as unknown as { finishCreate: () => void }).finishCreate());

  await expect(form).toBeHidden();
  const stored = await page.evaluate(
    () =>
      (window as unknown as { eventStore: { event: { id: string; title: string } }[] }).eventStore,
  );
  expect(stored).toHaveLength(1);
  expect(stored[0].event.title).toBe("Pending");
});

test(
  "a cross-midnight event keeps one stored identity across month segments and the timeline",
  { tag: "@smoke" },
  async ({ page }) => {
    await openOverlapCalendar(page, [], { view: "month" });
    await page.getByRole("button", { name: "New event" }).first().click();
    const form = page.getByRole("form", { name: /event/i });
    await form.getByRole("textbox", { name: "Event title" }).fill("Midnight");
    await form.locator('[data-editor-field="startDate"] input').fill("2026-01-11");
    await form.locator('[data-editor-field="endDate"] input').fill("2026-01-12");
    await form.locator('[data-editor-field="startTime"] input').fill("23:30");
    await form.locator('[data-editor-field="endTime"] input').fill("00:30");
    await page.keyboard.press("Control+Enter");

    await expect(form).toBeHidden();
    const stored = await page.evaluate(
      () =>
        (window as unknown as { eventStore: { event: { id: string; title: string } }[] })
          .eventStore,
    );
    expect(stored).toHaveLength(1);
    const { id } = stored[0].event;
    await expect(page.locator(`[data-pager-current] [data-event-id="${id}"]`)).toHaveCount(2);
    await expect(page.locator(`[data-timeline-event="${id}"]`)).toHaveCount(1);
  },
);
