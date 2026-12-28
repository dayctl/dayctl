import { expect, it } from "vitest";

import type { CalendarProviderInfo } from "../../accounts/account.types";
import {
  getAccountService,
  getPresetForServer,
  getServerAddress,
  getSetupServices,
} from "./calendarServices";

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

  expect(ids([], false)).toEqual(["local"]);
  expect(ids([provider("google", true), provider("outlook", false)], true)).toEqual([
    "google",
    "local",
    "import",
  ]);
  expect(ids([provider("caldav", true), provider("ics", true)], false)).toEqual([
    "icloud",
    "nextcloud",
    "fastmail",
    "radicale",
    "caldav",
    "subscription",
    "local",
  ]);
});

it("completes server addresses without weakening what was typed", () => {
  expect(getServerAddress("icloud", "")).toBe("https://caldav.icloud.com/");
  expect(getServerAddress("nextcloud", " cloud.example.com/ ")).toBe(
    "https://cloud.example.com/remote.php/dav/",
  );
  expect(getServerAddress("nextcloud", "https://example.com/remote.php/dav")).toBe(
    "https://example.com/remote.php/dav",
  );
  expect(getServerAddress("caldav", "http://dav.example.com")).toBe("http://dav.example.com");
  expect(getServerAddress("radicale", "dav.example.com:5232")).toBe("https://dav.example.com:5232");
});

it("recognizes the preset of a connected server", () => {
  expect(getPresetForServer("https://caldav.fastmail.com")).toBe("fastmail");
  expect(getPresetForServer("https://radicale.example.com")).toBe("radicale");
  expect(getPresetForServer("https://dav.example.com")).toBe("caldav");
  expect(getAccountService("caldav", "https://caldav.icloud.com/")).toBe("icloud");
  expect(getAccountService("ics")).toBe("subscription");
  expect(getAccountService("outlook")).toBe("outlook");
});
