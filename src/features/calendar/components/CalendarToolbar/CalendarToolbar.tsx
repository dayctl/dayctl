import { ListTodo, PanelLeftClose, PanelLeftOpen, Search, Settings } from "lucide-react";

import { useKeymap } from "../../../../app/keyboard/useKeymap";
import { IconButton } from "../../../../design-system/components";
import type { CalendarView } from "../../calendar.types";
import { CalendarToolbarHeading } from "./CalendarToolbarHeading";
import { CalendarToolbarNavigation } from "./CalendarToolbarNavigation";
import { CalendarToolbarViewSelect } from "./CalendarToolbarViewSelect";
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
  searchShortcut: string;
  searchDisabled: boolean;
  sidebarCollapsed: boolean;
  sidebarToggleDisabled: boolean;
  onToggleSidebar: () => void;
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
  searchShortcut,
  searchDisabled,
  sidebarCollapsed,
  sidebarToggleDisabled,
  onToggleSidebar,
}: CalendarToolbarProps) {
  const sidebarHint = useKeymap().hint("sidebar.toggle");

  return (
    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 compact:gap-y-1 short:flex min-[769px]:flex">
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
        />
      </div>

      <div data-tauri-drag-region className="calendar-toolbar__drag-region" aria-hidden="true" />

      <div className="hidden items-center justify-self-end compact:flex short:order-last">
        <IconButton
          icon={Search}
          size="touch"
          aria-label="Search events and commands"
          title="Search events and commands"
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
        <IconButton
          icon={Search}
          size="compact"
          aria-label="Search events and commands"
          title={`Search events and commands (${searchShortcut})`}
          disabled={searchDisabled}
          onClick={onOpenSearch}
          className="compact:hidden"
        />
        <CalendarToolbarNavigation onPrevious={onPrevious} onNext={onNext} onToday={onToday} />

        <CalendarToolbarViewSelect view={view} onViewChange={onViewChange} />
      </div>
    </div>
  );
}
