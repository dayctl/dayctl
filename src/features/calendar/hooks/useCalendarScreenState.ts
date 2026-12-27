import { useEffect, useMemo, useRef, useState } from "react";

import {
  formatApplicationShortcut,
  SETTINGS_SHORTCUT,
} from "../../../app/keyboard/applicationShortcuts";
import { isApplePlatform } from "../../../shared/platform";
import { useSidebarLayout } from "../../../app/layouts/useSidebarLayout";
import { useLayoutPresetSidebar } from "../../../app/layouts/useLayoutPresetSidebar";
import { usePanelFocusRestore } from "../../../app/layouts/usePanelFocusRestore";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { useStableCallback } from "../../../shared/useStableCallback";
import { useCompactLayout } from "../../../shared/useCompactLayout";
import { useEventOverlay } from "../../events/hooks/useEventOverlay";
import { getWritableCalendarIds } from "../../events/utils/eventPermissions";
import type { CalendarEvent } from "../../events/event.types";
import type { EventRepository } from "../../events/repositories/eventRepository";
import type { CalendarRepository } from "../../calendars/calendarRepository";
import { useCalendars } from "../../calendars/useCalendars";
import { useCalendarEventData } from "./useCalendarEventData";
import { useTimelineEvents } from "./useTimelineEvents";
import { usePermittedEvents } from "./usePermittedEvents";
import { useVisibleCalendarEvents } from "./useVisibleCalendarEvents";
import { useCalendarCommands } from "./useCalendarCommands";
import { useCalendarEventActions } from "./useCalendarEventActions";
import { useCalendarManipulation } from "./useCalendarManipulation";
import { useCalendarSessionNavigation } from "./useCalendarSessionNavigation";
import { useCalendarTouch } from "./useCalendarTouch";
import { useEventReschedule } from "./useEventReschedule";
import { useCalendarEventTarget } from "./useCalendarEventTarget";
import { findNextEvent } from "../../events/utils/nextEvent";
import { useCalendarUpdateSafety } from "./useCalendarUpdateSafety";
import { selectionToDraft } from "../utils/calendarSelection";
import { useCalendarZoom } from "./useCalendarZoom";
import { useCalendarViewport } from "./useCalendarViewport";
import type { SearchRequest } from "../../../app/search/components/SearchDialog/searchDialog.types";
import { useCalendarScreenSearch } from "./useCalendarScreenSearch";

