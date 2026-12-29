import { useId, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { ChevronRight, Ellipsis, Eye, EyeOff } from "lucide-react";

import { DropdownMenu, IconButton } from "../../../../design-system/components";
import type { UserCalendarGroup } from "../../../calendars/calendar.types";
import { getMoveStep } from "../../../../shared/interactions/getMoveStep";
import type { CalendarGroupActions } from "../../../calendars/calendarGroupActions";

interface CalendarSidebarUserGroupProps {
  group: UserCalendarGroup;
  groups: readonly UserCalendarGroup[];
  empty: boolean;
  actions: CalendarGroupActions;
  onRename: () => void;
  onDelete: () => void;
  onShare?: () => void;
  children: ReactNode;
}

export function CalendarSidebarUserGroup({
  group,
  groups,
  empty,
  actions,
  onRename,
  onDelete,
  onShare,
  children,
}: CalendarSidebarUserGroupProps) {
  const contentId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const { id, name, collapsed, visible } = group;
  const index = groups.findIndex((item) => item.id === id);

  function move(offset: -1 | 1) {
    const ids = groups.map((item) => item.id);
    const [moved] = ids.splice(index, 1);

    if (index + offset < 0 || index + offset > ids.length) return;
    ids.splice(index + offset, 0, moved);
    void actions.reorder(ids);
  }

  function moveByKey(event: KeyboardEvent) {
    const step = getMoveStep(event);
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    move(step);
  }

  return (
    <div
      className="calendar-sidebar__group min-w-0"
      role="group"
      aria-label={name}
      data-calendar-list={id}
      data-sortable-id={id}
    >
      <div
        className="calendar-sidebar__group-header group"
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
      >
        <button
          type="button"
          className="flex min-h-control-compact min-w-0 cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-1 text-left text-xs font-medium text-secondary focus-visible:bg-focus-background"
          aria-expanded={!collapsed}
          aria-controls={contentId}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          title={name}
          data-sortable-handle
          onKeyDown={moveByKey}
          onClick={() => void actions.update({ id, collapsed: !collapsed })}
        >
          <ChevronRight
            className="size-icon-sm shrink-0 transition-transform"
            style={{ transform: collapsed ? undefined : "rotate(90deg)" }}
            aria-hidden="true"
          />
          <span className="min-w-0 truncate">{name}</span>
        </button>
        <IconButton
          icon={visible ? Eye : EyeOff}
          size="compact"
          className={visible ? "calendar-sidebar__calendar-actions" : undefined}
          aria-label={`Show ${name}`}
          aria-pressed={visible}
          title={visible ? "Hide group" : "Show group"}
          onClick={() => void actions.update({ id, visible: !visible })}
        />
        <DropdownMenu
          icon={Ellipsis}
          triggerAriaLabel={`${name} group actions`}
          triggerClassName="calendar-sidebar__calendar-actions"
          open={menuOpen}
          onOpenChange={setMenuOpen}
          items={[
            ...(onShare ? [{ label: "Share calendars…", onSelect: onShare }] : []),
            { label: "Rename group", onSelect: onRename },
            { label: "Move up", disabled: index === 0, onSelect: () => move(-1) },
            {
              label: "Move down",
              disabled: index === groups.length - 1,
              onSelect: () => move(1),
            },
            {
              label: "Delete group",
              separatorBefore: true,
              destructive: true,
              onSelect: onDelete,
            },
          ]}
        />
      </div>
      <div id={contentId} hidden={collapsed} className={visible ? undefined : "opacity-50"}>
        {empty ? (
          <p className="m-0 py-1 pl-6 text-xs text-secondary">
            Drag calendars here, or add them from their menu.
          </p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
