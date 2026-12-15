import { describe, expect, it } from "vitest";

import { validateEvent } from "./eventValidation";
import fixtures from "./eventValidation.fixtures.json";

describe("validation shared with the native backend", () => {
  it.each(fixtures.cases)("$input", ({ input, output, error }) => {
    const validate = () => validateEvent(input);

    if (error) {
      expect(validate).toThrow(error);
    } else {
      expect(validate()).toEqual(output);
    }
  });

  it.each(fixtures.limits)("$field × $count", ({ field, character, count, valid }) => {
    const validate = () =>
      validateEvent({
        title: "Meeting",
        startsAt: "2026-12-17T09:00:00Z",
        endsAt: "2026-12-17T10:00:00Z",
        [field]: character.repeat(count),
      });

    if (valid) {
      expect(validate).not.toThrow();
    } else {
      expect(validate).toThrow("cannot exceed");
    }
  });
});

describe("text that was not changed", () => {
  const event = { startsAt: "2026-12-17T09:00:00Z", endsAt: "2026-12-17T10:00:00Z" };
  const previous = { title: "a".repeat(300), location: "", description: "b".repeat(20_000) };

  it("is not limited again, so an imported event can be moved", () => {
    expect(() => validateEvent({ ...event, ...previous }, { previous })).not.toThrow();
  });

  it("is limited once it is edited", () => {
    const edited = { ...event, ...previous, title: `${previous.title}!` };

    expect(() => validateEvent(edited, { previous })).toThrow("cannot exceed");
  });
});

describe("an imported event that ends when it starts", () => {
  const instant = {
    title: "Reminder",
    startsAt: "2026-12-17T09:00:00.000Z",
    endsAt: "2026-12-17T09:00:00.000Z",
  };

  it("is accepted only when the stored event already was one", () => {
    expect(() => validateEvent(instant)).toThrow("End time");
    expect(() => validateEvent(instant, { instantAllowed: true })).not.toThrow();
  });
});
