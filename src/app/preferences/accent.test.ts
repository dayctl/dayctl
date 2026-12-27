import { expect, it } from "vitest";

import { chooseAccentSource, resolveAccent } from "./accent";

const system = { accent: "#aa3366", reduceTransparency: false };

it("follows the system with the default theme and the theme otherwise", () => {
  expect(resolveAccent("automatic", "default", system)).toBe("#aa3366");
  expect(resolveAccent("automatic", "nord", system)).toBeNull();
});

it("keeps an explicit choice with every theme", () => {
  for (const theme of ["default", "nord"]) {
    expect(resolveAccent("system", theme, system)).toBe("#aa3366");
    expect(resolveAccent("theme", theme, system)).toBeNull();
    expect(resolveAccent("#112233", theme, system)).toBe("#112233");
  }
});

it("stores the automatic value when the choice matches what the theme implies", () => {
  expect(chooseAccentSource("system", "default")).toBe("automatic");
  expect(chooseAccentSource("theme", "nord")).toBe("automatic");
  expect(chooseAccentSource("system", "nord")).toBe("system");
});
