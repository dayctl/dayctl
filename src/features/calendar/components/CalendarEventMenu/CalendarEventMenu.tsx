import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

export interface CalendarEventMenuTarget {
  eventId: string;
  date: Date;
  x: number;
  y: number;
}

interface CalendarEventMenuProps {
  target: CalendarEventMenuTarget;
  onEdit?: (eventId: string) => void;
  onDelete: (eventId: string) => void;
  onClose: () => void;
  onResize?: (eventId: string) => void;
}

export function CalendarEventMenu({
  target,
  onEdit,
  onDelete,
  onClose,
  onResize,
}: CalendarEventMenuProps) {
  return (
    <DropdownMenu.Root open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenu.Trigger
        className="pointer-events-none fixed size-0 border-0 p-0"
        style={{ left: target.x, top: target.y }}
        aria-label="Event actions"
        tabIndex={-1}
      />
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="ds-popover z-50 min-w-36 p-1"
          collisionPadding={12}
          data-keyboard-ignore
        >
          {onEdit && (
            <DropdownMenu.Item className="ds-menu-item" onSelect={() => onEdit(target.eventId)}>
              Edit
            </DropdownMenu.Item>
          )}
          {onResize && (
            <DropdownMenu.Item className="ds-menu-item" onSelect={() => onResize(target.eventId)}>
              Resize
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            className="ds-menu-item text-danger"
            onSelect={() => onDelete(target.eventId)}
          >
            Delete
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
