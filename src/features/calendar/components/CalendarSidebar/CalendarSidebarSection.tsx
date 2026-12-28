import { useId } from "react";
import type { ReactNode } from "react";

import { ChevronRight, GripVertical } from "lucide-react";

import { getMoveStep } from "./getMoveStep";

export interface CalendarSidebarSectionMove {
  id: string;
  index: number;
  to: (id: string, index: number) => void;
  menu?: (origin: HTMLElement) => void;
}

interface CalendarSidebarSectionProps {
  move: CalendarSidebarSectionMove;
  title: string;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
  actions?: ReactNode;
  flexible?: boolean;
}

export function CalendarSidebarSection({
  title,
  expanded,
  onToggle,
  children,
  actions,
  flexible = false,
  move,
}: CalendarSidebarSectionProps) {
  const id = useId();

  return (
    <section
      className="calendar-sidebar__section"
      data-expanded={expanded}
      data-flexible={flexible}
      aria-labelledby={`${id}-heading`}
      data-sortable-id={move.id}
      data-keeps-editor={move.id === "calendars" || undefined}
    >
      <div
        className="calendar-sidebar__section-header"
        onContextMenu={(event) => {
          if (!move.menu) return;
          event.preventDefault();
          move.menu(event.currentTarget.querySelector("button") ?? event.currentTarget);
        }}
      >
        <h2 id={`${id}-heading`} className="m-0 min-w-0 flex-1">
          <button
            type="button"
            className="calendar-sidebar__section-toggle"
            aria-expanded={expanded}
            aria-controls={`${id}-content`}
            onClick={onToggle}
            data-sortable-handle
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={(event) => {
              const step = getMoveStep(event);
              if (!step) return;
              event.preventDefault();
              event.stopPropagation();
              move.to(move.id, move.index + step);
            }}
          >
            <ChevronRight
              className="calendar-sidebar__chevron size-icon-sm shrink-0 text-tertiary"
              aria-hidden="true"
            />

            <span className="min-w-0 truncate">{title}</span>
            <GripVertical className="calendar-sidebar__grip size-icon-sm" aria-hidden="true" />
          </button>
        </h2>

        {actions && <div className="flex shrink-0 items-center">{actions}</div>}
      </div>

      <div className="calendar-sidebar__section-collapse" inert={!expanded}>
        <div id={`${id}-content`} className="calendar-sidebar__section-content">
          {children}
        </div>
      </div>
    </section>
  );
}
