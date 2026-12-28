import type { CommandRegistry } from "../../../app/commands/command.types";
import { createRegistryCommandLine } from "../../../app/commands/commandLine/registryCommandLine";
import type { OpenSidebarPanel } from "../../../app/layouts/useSidebarLayout";
import type { SearchRequest } from "../../../app/search/components/SearchDialog/searchDialog.types";
import { createCalendarTimeCommands, createSearchCommands } from "../utils/calendarTimeCommands";
import { useCalendarApplicationCommands } from "./useCalendarApplicationCommands";
import { getDateKey } from "../../../shared/calendarDate";
import { pasteEventDraft } from "../../events/utils/eventClipboard";
import { createEscapeCommand, createInterfaceCommands } from "../utils/calendarInterfaceCommands";
import { createEventCommands } from "../utils/calendarEventCommands";
import { useCalendarCommandDispatch } from "./useCalendarCommandDispatch";
import { useCalendarTargetCommands } from "./useCalendarTargetCommands";
import { useCalendarCommandContext } from "./useCalendarCommandContext";
import type { CalendarCommandContextOptions } from "./useCalendarCommandContext";

import type { CalendarEvent } from "../../events/event.types";

interface CalendarCommandsOptions extends CalendarCommandContextOptions {
  timelineEvents: readonly CalendarEvent[];
  toggleSidebar: () => void;
  sidebarAvailable: boolean;
  panelOpen: boolean;
  isResizing: () => boolean;
  onOpenSearch: (request: SearchRequest) => void;
  onOpenPanel: OpenSidebarPanel;
  onClosePanel: () => void;
  openNextEvent: () => Promise<void>;
}

export function useCalendarCommands(options: CalendarCommandsOptions) {
  const {
    navigation,
    overlay,
    events,
    timelineEvents,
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
  } = options;
  const {
    installationLocked,
    vimEnabled,
    visibleHours,
    expand,
    commandLine,
    clipboard,
    cursor,
    cursorPoint,
    focus,
    selection,
    visual,
    selectedEventId,
    selectedEvent,
    mode,
    context,
    eventHints,
    eventContext,
    searchUnavailable,
  } = useCalendarCommandContext(options);
  const { selectedDate } = navigation;
  const { state, editing } = overlay;
  const { open: commandLineOpen } = commandLine;
  const dateKey = getDateKey(selectedDate);
  const application = useCalendarApplicationCommands({
    calendars,
    installationLocked,
    openShortcuts: () => onOpenPanel("settings", "keyboard"),
    openNextEvent,
  });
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
    ...createCalendarTimeCommands({
      navigation,
      cursor,
      dates: eventContext.dates,
      visibleHours,
      expand,
    }),
    ...createSearchCommands({ enabled: !searchUnavailable, openSearch }),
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
      closeCommandLine: commandLine.close,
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
      openCommandLine: commandLine.show,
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
    commandLine: commandLine.connect(createRegistryCommandLine(commands, keymap.aliases), run),
  };
}
