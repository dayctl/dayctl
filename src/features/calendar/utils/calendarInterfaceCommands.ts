import type { CommandRegistry } from "../../../app/commands/command.types";
import type { OpenSidebarPanel } from "../../../app/layouts/useSidebarLayout";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import type { useVisualSelection } from "../hooks/useVisualSelection";
import { selectionToDraft } from "./calendarSelection";
import type { CalendarSelection, CalendarTimePoint } from "./calendarSelection";

interface InterfaceCommandContext {
  visual: ReturnType<typeof useVisualSelection>;
  cursorPoint: CalendarTimePoint;
  selection: CalendarSelection | null;
  overlay: EventOverlayController;
  dateKey: string;
  busy: boolean;
  panelsAvailable: boolean;
  sidebarEnabled: boolean;
  toggleSidebar: () => void;
  openCommandLine: () => void;
  onOpenPanel: OpenSidebarPanel;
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
      label: "Cancel",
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

export function createInterfaceCommands({
  visual,
  cursorPoint,
  selection,
  overlay,
  dateKey,
  busy,
  panelsAvailable,
  sidebarEnabled,
  toggleSidebar,
  openCommandLine,
  onOpenPanel,
}: InterfaceCommandContext): CommandRegistry {
  return {
    "selection.visual": {
      label: "Select a time range",
      enabled: !busy,
      execute: () => visual.start("visual", cursorPoint),
    },
    "selection.visualLine": {
      label: "Select whole days",
      enabled: !busy,
      execute: () => visual.start("visualLine", cursorPoint),
    },
    "selection.create": {
      label: "New event from the selection",
      enabled: selection !== null && !busy,
      execute: () => {
        if (selection) {
          overlay.create(selectionToDraft(selection), dateKey);
        }
      },
    },
    "sidebar.toggle": {
      label: "Toggle the sidebar",
      enabled: sidebarEnabled,
      execute: toggleSidebar,
    },
    "commandLine.open": {
      label: "Open the command line",
      enabled: !busy,
      execute: openCommandLine,
    },
    "help.open": {
      label: "Keyboard shortcuts",
      enabled: panelsAvailable,
      execute: () => onOpenPanel("settings", "keyboard"),
    },
    "calendar.open": {
      label: "Open calendar",
      enabled: panelsAvailable,
      execute: () => onOpenPanel("calendar"),
    },
    "settings.open": {
      label: "Settings",
      enabled: panelsAvailable,
      execute: () => onOpenPanel("settings"),
    },
  };
}
