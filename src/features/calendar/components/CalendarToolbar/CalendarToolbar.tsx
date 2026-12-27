import {
  Bell,
  BellDot,
  ListTodo,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
} from "lucide-react";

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
  const sidebarHint = hint("sidebar.toggle");
  const createHint = hint("event.create");
  const searchHint = hint("search.open");

  return (
    <div className="@container grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 compact:gap-y-1 short:flex min-[769px]:flex">
      <div className="calendar-toolbar__leading flex min-w-0 items-center gap-2 min-[769px]:flex-1">
        <div className="calendar-toolbar__sidebar-toggle shrink-0 compact:hidden">
          <IconButton
            icon={sidebarCollapsed ? PanelLeftOpen : PanelLeftClose}
            size="compact"
            aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
            aria-expanded={!sidebarCollapsed}
            aria-controls={sidebarCollapsed ? undefined : "app-sidebar"}
            title={`${sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}${sidebarHint ? ` (${sidebarHint})` : ""}`}
            disabled={sidebarToggleDisabled}
            onClick={onToggleSidebar}
          />
        </div>

        <CalendarToolbarHeading
          selectedDate={selectedDate}
          periodDate={periodDate}
          visibleRange={visibleRange}
          view={view}
          onSelectDate={onSelectDate}
          events={events}
        />
      </div>

      <div data-tauri-drag-region className="calendar-toolbar__drag-region" aria-hidden="true" />

      <div className="hidden items-center justify-self-end compact:flex short:order-last">
        <IconButton
          icon={Search}
          size="touch"
          aria-label="Search events"
          title="Search events"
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
      </div>

      <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 compact:col-span-2 compact:justify-between compact:gap-1">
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
            aria-label="Search events"
            title={searchHint ? `Search events (${searchHint})` : "Search events"}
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
      </div>
    </div>
  );
}
