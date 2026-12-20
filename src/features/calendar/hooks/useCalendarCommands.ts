import { useContext, useState } from "react";
import { getMinuteOfDay } from "../utils/timeGridLayout";
import type { RefObject } from "react";

import type { CommandRegistry } from "../../../app/commands/command.types";
import type { SidebarPanel } from "../../../app/layouts/useSidebarLayout";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { KeyboardContext, KeyboardMode } from "../../../app/keyboard/keyboardEngine";
import { getDateKey } from "../../../shared/calendarDate";
import { useApplicationOperationLock } from "../../../shared/useApplicationOperationLock";
import type { CalendarEvent } from "../../events/event.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { pasteEventDraft } from "../../events/utils/eventClipboard";
import { createEscapeCommand, createInterfaceCommands } from "../utils/calendarInterfaceCommands";
import { createEventCommands } from "../utils/calendarEventCommands";
import { CalendarVisibleHoursContext } from "../context/calendarVisibleHoursContext";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import { useEventClipboard } from "./useEventClipboard";
import { useCalendarEventHints } from "./useCalendarEventHints";
import { useCalendarInteractionState } from "./useCalendarInteractionState";
import { useCalendarCommandDispatch } from "./useCalendarCommandDispatch";
import type { useEventReschedule } from "./useEventReschedule";
import { useCalendarTargetCommands } from "./useCalendarTargetCommands";

interface CalendarCommandsOptions {
  rootRef: RefObject<HTMLDivElement | null>;
  navigation: ReturnType<typeof useCalendarNavigation>;
  overlay: EventOverlayController;
  events: readonly CalendarEvent[];
  timelineEvents: readonly CalendarEvent[];
  writableCalendarIds: ReadonlySet<string>;
  reschedule: ReturnType<typeof useEventReschedule>;
  toggleSidebar: () => void;
  sidebarAvailable: boolean;
  manipulating: boolean;
  panelOpen: boolean;
  workspaceBlocked: boolean;
  searchOpen: boolean;
  isResizing: () => boolean;
  onOpenPanel: (panel: SidebarPanel) => void;
  onClosePanel: () => void;
}

export function useCalendarCommands({
  rootRef,
  navigation,
  overlay,
  events,
  timelineEvents,
  writableCalendarIds,
  reschedule,
  toggleSidebar,
  sidebarAvailable,
  manipulating,
  panelOpen,
  workspaceBlocked,
  searchOpen,
  isResizing,
  onOpenPanel,
  onClosePanel,
}: CalendarCommandsOptions) {
  const installationLocked = useApplicationOperationLock();
  const { vimEnabled, eventDuration, visibleHours } = usePreferences().preferences;
  const { expand } = useContext(CalendarVisibleHoursContext);
  const { selectedDate } = navigation;
  const { state, editing } = overlay;
  const [commandLineOpen, setCommandLineOpen] = useState(false);
  if (!vimEnabled && commandLineOpen) {
    setCommandLineOpen(false);
  }

  const clipboard = useEventClipboard();
  const dateKey = getDateKey(selectedDate);
  const interaction = useCalendarInteractionState({
    navigation,
    events,
    editing,
    manipulating,
    vimEnabled,
    fullDay: visibleHours.fullDay,
    startHour: visibleHours.startHour,
    endHour: visibleHours.endHour,
    onExpandVisibleHours: expand,
  });
  const { cursor, cursorPoint, focus, selection, visual } = interaction;
  const overlayEventId = state.mode === "details" || state.mode === "edit" ? state.eventId : null;
  const selectedEventId = overlayEventId ?? focus.focusedId;
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;

  const mode: KeyboardMode = editing
    ? overlay.editorKeyboard.mode
    : commandLineOpen
      ? "command"
      : (visual.mode ?? "normal");

  const context: KeyboardContext = editing ? "eventEditor" : "calendar";
  const eventHints = useCalendarEventHints({
    rootRef,
    navigation,
    events,
    focus,
    cursorMinute: cursor.minute,
    visibleHours,
    normalMode: mode === "normal",
    overlayClosed: state.mode === "closed",
    manipulating,
    installationLocked,
    searchOpen,
    workspaceBlocked,
    reschedule,
    onExpandVisibleHours: expand,
  });

  const pastedDraft = clipboard.item
    ? pasteEventDraft(clipboard.item, dateKey, cursor.minute)
    : null;
  const sidebarBusy = manipulating || Boolean(reschedule.scopePrompt);
  const sidebarEnabled = sidebarAvailable && !sidebarBusy;

  const targetCommands = useCalendarTargetCommands({
    blocked: () =>
      installationLocked ||
      editing ||
      manipulating ||
      Boolean(reschedule.scopePrompt) ||
      workspaceBlocked ||
      searchOpen ||
      commandLineOpen ||
      isResizing() ||
      state.mode !== "closed",
    events,
    timelineEvents,
    clipboardItem: clipboard.item,
    context: {
      overlay,
      writableCalendarIds,
      duration: eventDuration,
      copy: clipboard.copy,
      reschedule,
      focus,
      openEventHints: eventHints.open,
      eventHintsEnabled: eventHints.enabled,
    },
    navigation,
    cancelEventHints: eventHints.cancel,
  });
  const commands: CommandRegistry = {
    ...navigation.commands,
    ...cursor.commands,
    "calendar.today": {
      label: "Go to today",
      execute: () => {
        navigation.commands["calendar.today"]?.execute();
        cursor.setMinute(getMinuteOfDay(new Date()));
      },
    },
    ...createEventCommands({
      overlay,
      selectedEvent,
      writableCalendarIds,
      selectedDate,
      minute: cursor.minute,
      duration: eventDuration,
      pastedDraft,
      busy: editing || manipulating,
      copy: clipboard.copy,
      reschedule,
      focus,
      openEventHints: eventHints.open,
      eventHintsEnabled: eventHints.enabled,
    }),
    ...createEscapeCommand({
      overlay,
      commandLineOpen,
      manipulating,
      visualMode: visual.mode !== null,
      focusScope: focus.scope,
      focusedId: focus.focusedId,
      panelOpen,
      closeCommandLine: () => setCommandLineOpen(false),
      clearVisual: visual.clear,
      clearFocusedEvent: focus.clear,
      closePanel: onClosePanel,
    }),
    ...createInterfaceCommands({
      visual,
      cursorPoint,
      selection,
      overlay,
      dateKey,
      busy: editing || manipulating,
      panelsAvailable: !editing && !sidebarBusy,
      sidebarEnabled,
      toggleSidebar,
      openCommandLine: () => setCommandLineOpen(true),
      onOpenPanel,
    }),
  };
  const { pending, run, executeCommandLine } = useCalendarCommandDispatch({
    commands,
    overlay,
    editing,
    manipulating,
    installationLocked,
    searchOpen,
    isResizing,
    mode,
    eventHints,
    setCommandLineOpen,
    navigation,
  });
  return {
    commands,
    ...targetCommands,
    installationLocked,
    run,
    context,
    mode,
    pending:
      context === "eventEditor"
        ? vimEnabled
          ? overlay.editorKeyboard.sequence.pending
          : ""
        : pending,
    selection,
    selectedEventId,
    eventFocusScope: focus.scope,
    eventActionsWritable: commands["event.edit"]?.enabled !== false,
    eventHints,
    cursorMinute: cursor.minute,
    setCursorMinute: cursor.setMinute,
    selectEvent: focus.select,
    commandLine: {
      open: commandLineOpen,
      execute: executeCommandLine,
      cancel: () => setCommandLineOpen(false),
    },
  };
}
