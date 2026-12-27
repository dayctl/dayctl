import { expect, it } from "vitest";

import fixture from "../../../tests/fixtures/notifications.json";
import { readConfiguration } from "./configurationDocument";

it.each(["defaults", "changed"] as const)(
  "reads the notification settings as the native scheduler does: %s",
  (name) => {
    const { configuration, preferences } = fixture[name];
    const read = readConfiguration({ schema_version: 2, ...configuration });

    expect(read.preferences).toMatchObject(preferences);
    expect(read.issues).toEqual([]);
  },
);

it("reports unsupported reminders and keeps the default", () => {
  const { preferences, issues } = readConfiguration({
    schema_version: 2,
    notifications: { default_reminders: [10, 99_999], snooze: 7 },
  });

  expect(preferences).toMatchObject({ defaultReminders: [10], snoozeMinutes: 10 });
  expect(issues.map(({ path }) => path.join("."))).toEqual([
    "notifications.default_reminders",
    "notifications.snooze",
  ]);
});
