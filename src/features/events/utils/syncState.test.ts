import { expect, it } from "vitest";

import { syncStateSuffix } from "./syncState";

const event = {
  id: "event",
  title: "Review",
  startsAt: "2027-01-03T10:00:00.000Z",
  endsAt: "2027-01-03T11:00:00.000Z",
};

it("announces nothing for a confirmed event and the state otherwise", () => {
  expect(syncStateSuffix(event)).toBe("");
  expect(syncStateSuffix({ ...event, syncState: "conflict" })).toBe(", sync conflict");
});
