import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { SegmentedControl } from "../../../../design-system/components";
import type { CalendarView } from "../../calendar.types";
import { CALENDAR_VIEWS, getViewCommand } from "../../utils/calendarViews";

interface CalendarToolbarViewSwitchProps {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
}

export function CalendarToolbarViewSwitch({ view, onViewChange }: CalendarToolbarViewSwitchProps) {
  const { hint } = useKeymap();
  const views = CALENDAR_VIEWS.filter(({ value }) => typeof value === "string" || value === view);

  return (
    <SegmentedControl
      label="Calendar view"
      value={String(view)}
      options={views.map(({ value, label }) => ({
        value: String(value),
        label,
        hint: hint(getViewCommand(value)),
      }))}
      onChange={(selected) => {
        const next = views.find(({ value }) => String(value) === selected);

        if (next) onViewChange(next.value);
      }}
    />
  );
}
