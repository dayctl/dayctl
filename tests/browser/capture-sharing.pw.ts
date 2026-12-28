import { test } from "@playwright/test";

import { openCalendarAccounts } from "./calendarAccountsFixture";
import { serveInvitation } from "./invitationFixture";
import { eventBlock } from "./overlapFixture";

const output = process.env.DAYCTL_CAPTURE_DIR;

test.use({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });
test.skip(!output, "Runs only when screenshots are being captured.");

test("captures calendar sharing", async ({ page }) => {
  await openCalendarAccounts(page, { appearance: "light" });
  await page.getByRole("button", { name: "Work actions" }).click();
  await page.getByRole("menuitem", { name: "Share…" }).click();
  const dialog = page.getByRole("dialog", { name: "Share Work" });
  await dialog.getByRole("button", { name: "Select all" }).click();
  await dialog.getByLabel("Email address").fill("teammate@example.com");
  await dialog.screenshot({ path: `${output}/calendar-sharing.png` });
});

test("captures an invitation", async ({ page }) => {
  await openCalendarAccounts(page, { appearance: "light" });
  await serveInvitation(page);
  await eventBlock(page, "review").click();
  const details = page.getByRole("dialog", { name: "Event details" });
  await details.getByText("4 guests").click();
  await details.screenshot({ path: `${output}/invitation.png` });
});
