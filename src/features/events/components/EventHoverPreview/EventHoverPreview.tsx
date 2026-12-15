import * as Popover from "@radix-ui/react-popover";
import { useMemo } from "react";

import type { CalendarEvent } from "../../event.types";
import { useCalendarMetadata } from "../../../calendars/calendarColorContext";
import { EventHoverPreviewContent } from "./EventHoverPreviewContent";

export interface EventHoverPreviewTarget {
  event: CalendarEvent;
  anchor: HTMLElement;
}

interface EventHoverPreviewProps {
  target: EventHoverPreviewTarget;
  onDismiss: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

export function EventHoverPreview({
  target,
  onDismiss,
  onPointerEnter,
  onPointerLeave,
}: EventHoverPreviewProps) {
  const calendar = useCalendarMetadata(target.event.calendarId);

  const anchorRef = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => target.anchor.getBoundingClientRect(),
      },
    }),
    [target.anchor],
  );

  return (
    <Popover.Root
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <Popover.Anchor virtualRef={anchorRef} />

      <Popover.Portal>
        <Popover.Content
          data-event-hover-preview
          className="ds-popover ds-overlay-enter z-30 w-[min(18rem,calc(100vw-var(--space-6)))] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain [overflow-wrap:anywhere]"
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          avoidCollisions
          sticky="partial"
          updatePositionStrategy="always"
          aria-label="Event preview"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onFocusOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            onDismiss();
          }}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
        >
          <EventHoverPreviewContent event={target.event} calendarName={calendar?.name} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
