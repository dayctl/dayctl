import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { useVisibleHours } from "../../../../app/preferences/useVisibleHours";
import {
  PREFERENCES_STORAGE_KEY,
  PREFERENCES_VERSION,
} from "../../../../app/preferences/preferences";
import { DEFAULT_PREFERENCES } from "../../../../app/preferences/preferenceDefaults";
import { CalendarVisibleHoursProvider } from "../../context/calendarVisibleHoursContext";
import { layoutDayEvents } from "../../utils/timeGridLayout";
import { TimeGridResizeHandles } from "./TimeGridResizeHandles";
import { TimeGridVisibleHours } from "./TimeGridVisibleHours";

function TimeGridVisibleHoursProbe() {
  const range = useVisibleHours();

  return (
    <output data-testid="effective-range">
      {range.startMinute}:{range.endMinute}
    </output>
  );
}

it("expands and restores session hours without persisting the temporary range", () => {
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({
      version: PREFERENCES_VERSION,
      ...DEFAULT_PREFERENCES,
      visibleHours: { fullDay: false, startHour: 8, endHour: 18 },
    }),
  );
  const saved = localStorage.getItem(PREFERENCES_STORAGE_KEY);
  const events = [
    {
      id: "hidden",
      title: "Early event",
      startsAt: new Date(2026, 11, 5, 6).toISOString(),
      endsAt: new Date(2026, 11, 5, 7).toISOString(),
    },
  ];

  render(
    <PreferencesProvider>
      <CalendarVisibleHoursProvider>
        <TimeGridVisibleHours anchorDate={new Date(2026, 11, 5)} view="day" events={events} />
        <TimeGridVisibleHoursProbe />
      </CalendarVisibleHoursProvider>
    </PreferencesProvider>,
  );

  expect(screen.getByText("1 event outside visible hours")).toBeTruthy();
  expect(screen.getByTestId("effective-range").textContent).toBe("480:1080");

  fireEvent.click(screen.getByRole("button", { name: "Show full day" }));

  expect(screen.getByText("Showing full day")).toBeTruthy();
  expect(screen.getByTestId("effective-range").textContent).toBe("0:1440");
  expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBe(saved);

  fireEvent.click(screen.getByRole("button", { name: "Restore hours" }));

  expect(screen.getByTestId("effective-range").textContent).toBe("480:1080");
  expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBe(saved);
});

it("keeps resize handles on true event boundaries when the visible range clips them", () => {
  const date = new Date(2026, 11, 5);
  const event = {
    id: "partial",
    title: "Partial",
    startsAt: new Date(2026, 11, 5, 7, 30).toISOString(),
    endsAt: new Date(2026, 11, 5, 9).toISOString(),
  };
  const range = { startMinute: 480, endMinute: 1080 };
  const item = layoutDayEvents(date, [event], range)[0];

  const { container } = render(
    <TimeGridResizeHandles item={item} date={date} active={false} range={range} />,
  );

  expect(
    [...container.querySelectorAll<HTMLElement>("[data-edge]")].map(
      (handle) => handle.dataset.edge,
    ),
  ).toEqual(["end"]);
});
