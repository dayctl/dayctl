import type { CommandRegistry } from "../../../app/commands/command.types";
import type { WorkspaceKeyboard } from "../../../app/workspace/workspace.types";
import { getTimePointOffset } from "../utils/calendarSelection";
import { createCalendarTimeCommands } from "../utils/calendarTimeCommands";
import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import { pasteEventDraft } from "../../events/utils/eventClipboard";
import { createEscapeCommand, createSelectionCommands } from "../utils/calendarInterfaceCommands";
import { createTaskItemCommands, createTaskPlaceCommand } from "../utils/calendarTaskCommands";
import { createEventCommands } from "../utils/calendarEventCommands";
import { useCalendarTargetCommands } from "./useCalendarTargetCommands";
import { useCalendarPlanning } from "./useCalendarPlanning";
import { useCalendarCommandContext } from "./useCalendarCommandContext";
import type { CalendarCommandContextOptions } from "./useCalendarCommandContext";

import type { CalendarEvent } from "../../events/event.types";

interface CalendarCommandsOptions extends CalendarCommandContextOptions {
  timelineEvents: readonly CalendarEvent[];
  panelOpen: boolean;
}

export function useCalendarCommands(options: CalendarCommandsOptions) {
  const {
    navigation,
    overlay,
    events,
    timelineEvents,
    reschedule,
    manipulating,
    panelOpen,
    workspaceBlocked,
    searchOpen,
    tasks,
    shell: { sidebar, commandLine, installationLocked, run },
  } = options;
  const {
    vimEnabled,
    taskBlockDuration,
    visibleHours,
    expand,
    clipboard,
    interaction,
    selectedEventId,
    selectedEvent,
    mode,
    context,
    eventHints,
    eventContext,
    searchUnavailable,
  } = useCalendarCommandContext(options);
  const { cursor, cursorPoint, focus, selection, visual } = interaction;
  const { selectedDate } = navigation;
  const { state, editing } = overlay;
  const { open: commandLineOpen } = commandLine;
  const dateKey = getDateKey(selectedDate);

  const pastedDraft = clipboard.item
    ? pasteEventDraft(clipboard.item, dateKey, cursor.minute)
    : null;
  const sidebarBusy = manipulating || Boolean(reschedule.scopePrompt);

  const targetCommands = useCalendarTargetCommands({
    blocked: () =>
      installationLocked ||
      editing ||
      manipulating ||
      Boolean(reschedule.scopePrompt) ||
      workspaceBlocked ||
      searchOpen ||
      commandLineOpen ||
      sidebar.isResizing() ||
      state.mode !== "closed",
    events,
    timelineEvents,
    clipboardItem: clipboard.item,
    context: eventContext,
    navigation,
    cancelEventHints: eventHints.cancel,
    tasks,
    onPlaceTask: (at) => {
      if (at !== undefined) cursor.setMinute(at);
      run("task.place");
    },
  });
  const planning = useCalendarPlanning({
    tasks,
    navigation,
    interaction,
    shell: options.shell,
  });
  function getPlace() {
    if (selection?.kind !== "timed") {
      return { date: selectedDate, minute: cursor.minute, duration: null };
    }
    const { start, end } = selection;

    return {
      date: calendarDateToLocalDate(start.date),
      minute: start.minute,
      duration: getTimePointOffset(start, end),
    };
  }
  const commands: CommandRegistry = {
    ...navigation.commands,
    ...cursor.commands,
    ...createCalendarTimeCommands({
      navigation,
      cursor,
      dates: eventContext.dates,
      visibleHours,
      expand,
    }),
    ...createEventCommands({
      ...eventContext,
      selectedEvent,
      selectedDate,
      minute: cursor.minute,
      pastedDraft,
      busy: editing || manipulating,
    }),
    ...createTaskItemCommands(selectedEvent, tasks, !editing && !manipulating),
    ...createTaskPlaceCommand({
      tasks,
      ...getPlace(),
      defaultDuration: taskBlockDuration,
      busy: editing || manipulating,
      run,
      after: visual.clear,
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
      closePanel: sidebar.closePanel,
    }),
    ...createSelectionCommands({
      visual,
      cursorPoint,
      selection,
      overlay,
      dateKey,
      busy: editing || manipulating,
    }),
    ...planning.commands,
  };
  const workspace: WorkspaceKeyboard = {
    commands,
    context,
    mode,
    pending:
      context === "eventEditor"
        ? vimEnabled
          ? overlay.editorKeyboard.sequence.pending
          : ""
        : undefined,
    enabled: !editing && !manipulating,
    busy: editing || manipulating,
    panelsLocked: editing || sidebarBusy,
    searchUnavailable,
    activity: planning.activity,
    interceptKeyDown: eventHints.handleKeyDown,
    beforeRun: (id) => {
      if (!eventHints.active) return true;
      eventHints.cancel();
      return id !== "event.escape";
    },
  };

  return {
    workspace,
    ...targetCommands,
    planning,
    run,
    context,
    mode,
    selection,
    selectedEventId,
    eventFocusScope: focus.scope,
    eventActionsWritable: commands["event.edit"]?.enabled !== false,
    eventHints,
    cursorMinute: cursor.minute,
    setCursorMinute: cursor.setMinute,
    selectEvent: focus.select,
  };
}
