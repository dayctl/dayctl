import { Check } from "lucide-react";

import { getCalendarContrastColor, normalizeCalendarColor } from "../../../calendars/calendarColor";

interface CalendarVisibilityToggleProps {
  name: string;
  color: string;
  visible: boolean;
  onChange: (visible: boolean) => void;
}

export function CalendarVisibilityToggle({
  name,
  color,
  visible,
  onChange,
}: CalendarVisibilityToggleProps) {
  const calendarColor = normalizeCalendarColor(color);

  return (
    <button
      type="button"
      role="checkbox"
      data-region-item
      aria-checked={visible}
      aria-label={`Show ${name}`}
      className="grid size-8 shrink-0 place-items-center rounded-sm hover:bg-surface-hover focus-visible:bg-focus-background pointer-coarse:size-control-touch"
      onClick={() => onChange(!visible)}
    >
      <span
        className="grid size-4 place-items-center rounded-[3px] border"
        style={{
          backgroundColor: visible ? calendarColor : "transparent",
          borderColor: calendarColor,
          color: getCalendarContrastColor(calendarColor),
        }}
      >
        {visible && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
      </span>
    </button>
  );
}
