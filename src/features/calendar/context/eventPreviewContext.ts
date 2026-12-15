import { createContext, useContext } from "react";

import type { EventHoverPreviewTarget } from "../../events/components/EventHoverPreview/EventHoverPreview";

export interface EventPreviewController {
  request: (target: EventHoverPreviewTarget, source?: "pointer" | "focus") => void;
  leave: () => void;
  dismiss: () => void;
}

export const EventPreviewContext = createContext<EventPreviewController | null>(null);

export const EventPreviewSuppressedContext = createContext(false);

export function useEventPreview() {
  return useContext(EventPreviewContext);
}
