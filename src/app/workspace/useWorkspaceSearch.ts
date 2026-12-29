import { useCallback, useEffect } from "react";

import { describeFoundTask, searchTasks } from "../../features/tasks/utils/searchTasks";
import { useApplicationCommands } from "../commands/useApplicationCommands";
import { usePreferences } from "../preferences/PreferencesProvider";
import { useGlobalSearch } from "../search/hooks/useGlobalSearch";
import type { CalendarScreenState } from "../../features/calendar/hooks/useCalendarScreenState";
import { getEventStart } from "../../features/events/utils/eventRange";
import { formatSearchEventDate } from "../../features/calendar/utils/formatSearchEventDate";
import type { WorkspaceCommands } from "./useWorkspaceCommands";
import type { WorkspaceShell } from "./useWorkspaceShell";

export function useWorkspaceSearch(
  shell: WorkspaceShell,
  { commands, keymap, run, searchBlocked }: WorkspaceCommands,
  { actions, library, calendars, tasks }: CalendarScreenState,
) {
  const { dateFormat, timeFormat } = usePreferences().preferences;
  const { sidebar, searchRequest, setSearchRequest } = shell;
  const dispatch = useApplicationCommands(run, (id) => {
    const dismissed =
      id === "settings.open" && sidebar.panel === "settings" && !sidebar.layout.collapsed;

    if (dismissed) sidebar.closePanel();

    return dismissed;
  });

  const { index, store } = tasks;
  const findTasks = useCallback(
    (query: string, limit: number) =>
      searchTasks(index, query, limit).map(({ task, score }) => ({
        score,
        result: {
          kind: "task" as const,
          id: task.id,
          title: task.title,
          subtitle: describeFoundTask(index, task),
          completed: task.completedAt !== null,
          color: index.data.lists.get(task.listId ?? "")?.color,
        },
      })),
    [index],
  );

  if (searchBlocked && searchRequest) setSearchRequest(null);

  const search = useGlobalSearch({
    shortcuts: keymap.shortcuts,
    aliases: keymap.aliases,
    request: searchRequest,
    onRequestChange: setSearchRequest,
    events: library.events,
    calendars: calendars.calendars,
    commands,
    blocked: searchBlocked,
    formatEventDate: (event) => formatSearchEventDate(event, dateFormat, timeFormat),
    searchTasks: findTasks,
    onSelectTask: tasks.reveal,
    onSelectEvent: (event) => {
      shell.openWorkspace("calendar");
      actions.showEvent(event, getEventStart(event));
    },
    onExecuteCommand: (id, argument) => dispatch(id, undefined, argument),
  });

  const completedQuery = search.open && !search.step ? search.query.trim() : "";

  useEffect(() => {
    if (completedQuery.length < 2) return;
    const timer = setTimeout(() => void store.searchCompleted(completedQuery), 200);

    return () => clearTimeout(timer);
  }, [store, completedQuery]);

  return {
    ...search,
    loading: library.loading || calendars.loading,
    error: library.error ?? calendars.error,
  };
}
