import { block, enterDemo, expect, messageTypes, openHost, row, test } from "./demoFixture";

test("leaves focus, scrolling and keys to the page until it is used", async ({ page, demo }) => {
  await expect(demo.getByRole("button", { name: "Today", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => messageTypes(page)).toContain("dayctl-demo:scroll");

  await enterDemo(demo);
  const before = (await messageTypes(page)).length;
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(200);
  expect(await messageTypes(page)).toHaveLength(before);

  await page.keyboard.press("Shift+Escape");
  await expect.poll(() => messageTypes(page)).toContain("dayctl-demo:leave");
});

test("follows the appearance of the page and reports its own", async ({ page, demo }) => {
  await page.evaluate(() =>
    document.querySelector("iframe")?.contentWindow?.postMessage({
      type: "dayctl-demo:set-appearance",
      appearance: { appearance: "dark", theme: "nord", darkTheme: "nord", vimEnabled: false },
    }),
  );
  await expect(demo.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(demo.locator("html")).toHaveAttribute("data-theme-family", "nord");
  await expect(demo.getByText("NORMAL")).toBeVisible();

  await enterDemo(demo);
  await page.keyboard.type(":theme dracula");
  await page.keyboard.press("Enter");
  await expect(demo.locator("html")).toHaveAttribute("data-theme-family", "dracula");
});

test("follows a page that reports its appearance from an observer", async ({ page, demo }) => {
  await page.evaluate(() => {
    new MutationObserver(() =>
      document.querySelector("iframe")?.contentWindow?.postMessage({
        type: "dayctl-demo:set-appearance",
        appearance: { appearance: "dark" },
      }),
    ).observe(document.documentElement, { attributes: true });
    document.documentElement.dataset.theme = "dark";
  });
  await expect(demo.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("starts again from the sample data and stores nothing", async ({ page, demo }) => {
  await enterDemo(demo);
  await page.keyboard.press("ControlOrMeta+2");
  await row(demo, "Water the plants").click();
  await page.keyboard.press("Space");
  await page.keyboard.press("a");
  await page.keyboard.type("Remove me");
  await page.keyboard.press("Enter");
  await expect(row(demo, "Remove me")).toBeVisible();
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

  await openHost(page);
  await expect(block(demo, "Prepare quarterly review").first()).toBeVisible();
  await enterDemo(demo);
  await page.keyboard.press("ControlOrMeta+2");
  await expect(row(demo, "Water the plants")).toBeVisible();
  await expect(row(demo, "Remove me")).toHaveCount(0);
});
