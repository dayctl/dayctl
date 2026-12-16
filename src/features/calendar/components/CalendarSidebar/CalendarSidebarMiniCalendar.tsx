import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { IconButton } from "../../../../design-system/components";
import { addMonths, getDateKey } from "../../../../shared/calendarDate";
import { useStableCallback } from "../../../../shared/useStableCallback";
import { MiniCalendar } from "../MiniCalendar/MiniCalendar";
import { CalendarSidebarSection } from "./CalendarSidebarSection";

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

interface CalendarSidebarMiniCalendarProps {
  selectedDate: Date;
  expanded: boolean;
  onToggle: () => void;
  onSelectDate: (date: Date) => void;
}

export function CalendarSidebarMiniCalendar({
  selectedDate,
  expanded,
  onToggle,
  onSelectDate,
}: CalendarSidebarMiniCalendarProps) {
  const selectedDateKey = getDateKey(selectedDate);
  const [monthState, setMonthState] = useState({ selectedDateKey, date: selectedDate });
  const displayedMonth =
    monthState.selectedDateKey === selectedDateKey ? monthState.date : selectedDate;
  const setDisplayedMonth = useStableCallback((date: Date) =>
    setMonthState({ selectedDateKey, date }),
  );

  return (
    <CalendarSidebarSection
      title={monthFormatter.format(displayedMonth)}
      expanded={expanded}
      onToggle={onToggle}
      actions={
        <>
          <IconButton
            icon={ChevronLeft}
            size="compact"
            aria-label="Previous month"
            onClick={() => setDisplayedMonth(addMonths(displayedMonth, -1))}
          />

          <IconButton
            icon={ChevronRight}
            size="compact"
            aria-label="Next month"
            onClick={() => setDisplayedMonth(addMonths(displayedMonth, 1))}
          />
        </>
      }
    >
      <MiniCalendar
        selectedDate={selectedDate}
        displayedMonth={displayedMonth}
        onDisplayedMonthChange={setDisplayedMonth}
        onSelectDate={onSelectDate}
      />
    </CalendarSidebarSection>
  );
}
