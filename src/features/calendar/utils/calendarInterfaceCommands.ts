import type { CommandRegistry } from "../../../app/commands/command.types";
import type { OpenSidebarPanel } from "../../../app/layouts/useSidebarLayout";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import type { useVisualSelection } from "../hooks/useVisualSelection";
import { SETTINGS_SECTIONS, findSettingsSection } from "../../settings/settingsSections";
import { selectionToDraft } from "./calendarSelectionDraft";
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
    "sidebar.toggle": {
      enabled: sidebarEnabled,
      execute: toggleSidebar,
    },
    "commandLine.open": {
      enabled: !busy,
      execute: openCommandLine,
    },
    "help.open": {
      enabled: panelsAvailable,
      execute: () => onOpenPanel("settings", "keyboard"),
    },
    "notifications.settings": {
      enabled: panelsAvailable,
      execute: () => onOpenPanel("settings", "notifications"),
    },
    "calendar.open": {
      enabled: panelsAvailable,
      execute: () => onOpenPanel("calendar"),
    },
    "keyboard.customize": {
      enabled: panelsAvailable,
      execute: () => {
        onOpenPanel("settings", "keyboard");
        setTimeout(
          () => document.querySelector<HTMLElement>('[data-keymap-nav][tabindex="0"]')?.focus(),
          50,
        );
      },
    },
    "settings.open": {
      enabled: panelsAvailable,
      options: () =>
        SETTINGS_SECTIONS.map(({ id, label }) => ({
          value: id,
          label,
          title: `Open ${label} settings`,
        })),
      execute: (_, section) => onOpenPanel("settings", findSettingsSection(section)),
    },
  };
}
