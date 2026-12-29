import { Bell, BellDot, ListTodo, Plus, Search, Settings } from "lucide-react";

import { AppToolbar } from "../../../../app/layouts/AppToolbar";
import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { IconButton } from "../../../../design-system/components";
import { useReminders } from "../../../reminders/reminderContext";
import { useCompactLayout } from "../../../../shared/useCompactLayout";
import type { CalendarView } from "../../calendar.types";
import type { CalendarEvent } from "../../../events/event.types";
import { CalendarToolbarHeading } from "./CalendarToolbarHeading";
import { CalendarToolbarNavigation } from "./CalendarToolbarNavigation";
import { CalendarToolbarViewSwitch } from "./CalendarToolbarViewSwitch";
import type { CalendarVisibleRange } from "../../utils/calendarViewport";

interface CalendarToolbarProps {
  selectedDate: Date;
  periodDate: Date;
  visibleRange: CalendarVisibleRange | null;
  view: CalendarView;
  scheduleOpen: boolean;
  onViewChange: (view: CalendarView) => void;
  onSelectDate: (date: Date) => void;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  onToggleSchedule: () => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  searchDisabled: boolean;
  sidebarCollapsed: boolean;
  sidebarToggleDisabled: boolean;
  onToggleSidebar: () => void;
  onCreateEvent: () => void;
  createDisabled: boolean;
  events: readonly CalendarEvent[];
}

export function CalendarToolbar({
  selectedDate,
  periodDate,
  visibleRange,
  view,
  scheduleOpen,
  onViewChange,
  onSelectDate,
  onPrevious,
  onNext,
  onToday,
  onToggleSchedule,
  onOpenSettings,
  onOpenSearch,
  searchDisabled,
  sidebarCollapsed,
  sidebarToggleDisabled,
  onToggleSidebar,
  onCreateEvent,
  createDisabled,
  events,
}: CalendarToolbarProps) {
  const compact = useCompactLayout();
  const { history, unread, setHistoryOpen } = useReminders();
  const { hint } = useKeymap();
  const createHint = hint("event.create");
  const searchHint = hint("search.open");

  return (
    <AppToolbar
      sidebarCollapsed={sidebarCollapsed}
      sidebarToggleDisabled={sidebarToggleDisabled}
      onToggleSidebar={onToggleSidebar}
      heading={
        <CalendarToolbarHeading
          selectedDate={selectedDate}
          periodDate={periodDate}
          visibleRange={visibleRange}
          view={view}
          onSelectDate={onSelectDate}
          events={events}
        />
      }
      compactActions={
        <>
          <IconButton
            icon={Search}
            size="touch"
            aria-label="Search"
            title="Search"
            disabled={searchDisabled}
            onClick={onOpenSearch}
          />
          <IconButton icon={Settings} size="touch" aria-label="Settings" onClick={onOpenSettings} />
          <IconButton
            icon={ListTodo}
            size="touch"
            aria-label="Schedule"
            aria-pressed={scheduleOpen}
            className="aria-pressed:bg-accent-subtle"
            onClick={onToggleSchedule}
          />
        </>
      }
    >
      <CalendarToolbarNavigation onPrevious={onPrevious} onNext={onNext} onToday={onToday} />

      <CalendarToolbarViewSwitch view={view} onViewChange={onViewChange} />

      {history.length > 0 && (
        <IconButton
          icon={unread > 0 ? BellDot : Bell}
          size={compact ? "touch" : "compact"}
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          title="Notifications"
          onClick={() => setHistoryOpen(true)}
        />
      )}

      {!compact && (
        <IconButton
          icon={Search}
          size="compact"
          aria-label="Search"
          title={searchHint ? `Search (${searchHint})` : "Search"}
          disabled={searchDisabled}
          onClick={onOpenSearch}
        />
      )}

      {!compact && (
        <IconButton
          icon={Plus}
          size="compact"
          aria-label="New event"
          title={createHint ? `New event (${createHint})` : "New event"}
          disabled={createDisabled}
          onClick={onCreateEvent}
        />
      )}
    </AppToolbar>
  );
}
