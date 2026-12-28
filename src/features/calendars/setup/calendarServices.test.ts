import { expect, it } from "vitest";

import type { CalendarProviderInfo } from "../../accounts/account.types";
import { getServerAddress, getSetupServices } from "./calendarServices";

const provider = (
  name: CalendarProviderInfo["provider"],
  available: boolean,
): CalendarProviderInfo => ({
  provider: name,
  availability: { available, reason: null },
  capabilities: {} as CalendarProviderInfo["capabilities"],
});

it("offers only what this build can connect", () => {
  const ids = (...args: Parameters<typeof getSetupServices>) =>
    getSetupServices(...args).map(({ id }) => id);

  expect(ids([])).toEqual(["local"]);
  expect(ids([provider("google", true), provider("caldav", false)])).toEqual(["google", "local"]);
  expect(ids([provider("caldav", true)])).toEqual(["caldav", "local"]);
});

it("completes server addresses without weakening what was typed", () => {
  expect(getServerAddress("http://dav.example.com")).toBe("http://dav.example.com");
  expect(getServerAddress("dav.example.com:5232")).toBe("https://dav.example.com:5232");
});
