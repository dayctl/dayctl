import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { Select } from "../../../../design-system/components";
import type { CalendarView } from "../../calendar.types";
import { CALENDAR_VIEWS, getViewCommand } from "../../utils/calendarViews";

interface CalendarToolbarViewSelectProps {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
}

export function CalendarToolbarViewSelect({ view, onViewChange }: CalendarToolbarViewSelectProps) {
  const { hint } = useKeymap();
  const options = CALENDAR_VIEWS.map(({ value, label }) => ({
    value: String(value),
    label,
    shortcut: hint(getViewCommand(value)),
  }));

  function handleChange(value: string) {
    const next = CALENDAR_VIEWS.find((item) => String(item.value) === value);

    if (next) {
      onViewChange(next.value);
    }
  }

  return (
    <Select
      label="Calendar view"
      size="compact"
      value={String(view)}
      options={options}
      showShortcuts
      onChange={handleChange}
    />
  );
}
