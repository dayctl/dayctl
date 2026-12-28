import { useState } from "react";

import { useKeymap } from "../../app/keyboard/useKeymap";
import { usePreferences } from "../../app/preferences/PreferencesProvider";
import { AppShell } from "../../app/layouts/AppShell";
import type { EventRepository } from "../events/repositories/eventRepository";
import { CalendarEventOverlay } from "./components/CalendarEventOverlay/CalendarEventOverlay";
import { CalendarPanelContent } from "./components/CalendarPanels/CalendarPanelContent";
import { CalendarSidebarDialogs } from "./components/CalendarSidebar/CalendarSidebarDialogs";
import type { CalendarSidebarDialogState } from "./components/CalendarSidebar/CalendarSidebarDialogs";
import { CalendarSidebarPanels } from "./components/CalendarPanels/CalendarSidebarPanels";
import { CalendarScreenToolbar } from "./components/CalendarScreenToolbar";
import { CalendarWorkspace } from "./components/CalendarWorkspace/CalendarWorkspace";
import { CalendarScreenStatusbar } from "./components/CalendarScreenStatusbar";
import { CalendarVisibleHoursProvider } from "./context/calendarVisibleHoursContext";
import type { CalendarRepository } from "../calendars/calendarRepository";
import { createMemoryCalendarRepository } from "../calendars/memoryCalendarRepository";
import { useCalendarScreenState } from "./hooks/useCalendarScreenState";
import { CalendarColorProvider } from "../calendars/CalendarColorProvider";
import type { ConflictRepository } from "../accounts/conflictRepository";
import { CommandOutputDialog } from "../../app/commands/CommandOutputDialog";
import { SearchDialog } from "../../app/search/components/SearchDialog/SearchDialog";

const defaultCalendarRepository = createMemoryCalendarRepository();

export function CalendarScreen({
  repository,
  calendarRepository = defaultCalendarRepository,
  conflictRepository,
}: {
  repository: EventRepository;
  calendarRepository?: CalendarRepository;
  conflictRepository?: ConflictRepository;
}) {
  return (
    <CalendarVisibleHoursProvider>
      <CalendarScreenContent
        repository={repository}
        calendarRepository={calendarRepository}
        conflictRepository={conflictRepository}
      />
    </CalendarVisibleHoursProvider>
  );
}

function CalendarScreenContent({
  repository,
  calendarRepository,
  conflictRepository,
}: {
  repository: EventRepository;
  calendarRepository: CalendarRepository;
  conflictRepository?: ConflictRepository;
}) {
  const { hint } = useKeymap();
  const [dialog, setDialog] = useState<CalendarSidebarDialogState | null>(null);
  const { showStatusBar, showToolbar, sidebarPosition } = usePreferences().preferences;
  const screen = useCalendarScreenState(repository, calendarRepository);
  const {
    compact,
    update,
    vimEnabled,
    scheduleOpen,
    setScheduleOpen,
    gestureRef,
    navigation,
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
    run,
    actions,
    touch,
    settingsShortcut,
    search,
    searchLoading,
    library,
    timelineEvents,
    onShowLaterOccurrences,
    searchError,
    statusbarActive,
  } = screen;
  const { selectedDate, selectVisibleDate } = navigation;

  return (
    <CalendarColorProvider calendars={calendars.calendars}>
      <CalendarEventOverlay
        overlay={overlay}
        store={store}
        compact={compact}
        onSelectDate={selectVisibleDate}
        onRequestDelete={() => run("event.delete")}
        calendars={calendars.calendars}
        invitations={repository.invitations}
      >
        <AppShell
          sidebarLayout={sidebar}
          sidebarWorkspace={sidebar.panel === "settings"}
          sidebarResizeDisabled={manipulating || Boolean(reschedule.scopePrompt)}
          sidebarToggleDisabled={sidebarBusy}
          sidebarToggleHint={hint("sidebar.toggle")}
          sidebarPosition={sidebarPosition}
          sidebar={
            compact ? undefined : (
              <CalendarSidebarPanels
                sidebar={sidebar}
                conflictRepository={conflictRepository}
                disabled={sidebarBusy}
                settingsShortcut={settingsShortcut}
                calendar={{
                  activitySource: { repository, revision: store.revision },
                  selectedDate,
                  events: timelineEvents,
                  onShowLaterOccurrences,
                  calendars: calendars.calendars,
                  calendarError: calendars.error,
                  calendarLoading: calendars.loading,
                  selectedEventId: keyboard.selectedEventId,
                  sections: sidebar.layout.sections,
                  collapsedCalendarGroups: sidebar.layout.collapsedCalendarGroups,
                  onToggleSection: sidebar.toggleSection,
                  onToggleCalendarGroup: sidebar.toggleCalendarGroup,
                  onSelectDate: navigation.setSelectedDate,
                  onSelectEvent: actions.showTimelineEvent,
                  onToggleCalendar: (id, visible) => void calendars.update({ id, visible }),
                  calendarGroups: calendars.groups,
                  calendarGroupActions: calendars.groupActions,
                  canShare: calendarRepository.access !== undefined,
                  onOpenDialog: setDialog,
                  onUpdateCalendar: calendars.save,
                }}
              />
            )
          }
          page={
            compact && sidebar.panel === "settings" ? (
              <CalendarPanelContent
                settingsSection={sidebar.settingsSection}
                settingsDetailOpen={sidebar.settingsDetailOpen}
                settingsNavigationRevision={sidebar.settingsNavigationRevision}
                onSettingsSectionChange={sidebar.setSettingsSection}
                onSettingsDetailOpenChange={sidebar.setSettingsDetailOpen}
                conflictRepository={conflictRepository}
                onBack={sidebar.closePanel}
              />
            ) : undefined
          }
          toolbar={!showToolbar ? undefined : <CalendarScreenToolbar screen={screen} />}
          statusbarActive={statusbarActive}
          statusbar={
            showStatusBar || statusbarActive ? (
              <CalendarScreenStatusbar
                vimEnabled={vimEnabled}
                keyboard={keyboard}
                onToggleVim={() => update({ vimEnabled: !vimEnabled })}
              />
            ) : undefined
          }
        >
          <CalendarWorkspace
            navigation={navigation}
            keyboard={keyboard}
            store={visibleStore}
            overlay={overlay}
            reschedule={reschedule}
            manipulation={manipulation}
            touch={touch}
            actions={actions}
            gestureRef={gestureRef}
            compact={compact}
            scheduleOpen={scheduleOpen}
            onScheduleOpenChange={setScheduleOpen}
          />
        </AppShell>
        {dialog && (
          <CalendarSidebarDialogs
            state={dialog}
            events={library.loaded && !library.loading ? library.events : null}
            controller={calendars}
            access={calendarRepository.access}
            onClose={() => setDialog(null)}
          />
        )}
        <SearchDialog {...search} loading={searchLoading} error={searchError} />
        <CommandOutputDialog output={keyboard.output} onClose={keyboard.closeOutput} />
      </CalendarEventOverlay>
    </CalendarColorProvider>
  );
}