export function useCalendarScreenState(
  repository: EventRepository,
  calendarRepository: CalendarRepository,
) {
  const compact = useCompactLayout();
  const { preferences, update } = usePreferences();
  const { vimEnabled } = preferences;
  const [compactScheduleOpen, setCompactScheduleOpen] = useState(false);
  const scheduleOpen = compact ? compactScheduleOpen : preferences.showContextPanel;
  const setScheduleOpen = useStableCallback((value: boolean | ((open: boolean) => boolean)) => {
    const next = typeof value === "function" ? value(scheduleOpen) : value;

    if (compact) {
      setCompactScheduleOpen(next);
    } else {
      update({ showContextPanel: next });
    }
  });
  const [searchRequest, setSearchRequest] = useState<SearchRequest | null>(null);
  const searchOpen = searchRequest !== null;
  const gestureRef = useRef<HTMLDivElement>(null);
  const navigation = useCalendarSessionNavigation(preferences);
  const { selectedDate, anchorDate, visibleRange, view, selectVisibleDate } = navigation;
  useCalendarViewport({ rootRef: gestureRef, view, setVisibleRange: navigation.setVisibleRange });
  const sidebar = useSidebarLayout(compact);
  const overlay = useEventOverlay();
  const [draggedEvent, setDraggedEvent] = useState<CalendarEvent | null>(null);
  const data = useCalendarEventData(repository, navigation, draggedEvent);
  const { library, onShowLaterOccurrences } = data;
  const calendars = useCalendars(calendarRepository);
  const events = usePermittedEvents(data.store.events, calendars.calendars);
  const store = { ...data.store, events };
  const { events: visibleEvents, store: visibleStore } = useVisibleCalendarEvents(
    store,
    calendars.visibleCalendarIds,
  );
  const writableCalendarIds = useMemo(
    () => getWritableCalendarIds(calendars.calendars),
    [calendars.calendars],
  );
  const timelineEvents = useTimelineEvents(library, visibleEvents, calendars);
  const reschedule = useEventReschedule(
    visibleEvents,
    store.updateEvent,
    store.updateOccurrence,
    preferences.repeatingDrag,
  );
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
    onSourceChange: setDraggedEvent,
    onCommit: (before, input) => void reschedule.reschedule(before, input),
    onSelectRange: (selection, releaseDate, releasePoint) => {
      selectVisibleDate(calendarDateToLocalDate(releaseDate));
      overlay.create(selectionToDraft(selection), releaseDate, releasePoint);
    },
  });
  const manipulating = Boolean(manipulation.state);
  useCalendarUpdateSafety({ overlay, store, reschedule, manipulating });
  const sidebarBusy = manipulating || Boolean(reschedule.scopePrompt);
  const panelOpen = sidebar.panel !== "calendar" && (compact || !sidebar.layout.collapsed);
  const workspaceBlocked = compact && sidebar.panel !== "calendar";
  const openTarget = useCalendarEventTarget({
    overlay,
    blocked: sidebarBusy,
    onSelectDate: selectVisibleDate,
  });

  async function openNextEvent() {
    const next = await findNextEvent(repository, calendars.visibleCalendarIds, new Date());

    if (!next) throw new Error("There is no event in the next 31 days.");
    openTarget({ eventId: next.id, startsAt: next.startsAt, allDay: false });
  }

  const keyboard = useCalendarCommands({
    rootRef: gestureRef,
    navigation,
    overlay,
    events: visibleEvents,
    timelineEvents,
    writableCalendarIds,
    reschedule,
    toggleSidebar: () => sidebar.toggle(),
    sidebarAvailable: !compact,
    manipulating,
    panelOpen,
    workspaceBlocked,
    searchOpen,
    isResizing: sidebar.isResizing,
    calendars,
    onOpenSearch: setSearchRequest,
    onOpenPanel: sidebar.openPanel,
    onClosePanel: sidebar.closePanel,
    openNextEvent,
  });
  const { searchBlocked } = keyboard;
  if (searchBlocked && searchOpen) setSearchRequest(null);
  const actions = useCalendarEventActions({ navigation, keyboard, overlay, manipulating });
  const navigationEnabled =
    overlay.state.mode === "closed" &&
    !manipulating &&
    !reschedule.scopePrompt &&
    !keyboard.installationLocked &&
    !searchOpen &&
    !workspaceBlocked &&
    !keyboard.commandLine.open;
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
  const search = useCalendarScreenSearch({
    request: searchRequest,
    onRequestChange: setSearchRequest,
    blocked: searchBlocked,
    keyboard,
    actions,
    library,
    calendars,
    dateFormat: preferences.dateFormat,
    timeFormat: preferences.timeFormat,
    dismissSettings: () => {
      const open = sidebar.panel === "settings" && !sidebar.layout.collapsed;
      if (open) sidebar.closePanel();
      return open;
    },
  });
  useLayoutPresetSidebar(preferences.layoutPreset, sidebar, compact);
  usePanelFocusRestore(sidebar.panel);
  useEffect(() => update({ lastView: view }), [update, view]);

  return {
    compact,
    update,
    vimEnabled,
    scheduleOpen,
    setScheduleOpen,
    gestureRef,
    navigation,
    selectedDate,
    anchorDate,
    visibleRange,
    view,
    selectVisibleDate,
    sidebar,
    overlay,
    store,
    calendars,
    visibleStore,
    reschedule,
    manipulation,
    manipulating,
    sidebarBusy,
    keyboard,
    run: keyboard.run,
    actions,
    touch,
    settingsShortcut: formatApplicationShortcut(SETTINGS_SHORTCUT, isApplePlatform()),
    statusbarActive:
      keyboard.mode === "command" ||
      (vimEnabled &&
        (keyboard.context === "eventEditor" ||
          keyboard.mode !== "normal" ||
          keyboard.pending !== "" ||
          keyboard.eventFocusScope ||
          keyboard.eventHints.active)),
    searchBlocked,
    search,
    library,
    timelineEvents,
    onShowLaterOccurrences,
    searchLoading: library.loading || calendars.loading,
    searchError: library.error ?? calendars.error,
  };
}
