import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { CONFIGURATION_FIELDS } from "./configurationSchema";

it("documents every configuration key", () => {
  const documentation = readFileSync("docs/configuration.md", "utf8");
  const missing = CONFIGURATION_FIELDS.filter(({ key }) => !documentation.includes(`| \`${key}\``));

  expect(missing.map(({ key }) => key)).toEqual([]);
});
