import type { CommandRegistry } from "../../../app/commands/command.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import type { useVisualSelection } from "../hooks/useVisualSelection";
import { selectionToDraft } from "./calendarSelectionDraft";
import type { CalendarSelection, CalendarTimePoint } from "./calendarSelection";

interface SelectionCommandContext {
  visual: ReturnType<typeof useVisualSelection>;
  cursorPoint: CalendarTimePoint;
  selection: CalendarSelection | null;
  overlay: EventOverlayController;
  dateKey: string;
  busy: boolean;
}

export function createEscapeCommand({
  overlay,
  commandLineOpen,
  manipulating,
  visualMode,
  focusScope,
  focusedId,
  panelOpen,
  closeCommandLine,
  clearVisual,
  clearFocusedEvent,
  closePanel,
}: {
  overlay: EventOverlayController;
  commandLineOpen: boolean;
  manipulating: boolean;
  visualMode: boolean;
  focusScope: boolean;
  focusedId: string | null;
  panelOpen: boolean;
  closeCommandLine: () => void;
  clearVisual: () => void;
  clearFocusedEvent: () => void;
  closePanel: () => void;
}): CommandRegistry {
  return {
    "event.escape": {
      enabled:
        !manipulating &&
        (commandLineOpen ||
          overlay.state.mode !== "closed" ||
          visualMode ||
          focusScope ||
          focusedId !== null ||
          panelOpen),
      execute: () => {
        if (overlay.state.mode !== "closed") return overlay.escape();
        if (commandLineOpen) return closeCommandLine();
        if (visualMode) return clearVisual();
        if (focusScope) return clearFocusedEvent();
        if (focusedId !== null) return clearFocusedEvent();
        if (panelOpen) closePanel();
      },
    },
  };
}

export function createSelectionCommands({
  visual,
  cursorPoint,
  selection,
  overlay,
  dateKey,
  busy,
}: SelectionCommandContext): CommandRegistry {
  return {
    "selection.visual": {
      enabled: !busy,
      execute: () => visual.start("visual", cursorPoint),
    },
    "selection.visualLine": {
      enabled: !busy,
      execute: () => visual.start("visualLine", cursorPoint),
    },
    "selection.create": {
      enabled: selection !== null && !busy,
      execute: () => {
        if (selection) {
          overlay.create(selectionToDraft(selection), dateKey);
        }
      },
    },
  };
}
