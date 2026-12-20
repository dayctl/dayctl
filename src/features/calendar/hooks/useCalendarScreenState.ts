import { useEffect, useMemo, useRef, useState } from "react";

import {
  formatApplicationShortcut,
  SETTINGS_SHORTCUT,
} from "../../../app/keyboard/applicationShortcuts";
import { isApplePlatform } from "../../../shared/platform";
import { useSidebarLayout } from "../../../app/layouts/useSidebarLayout";
import { usePanelFocusRestore } from "../../../app/layouts/usePanelFocusRestore";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { useCompactLayout } from "../../../shared/useCompactLayout";
import { useEventOverlay } from "../../events/hooks/useEventOverlay";
import { getWritableCalendarIds } from "../../events/utils/eventPermissions";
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
import { useCalendarUpdateSafety } from "./useCalendarUpdateSafety";
import { selectionToDraft } from "../utils/calendarSelection";
import { useCalendarZoom } from "./useCalendarZoom";
import { useCalendarViewport } from "./useCalendarViewport";
import type { SearchMode } from "../../../app/search/components/SearchDialog/searchDialog.types";
import { useCalendarScreenSearch } from "./useCalendarScreenSearch";

export function useCalendarScreenState(
  repository: EventRepository,
  calendarRepository: CalendarRepository,
) {
  const compact = useCompactLayout();
  const { preferences, update } = usePreferences();
  const { vimEnabled } = preferences;
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [searchMode, setSearchMode] = useState<SearchMode | null>(null);
  const searchOpen = searchMode !== null;
  const gestureRef = useRef<HTMLDivElement>(null);
  const navigation = useCalendarSessionNavigation(preferences);
  const { selectedDate, anchorDate, visibleRange, view, selectVisibleDate } = navigation;
  useCalendarViewport({ rootRef: gestureRef, view, setVisibleRange: navigation.setVisibleRange });
  const sidebar = useSidebarLayout(compact);
  const overlay = useEventOverlay();
  const data = useCalendarEventData(repository, navigation);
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
    onOpenPanel: sidebar.openPanel,
    onClosePanel: sidebar.closePanel,
  });
  const searchBlocked =
    overlay.state.mode !== "closed" ||
    manipulating ||
    Boolean(reschedule.scopePrompt) ||
    keyboard.commandLine.open ||
    keyboard.installationLocked ||
    keyboard.mode !== "normal";
  if (searchBlocked && searchOpen) setSearchMode(null);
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
    onDrag: dragEnabled ? manipulation.onDrag : undefined,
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
    mode: searchMode,
    setMode: setSearchMode,
    blocked: searchBlocked,
    isResizing: sidebar.isResizing,
    keyboard,
    actions,
    library,
    calendars,
    dateFormat: preferences.dateFormat,
    timeFormat: preferences.timeFormat,
    run: keyboard.run,
    dismissSettings: () => {
      const open = sidebar.panel === "settings" && !sidebar.layout.collapsed;
      if (open) sidebar.closePanel();
      return open;
    },
  });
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
      vimEnabled &&
      (keyboard.context === "eventEditor" ||
        keyboard.mode !== "normal" ||
        keyboard.pending !== "" ||
        keyboard.eventFocusScope ||
        keyboard.eventHints.active),
    searchBlocked,
    search,
    library,
    timelineEvents,
    onShowLaterOccurrences,
    searchLoading: library.loading || calendars.loading,
    searchError: library.error ?? calendars.error,
  };
}
