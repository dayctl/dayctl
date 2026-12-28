import * as Popover from "@radix-ui/react-popover";
import { useMemo } from "react";
import type { ReactNode, RefObject } from "react";

import type { OpenEventOverlayState } from "../../eventOverlay.types";
import { measureEventAnchor } from "../../utils/eventAnchor";
import { EVENT_POPOVER_LAYOUT, getEventPopoverPlacement } from "../../utils/eventPopoverPlacement";
import { eventOverlayFocus } from "./eventOverlayFocus";
import { eventOverlayLabel } from "./eventOverlayLabels";

interface EventPopoverProps {
  state: OpenEventOverlayState | null;
  restoreRef: RefObject<OpenEventOverlayState | null>;
  onDismiss: () => void;
  onEscape: () => void;
  children: ReactNode;
}

export function EventPopover({
  state,
  restoreRef,
  onDismiss,
  onEscape,
  children,
}: EventPopoverProps) {
  const anchorRef = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => (state ? measureEventAnchor(state) : new DOMRect()),
      },
    }),
    [state],
  );

  const placement = useMemo(() => {
    if (state?.mode === "create" && state.anchorPoint) {
      return getEventPopoverPlacement(state.anchorPoint, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
    }

    return {
      side: "right",
      align: "start",
      alignOffset: 0,
    } as const;
  }, [state]);

  return (
    <Popover.Root open={state !== null} onOpenChange={(open) => !open && onDismiss()}>
      <Popover.Anchor virtualRef={anchorRef} />

      {state && (
        <Popover.Portal>
          <Popover.Content
            {...eventOverlayFocus(restoreRef)}
            className="ds-popover ds-overlay-enter z-40 flex max-h-[var(--radix-popover-content-available-height)] w-[min(22rem,calc(100vw-var(--space-6)))] flex-col overflow-visible"
            side={placement.side}
            align={placement.align}
            alignOffset={placement.alignOffset}
            sideOffset={EVENT_POPOVER_LAYOUT.offset}
            collisionPadding={EVENT_POPOVER_LAYOUT.collisionPadding}
            avoidCollisions
            sticky="partial"
            updatePositionStrategy="always"
            aria-label={eventOverlayLabel(state.mode)}
            data-keyboard-commands={state.mode === "details" || undefined}
            onFocusOutside={(event) => event.preventDefault()}
            onPointerDownOutside={(event) => {
              const target = event.target as Element;
              if (state.mode !== "details" && target.closest("[data-keeps-editor]")) {
                event.preventDefault();
              }
            }}
            onEscapeKeyDown={(event) => {
              event.preventDefault();

              if (!event.isComposing) {
                onEscape();
              }
            }}
          >
            {children}
          </Popover.Content>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}
