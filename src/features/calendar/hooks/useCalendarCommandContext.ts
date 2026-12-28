import { useContext } from "react";
import type { RefObject } from "react";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import type { useCalendars } from "../../calendars/useCalendars";
import { useCalendarCommandLine } from "./useCalendarCommandLine";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { KeyboardContext, KeyboardMode } from "../../../app/keyboard/keyboardEngine";
import { getToday } from "../../../shared/calendarDate";
import { useApplicationOperationLock } from "../../../shared/useApplicationOperationLock";
import type { CalendarEvent } from "../../events/event.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { CalendarVisibleHoursContext } from "../context/calendarVisibleHoursContext";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import { useEventClipboard } from "./useEventClipboard";
import { useCalendarEventHints } from "./useCalendarEventHints";
import { useCalendarInteractionState } from "./useCalendarInteractionState";
import type { useEventReschedule } from "./useEventReschedule";

export interface CalendarCommandContextOptions {
  rootRef: RefObject<HTMLDivElement | null>;
  navigation: ReturnType<typeof useCalendarNavigation>;
  overlay: EventOverlayController;
  events: readonly CalendarEvent[];
  writableCalendarIds: ReadonlySet<string>;
  reschedule: ReturnType<typeof useEventReschedule>;
  manipulating: boolean;
  workspaceBlocked: boolean;
  searchOpen: boolean;
  calendars: ReturnType<typeof useCalendars>;
}

export function useCalendarCommandContext({
  rootRef,
  navigation,
  overlay,
  events,
  writableCalendarIds,
  reschedule,
  manipulating,
  workspaceBlocked,
  searchOpen,
  calendars,
}: CalendarCommandContextOptions) {
  const installationLocked = useApplicationOperationLock();
  const { vimEnabled, eventDuration, visibleHours, dateFormat, timeFormat } =
    usePreferences().preferences;
  const weekStart = useWeekStart();
  const { expand } = useContext(CalendarVisibleHoursContext);
  const { selectedDate } = navigation;
  const { state, editing } = overlay;
  const commandLine = useCalendarCommandLine(vimEnabled);

  const clipboard = useEventClipboard();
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
  const { cursor, focus, visual } = interaction;
  const overlayEventId = state.mode === "details" || state.mode === "edit" ? state.eventId : null;
  const selectedEventId = overlayEventId ?? focus.focusedId;
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;

  const mode: KeyboardMode = editing
    ? overlay.editorKeyboard.mode
    : commandLine.open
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

  return {
    ...interaction,
    installationLocked,
    vimEnabled,
    visibleHours,
    expand,
    commandLine,
    clipboard,
    selectedEventId,
    selectedEvent,
    mode,
    context,
    eventHints,
    eventContext,
    searchUnavailable,
  };
}
