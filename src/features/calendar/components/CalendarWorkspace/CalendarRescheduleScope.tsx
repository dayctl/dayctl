import * as Popover from "@radix-ui/react-popover";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { handlePrimaryAction, usePrimaryActionHint } from "../../../../design-system/components";
import {
  firstAvailableScope,
  SCOPE_OPTIONS,
} from "../../../events/components/EventOverlay/EventScopeOptions";
import { restoreEventFocus } from "../../../events/utils/eventAnchor";
import type { UnavailableScopes } from "../../../events/components/EventOverlay/EventScopeOptions";
import type { MutationScope } from "../../../events/event.types";

interface CalendarRescheduleScopeProps {
  eventId: string;
  unavailable: UnavailableScopes;
  onChoose: (scope: MutationScope) => void;
  onCancel: () => void;
}

function proposedPosition(eventId: string): DOMRect {
  const element =
    document.querySelector(".time-grid__drag-preview") ??
    document.querySelector(`[data-pager-current] [data-event-id="${CSS.escape(eventId)}"]`) ??
    document.body;

  return element.getBoundingClientRect();
}

export function CalendarRescheduleScope({
  eventId,
  unavailable,
  onChoose,
  onCancel,
}: CalendarRescheduleScopeProps) {
  const [focused, setFocused] = useState(() => firstAvailableScope(unavailable));
  const [opener] = useState(() => document.activeElement);
  const content = useRef<HTMLDivElement>(null);
  const primaryHint = usePrimaryActionHint();
  const anchor = useRef({ getBoundingClientRect: () => proposedPosition(eventId) });

  const choices = () => [
    ...(content.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []),
  ];

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (handlePrimaryAction(event)) return;

    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;

    if (!step) return;

    event.preventDefault();
    event.stopPropagation();

    const buttons = choices();
    if (!buttons.length) return;

    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      index < 0
        ? step > 0
          ? 0
          : buttons.length - 1
        : (index + step + buttons.length) % buttons.length;

    buttons[next]?.focus({ preventScroll: true });
  }

  return (
    <Popover.Root open modal onOpenChange={(open) => !open && onCancel()}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          ref={content}
          className="ds-popover ds-context-menu flex flex-col"
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          aria-label="Apply change to"
          data-keyboard-ignore
          data-keyboard-context="recurrence-scope"
          onKeyDownCapture={handleKeyDown}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const button = content.current?.querySelector<HTMLButtonElement>(
              "button[data-primary]:not(:disabled)",
            );
            (button ?? choices()[0] ?? content.current)?.focus({
              preventScroll: true,
            });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
              opener.focus({ preventScroll: true });
            } else {
              restoreEventFocus(null);
            }
          }}
          style={{
            transformOrigin: "var(--radix-popover-content-transform-origin)",
            maxHeight: "var(--radix-popover-content-available-height)",
            maxWidth: "var(--radix-popover-content-available-width)",
          }}
        >
          <p className="m-0 px-2 py-1 text-xs text-secondary">Apply change to</p>
          {SCOPE_OPTIONS.filter(({ scope }) => !unavailable[scope]).map(({ scope, label }) => (
            <button
              key={scope}
              type="button"
              className="ds-menu-item w-full justify-between border-0 bg-transparent text-left"
              data-primary={scope === focused || undefined}
              data-highlighted={scope === focused || undefined}
              aria-keyshortcuts={scope === focused ? "Meta+Enter Control+Enter" : undefined}
              onFocus={() => setFocused(scope)}
              onPointerMove={(event) => {
                if (event.pointerType === "mouse") {
                  event.currentTarget.focus({ preventScroll: true });
                }
              }}
              onClick={() => onChoose(scope)}
            >
              <span>{label}</span>
              {scope === focused && primaryHint && (
                <kbd
                  className="ds-context-menu__shortcut shrink-0 pointer-coarse:hidden"
                  aria-hidden="true"
                >
                  {primaryHint}
                </kbd>
              )}
            </button>
          ))}
          {SCOPE_OPTIONS.every(({ scope }) => unavailable[scope]) && (
            <p className="m-0 px-2 py-2 text-xs text-secondary">No changes available.</p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
