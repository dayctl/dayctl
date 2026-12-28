import { expect, it } from "vitest";

import { getInitials } from "./invitation";

it("builds initials from a name or an address", () => {
  const person = (name: string | null, email: string | null) =>
    getInitials({ name, email, me: false });

  expect(person("Ada King Lovelace", null)).toBe("AL");
  expect(person("  bo ", "x@example.com")).toBe("B");
  expect(person(null, "dana.scott@example.com")).toBe("DS");
  expect(person(null, null)).toBe("?");
});
