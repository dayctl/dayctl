import { describe, expect, it } from "vitest";

import { parseNewEvent } from "./newEventArguments";
import { calendars, dates, setup } from "./calendarCommandLine.testSupport";

describe("suggestions", () => {
  it("completes names, arguments and calendars with spaces", () => {
    const { names } = setup();

    expect(names("we")).toEqual(["week", "weeknumbers"]);
    expect(names(":view w")).toEqual(["view week"]);
    expect(names("calendar hide te")).toEqual(['calendar hide "Team calendar"']);
    expect(names('calendar hide "te')).toEqual(['calendar hide "Team calendar"']);
    expect(names("new Gym @p")).toEqual(["new Gym @Personal"]);
    expect(names("zzz")).toEqual([]);
    expect(names("").length).toBeGreaterThan(20);
  });

  it("says why a command cannot run", () => {
    expect(setup().line.suggest("edit")[0]?.description).toBe("Select an event first.");
  });
});

describe("new events", () => {
  const context = { calendars, duration: 45, today: dates.today };

  it("turns the text into a draft", () => {
    expect(parseNewEvent("19.12 19:00-23:00 Dinner", context)).toMatchObject({
      draft: { title: "Dinner", startTime: "19:00", endTime: "23:00" },
    });
    expect(parseNewEvent("tomorrow 18:00 Gym @Personal", context)).toMatchObject({
      draft: { date: new Date(2026, 11, 8), endTime: "18:45", calendarId: "p", title: "Gym" },
    });
    expect(parseNewEvent("Trip", context)).toMatchObject({
      draft: { allDay: true, title: "Trip" },
    });
  });

  it.each(["March review", "Monday standup", "10/10 dinner", "3 people"])(
    "keeps %j as a title",
    (title) => {
      expect(parseNewEvent(title, context)).toMatchObject({ draft: { title } });
    },
  );

  it.each([
    "31.2 Nope",
    "25:00 Late",
    "19:00-18:00 Backwards",
    "Party @Holidays",
    "Party @Missing",
  ])("rejects %s", (text) => {
    expect(parseNewEvent(text, context).ok).toBe(false);
  });
});
