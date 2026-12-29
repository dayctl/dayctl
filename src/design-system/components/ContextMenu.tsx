import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { LucideIcon } from "lucide-react";
import { Fragment, memo, useEffect, useRef } from "react";
import type { KeyboardEventHandler, PointerEvent } from "react";
import { createPortal } from "react-dom";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

interface ContextMenuProps {
  open: boolean;
  position: { x: number; y: number };
  label: string;
  items: readonly ContextMenuItem[];
  focusFirst?: boolean;
  returnFocus?: HTMLElement | null;
  onClose: () => void;
  onKeyDownCapture?: KeyboardEventHandler<HTMLDivElement>;
}

function keepFocusWhileClosing(event: PointerEvent) {
  if (event.currentTarget.closest('[data-state="closed"]')) event.preventDefault();
}

const ContextMenuItems = memo(
  function ContextMenuItems({ items }: { items: readonly ContextMenuItem[]; frozen: boolean }) {
    return items.map(({ id, icon: Icon, ...item }) => (
      <Fragment key={id}>
        {item.separatorBefore && <DropdownMenu.Separator className="my-1 h-px bg-border" />}
        <DropdownMenu.Item
          className="ds-menu-item"
          data-destructive={item.destructive || undefined}
          disabled={item.disabled}
          onSelect={item.onSelect}
          onPointerMove={keepFocusWhileClosing}
          onPointerLeave={keepFocusWhileClosing}
        >
          <Icon className="size-icon-sm shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.shortcut && (
            <kbd className="ds-context-menu__shortcut" aria-hidden="true">
              {item.shortcut}
            </kbd>
          )}
        </DropdownMenu.Item>
      </Fragment>
    ));
  },
  (_, next) => next.frozen,
);

export function ContextMenu({
  open,
  position,
  label,
  items,
  focusFirst,
  returnFocus,
  onClose,
  onKeyDownCapture,
}: ContextMenuProps) {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusFirst) return;
    const frame = requestAnimationFrame(() =>
      contentRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [focusFirst]);

  return (
    <DropdownMenu.Root open={open} onOpenChange={(next) => !next && onClose()}>
      {createPortal(
        <DropdownMenu.Trigger
          className="pointer-events-none fixed size-0 border-0 p-0"
          style={{ left: position.x, top: position.y }}
          aria-label={label}
          tabIndex={-1}
        />,
        document.body,
      )}
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          ref={contentRef}
          onKeyDownCapture={onKeyDownCapture}
          className="ds-popover ds-context-menu"
          align="start"
          sideOffset={2}
          collisionPadding={8}
          data-keyboard-ignore
          onContextMenu={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const active = document.activeElement;
            if (active === document.body || contentRef.current?.contains(active)) {
              returnFocus?.focus({ preventScroll: true });
            }
          }}
        >
          <ContextMenuItems items={items} frozen={!open} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
