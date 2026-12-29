import { useId } from "react";
import type { ReactNode } from "react";

import { ChevronRight, GripVertical } from "lucide-react";

import { getMoveStep } from "../../shared/interactions/getMoveStep";
import { SECTION_COMMANDS } from "../keyboard/regionBindings";
import { useKeymap } from "../keyboard/useKeymap";
import type { SidebarSectionId } from "../preferences/sidebarSections";
import "./Sidebar.css";

export interface SidebarSectionMove {
  id: SidebarSectionId;
  index: number;
  to: (id: string, index: number) => void;
  menu?: (origin: HTMLElement) => void;
}

interface SidebarSectionProps {
  move?: SidebarSectionMove;
  title: string;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
  actions?: ReactNode;
  flexible?: boolean;
}

export function SidebarSection({
  title,
  expanded,
  onToggle,
  children,
  actions,
  flexible = false,
  move,
}: SidebarSectionProps) {
  const id = useId();
  const { hint } = useKeymap();
  const shortcut = move && hint(SECTION_COMMANDS[move.id]);

  return (
    <section
      className="sidebar-section"
      data-expanded={expanded}
      data-flexible={flexible}
      aria-labelledby={`${id}-heading`}
      data-region={move?.id}
      data-sortable-id={move?.id}
      data-keeps-editor={move?.id === "calendars" || undefined}
    >
      <div
        className="sidebar-section__header"
        onContextMenu={(event) => {
          if (!move?.menu) return;
          event.preventDefault();
          move.menu(event.currentTarget.querySelector("button") ?? event.currentTarget);
        }}
      >
        <h2 id={`${id}-heading`} className="m-0 min-w-0 flex-1">
          <button
            type="button"
            className="sidebar-section__toggle"
            aria-expanded={expanded}
            aria-controls={`${id}-content`}
            onClick={onToggle}
            data-sortable-handle={move ? "" : undefined}
            aria-keyshortcuts={move ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
            onKeyDown={(event) => {
              const step = getMoveStep(event);
              if (!step || !move) return;
              event.preventDefault();
              event.stopPropagation();
              move.to(move.id, move.index + step);
            }}
          >
            <ChevronRight
              className="sidebar-section__chevron size-icon-sm shrink-0 text-tertiary"
              aria-hidden="true"
            />

            <span className="min-w-0 truncate">{title}</span>
            {shortcut && (
              <kbd className="sidebar-section__shortcut" aria-hidden="true">
                {shortcut}
              </kbd>
            )}
            {move && (
              <GripVertical className="sidebar-section__grip size-icon-sm" aria-hidden="true" />
            )}
          </button>
        </h2>

        {actions && <div className="flex shrink-0 items-center">{actions}</div>}
      </div>

      <div className="sidebar-section__collapse" inert={!expanded}>
        <div id={`${id}-content`} className="sidebar-section__content">
          {children}
        </div>
      </div>
    </section>
  );
}
