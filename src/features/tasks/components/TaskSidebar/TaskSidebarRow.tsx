import { memo } from "react";
import type { LucideIcon } from "lucide-react";
import { Ellipsis } from "lucide-react";

import { focusMain } from "../../../../app/keyboard/regions";
import { DropdownMenu } from "../../../../design-system/components";
import type { DropdownMenuItem } from "../../../../design-system/components";
import { getMoveStep } from "../../../../shared/interactions/getMoveStep";
import { getCalendarColorStyle } from "../../../calendars/calendarColor";
import type { TaskViewId } from "../../utils/taskViews";

interface TaskSidebarRowProps {
  view: TaskViewId;
  icon: LucideIcon;
  label: string;
  current: boolean;
  count?: number;
  color?: string;
  id?: string;
  getMenu?: (id: string) => DropdownMenuItem[];
  onOpen: (view: TaskViewId) => void;
  onStep?: (id: string, step: number) => void;
}

export const TaskSidebarRow = memo(function TaskSidebarRow({
  view,
  icon: Icon,
  label,
  current,
  count,
  color,
  id = "",
  getMenu,
  onOpen,
  onStep,
}: TaskSidebarRowProps) {
  const sortableId = onStep && id;

  return (
    <div
      className="task-sidebar__row"
      data-menu={getMenu ? "" : undefined}
      data-current={current || undefined}
      data-task-view={view}
      data-sortable-id={sortableId}
      style={color ? getCalendarColorStyle(color) : undefined}
      onKeyDown={(event) => {
        const step = getMoveStep(event);
        if (!step || !onStep) return;
        event.preventDefault();
        event.stopPropagation();
        onStep(id, step);
      }}
    >
      <button
        type="button"
        className="task-sidebar__link"
        aria-current={current ? "page" : undefined}
        data-sortable-handle={sortableId ? "" : undefined}
        aria-keyshortcuts={sortableId ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
        data-region-item={id}
        data-view={view}
        onClick={() => onOpen(view)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onOpen(view);
          focusMain();
        }}
      >
        <Icon
          className="task-view-icon task-sidebar__icon size-icon-md"
          data-view={color ? undefined : view}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count ? (
          <span className="task-sidebar__count">
            {count}
            <span className="sr-only"> open</span>
          </span>
        ) : null}
      </button>
      {getMenu && (
        <DropdownMenu
          icon={Ellipsis}
          triggerAriaLabel={`${label} actions`}
          triggerClassName="task-sidebar__menu"
          items={getMenu(id)}
        />
      )}
    </div>
  );
});
