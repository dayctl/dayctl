import { useEffect, useRef } from "react";

import type { WorkspaceShell } from "../../../app/workspace/useWorkspaceShell";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { useEventOverlay } from "../../events/hooks/useEventOverlay";
import type { EventRepository } from "../../events/repositories/eventRepository";
import type { CalendarRepository } from "../../calendars/calendarRepository";
import { useCalendarScreenData } from "./useCalendarScreenData";
import { useScheduleOpen } from "./useScheduleOpen";
import { useCalendarCommands } from "./useCalendarCommands";
import { useCalendarEventActions } from "./useCalendarEventActions";
import { useCalendarManipulation } from "./useCalendarManipulation";
import { useCalendarSessionNavigation } from "./useCalendarSessionNavigation";
import { useCalendarTouch } from "./useCalendarTouch";
import { useCalendarReschedule } from "./useCalendarReschedule";
import { useCalendarEventTarget } from "./useCalendarEventTarget";
import { findNextTarget } from "../../events/utils/nextEvent";
import { selectionToDraft } from "../utils/calendarSelectionDraft";
import { useCalendarZoom } from "./useCalendarZoom";
import { useCalendarViewport } from "./useCalendarViewport";

export function useCalendarScreenState(
  repository: EventRepository,
  calendarRepository: CalendarRepository,
  shell: WorkspaceShell,
  tasks: TasksController,
) {
  const { compact, sidebar } = shell;
  const { preferences, update } = usePreferences();
  const [scheduleOpen, setScheduleOpen] = useScheduleOpen(compact);
  const searchOpen = shell.searchRequest !== null;
  const gestureRef = useRef<HTMLDivElement>(null);
  const navigation = useCalendarSessionNavigation(preferences);
  const { selectedDate, view, selectVisibleDate } = navigation;
  useCalendarViewport({ rootRef: gestureRef, view, setVisibleRange: navigation.setVisibleRange });
  const overlay = useEventOverlay();
  const data = useCalendarScreenData(repository, calendarRepository, navigation, tasks);
  const { store, calendars, visibleEvents, timelineEvents } = data;
  const reschedule = useCalendarReschedule(visibleEvents, store, tasks);
  const dragEnabled = !reschedule.scopePrompt && store.loadState.status === "ready";
  const manipulation = useCalendarManipulation({
    rootRef: gestureRef,
    events: visibleEvents,
    enabled: dragEnabled,
    timeFormat: preferences.timeFormat,
    dateFormat: preferences.dateFormat,
    haptics: preferences.dragHaptics,
    snapMinutes: preferences.snapInterval,
    isSaving: (id) => reschedule.pendingEvents.some((event) => event.id === id),
    onSourceChange: data.setDraggedEvent,
    onCommit: (before, input) => void reschedule.reschedule(before, input),
    onSelectRange: (selection, releaseDate, releasePoint) => {
      selectVisibleDate(calendarDateToLocalDate(releaseDate));
      overlay.create(selectionToDraft(selection), releaseDate, releasePoint);
    },
  });
  const manipulating = Boolean(manipulation.state);
  const sidebarBusy = manipulating || Boolean(reschedule.scopePrompt);
  const panelOpen = sidebar.panel !== "workspace" && (compact || !sidebar.layout.collapsed);
  const workspaceBlocked = compact && sidebar.panel !== "workspace";
  const openTarget = useCalendarEventTarget({
    overlay,
    blocked: sidebarBusy,
    onSelectDate: (date) => {
      shell.openWorkspace("calendar");
      selectVisibleDate(date);
    },
  });

  const keyboard = useCalendarCommands({
    rootRef: gestureRef,
    navigation,
    overlay,
    events: visibleEvents,
    timelineEvents,
    writableCalendarIds: data.writableCalendarIds,
    reschedule,
    manipulating,
    panelOpen,
    workspaceBlocked,
    searchOpen,
    calendars,
    shell,
    tasks,
  });
  const actions = useCalendarEventActions({ navigation, keyboard, overlay, manipulating });
  const active = shell.active === "calendar";
  const navigationEnabled =
    active &&
    overlay.state.mode === "closed" &&
    !manipulating &&
    !reschedule.scopePrompt &&
    !shell.installationLocked &&
    !searchOpen &&
    !workspaceBlocked &&
    !shell.commandLine.open;
  const touch = useCalendarTouch({
    gestureRef,
    alignmentRevision: navigation.alignmentRevision,
    navigationEnabled,
    snap: preferences.calendarScrollSnap,
    dragSensitivity: preferences.dragSensitivity,
    longPressDrag: preferences.longPressDrag,
    onNavigationStart: keyboard.eventHints.cancel,
    onSwipe: (direction, count = 1) => {
      keyboard.eventHints.cancel();
      navigation.scrollPage(direction, count);
    },
    onSelectDay: (date) => {
      selectVisibleDate(date);
      setScheduleOpen(true);
    },
    onCreate: actions.createAt,
    onDrag: dragEnabled || manipulating ? manipulation.onDrag : undefined,
    menu: { keyboard, navigation },
  });
  useCalendarZoom({
    rootRef: gestureRef,
    enabled: navigationEnabled && !touch.slot && !touch.resizeEventId,
    mode: preferences.calendarZoomMode,
    view,
    selectedDate,
    setSelectedDate: navigation.setSelectedDate,
    setView: navigation.setView,
    onTransitionStart: keyboard.eventHints.cancel,
  });
  useEffect(() => update({ lastView: view }), [update, view]);
  const { close } = overlay;
  useEffect(() => {
    if (!active) close();
  }, [active, close]);

  return {
    ...data,
    tasks,
    onDragTask: dragEnabled || manipulating ? manipulation.onDrag : undefined,
    scheduleOpen,
    setScheduleOpen,
    gestureRef,
    navigation,
    overlay,
    reschedule,
    manipulation,
    manipulating,
    sidebarBusy,
    keyboard,
    actions,
    touch,
    openNextEvent: async () =>
      openTarget(await findNextTarget(repository, calendars.visibleCalendarIds)),
  };
}

export type CalendarScreenState = ReturnType<typeof useCalendarScreenState>;
