import { expect, test as base } from "@playwright/test";
import type { FrameLocator, Page } from "@playwright/test";

const HOST_PAGE = `<!doctype html>
<style>html { scroll-behavior: smooth } body { margin: 0; height: 4000px } iframe { display: block; margin-top: 600px; border: 0; width: 1280px; height: 800px }</style>
<a href="#before">Before</a>
<iframe title="Demo" src="/demo.html?appearance=light"></iframe>
<script>
  window.messages = [];
  addEventListener("message", (event) => messages.push(event.data));
</script>`;

interface DemoFixtures {
  demo: FrameLocator;
  problems: string[];
}

export const test = base.extend<DemoFixtures>({
  problems: async ({ page, baseURL }, provide) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    page.on("request", (request) => {
      if (!request.url().startsWith(`${baseURL}/`)) problems.push(request.url());
    });
    await provide(problems);
    expect(problems).toEqual([]);
  },
  demo: async ({ page, problems }, provide) => {
    expect(problems).toEqual([]);
    await page.clock.setFixedTime(new Date("2026-12-29T09:30:00"));
    await page.route("**/host.html", (route) =>
      route.fulfill({ contentType: "text/html", body: HOST_PAGE }),
    );
    await openHost(page);
    await provide(page.frameLocator("iframe"));
  },
});

export async function openHost(page: Page) {
  await page.goto("/host.html");
  await expect.poll(() => messageTypes(page)).toContain("dayctl-demo:ready");
}

export function messageTypes(page: Page) {
  return page.evaluate(() =>
    (window as unknown as { messages: { type: string }[] }).messages.map(({ type }) => type),
  );
}

export const block = (demo: FrameLocator, title: string) =>
  demo.locator("[data-pager-current] .time-grid__event", { hasText: title });

export const row = (demo: FrameLocator, title: string) =>
  demo.locator(".task-row", { hasText: title });

export async function enterDemo(demo: FrameLocator) {
  await demo.getByRole("button", { name: "Today", exact: true }).click();
}

export { expect };
