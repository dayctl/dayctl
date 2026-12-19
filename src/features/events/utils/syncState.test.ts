import { expect, it } from "vitest";

import { describeSync } from "./syncState";

const calendars = [{ id: "to", name: "Kolonozka" }];

it("names the destination of an unfinished move and the way to recover it", () => {
  expect(describeSync("pending", calendars)).toBe("Waiting to sync");
  expect(describeSync("pending", calendars, "to")).toBe(
    "Move to Kolonozka not finished. Waiting to sync.",
  );
  expect(describeSync("conflict", calendars, "to")).toBe(
    "Move to Kolonozka not finished. Sync conflict. Resolve it in Settings → Accounts.",
  );
  expect(describeSync("failed", calendars, "gone")).toContain("Move to another calendar");
});
