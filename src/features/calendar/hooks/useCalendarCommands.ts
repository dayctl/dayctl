import { useContext, useState } from "react";
import { getMinuteOfDay } from "../utils/timeGridLayout";
import type { RefObject } from "react";

import type { CommandCall, CommandRegistry } from "../../../app/commands/command.types";
import { addToHistory } from "../../../app/commands/commandLine/commandHistory";
import { createRegistryCommandLine } from "../../../app/commands/commandLine/registryCommandLine";
import type { OpenSidebarPanel } from "../../../app/layouts/useSidebarLayout";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import type { SearchRequest } from "../../../app/search/components/SearchDialog/searchDialog.types";
import type { useCalendars } from "../../calendars/useCalendars";
import { createDateCommand } from "../utils/calendarDateCommand";
import { useCalendarApplicationCommands } from "./useCalendarApplicationCommands";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { KeyboardContext, KeyboardMode } from "../../../app/keyboard/keyboardEngine";
import { getDateKey, getToday } from "../../../shared/calendarDate";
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
  calendars: ReturnType<typeof useCalendars>;
  onOpenSearch: (request: SearchRequest) => void;
  onOpenPanel: OpenSidebarPanel;
  onClosePanel: () => void;
  openNextEvent: () => Promise<void>;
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
  calendars,
  onOpenSearch,
  onOpenPanel,
  onClosePanel,
  openNextEvent,
}: CalendarCommandsOptions) {
  const installationLocked = useApplicationOperationLock();
  const { vimEnabled, eventDuration, visibleHours, dateFormat, timeFormat } =
    usePreferences().preferences;
  const weekStart = useWeekStart();
  const { expand } = useContext(CalendarVisibleHoursContext);
  const { selectedDate } = navigation;
  const { state, editing } = overlay;
  const [commandLineOpen, setCommandLineOpen] = useState(false);
  const [commandLineProfile, setCommandLineProfile] = useState(vimEnabled);
  if (vimEnabled !== commandLineProfile) {
    setCommandLineProfile(vimEnabled);
    setCommandLineOpen(false);
  }

  const [history, setHistory] = useState<readonly string[]>([]);
  const application = useCalendarApplicationCommands({
    calendars,
    installationLocked,
    openShortcuts: () => onOpenPanel("settings", "keyboard"),
    openNextEvent,
  });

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

  const dates = {
    today: getToday(),
    selected: selectedDate,
    format: dateFormat,
    timeFormat,
    weekStart,
    locale: navigator.language,
  };
  const eventContext = {
    overlay,
    writableCalendarIds,
    duration: eventDuration,
    copy: clipboard.copy,
    reschedule,
    focus,
    openEventHints: eventHints.open,
    eventHintsEnabled: eventHints.enabled,
    calendars: calendars.calendars,
    dates,
    onReveal: navigation.selectVisibleDate,
  };
  const searchUnavailable =
    state.mode !== "closed" ||
    manipulating ||
    Boolean(reschedule.scopePrompt) ||
    installationLocked ||
    (mode !== "normal" && mode !== "command");
  const search = {
    enabled: !searchUnavailable,
    unavailable: "Finish the current action first.",
  };
  const openSearch = (request: SearchRequest) => {
    if (!searchUnavailable && !isResizing()) onOpenSearch(request);
  };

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
    context: eventContext,
    navigation,
    cancelEventHints: eventHints.cancel,
  });
  const calendarCommands: CommandRegistry = {
    ...navigation.commands,
    ...cursor.commands,
    "calendar.today": {
      execute: () => {
        navigation.commands["calendar.today"]?.execute();
        cursor.setMinute(getMinuteOfDay(new Date()));
      },
    },
    "calendar.goto": createDateCommand(dates, ({ date, minute }) => {
      navigation.setSelectedDate(date);

      if (minute === undefined) return;
      if (
        !visibleHours.fullDay &&
        (minute < visibleHours.startHour * 60 || minute >= visibleHours.endHour * 60)
      ) {
        expand();
      }
      cursor.setMinute(minute);
    }),
    "search.open": {
      ...search,
      resolve: (text) => ({ ok: true, value: text, description: `Search for “${text}”` }),
      execute: (_, query) => openSearch({ mode: "search", query }),
    },
    "palette.open": { ...search, execute: () => openSearch({ mode: "palette" }) },
    ...createEventCommands({
      ...eventContext,
      selectedEvent,
      selectedDate,
      minute: cursor.minute,
      pastedDraft,
      busy: editing || manipulating,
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
  const { commands, keymap, pending, run } = useCalendarCommandDispatch({
    calendarCommands,
    applicationCommands: application.commands,
    editing,
    manipulating,
    installationLocked,
    searchOpen,
    isResizing,
    mode,
    eventHints,
    onOpenSearch: openSearch,
    showOutput: application.showOutput,
  });

  function executeCommandLine({ id, argument, line }: CommandCall) {
    setCommandLineOpen(false);
    setHistory((lines) => addToHistory(lines, line));
    run(id, undefined, argument);
  }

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
    searchBlocked: searchUnavailable || commandLineOpen,
    keymap,
    output: application.output,
    closeOutput: application.closeOutput,
    commandLine: {
      open: commandLineOpen,
      definition: createRegistryCommandLine(commands, keymap.aliases),
      history,
      execute: executeCommandLine,
      cancel: () => setCommandLineOpen(false),
    },
  };
}
