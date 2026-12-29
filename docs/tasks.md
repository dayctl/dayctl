# Tasks

Tasks are local records in the same database as calendars. They belong to no account, never enter the outbox and are never sent to a provider. This document describes their rules; [Keyboard shortcuts](keyboard-shortcuts.md#tasks) lists the bindings and [Configuration](configuration.md) the settings.

## Workspaces

`WorkspaceScreen` owns one shell: sidebar, toolbar, status bar, dialogs, search and command line. Calendar and Tasks are panes inside it. Both panes stay mounted once opened. The inactive one is moved out of the window, stops rendering, is hidden from assistive technology and is skipped by Tab, so date, view, scroll position and selection survive a switch. Only the active workspace receives keys. `crossWorkspaceCommands.ts` lists the commands of the other workspace that remain available; running one opens its workspace, except quick capture and creating a list.

## Regions

Each sidebar section, the main pane and the details panel is a region. `regions.ts` finds them by `data-region` and moves focus between them; `regionBindings.ts` holds the shortcuts that lead to one. Inside a region the rows with `data-region-item` are one tab stop, the keys bound to the task list move through them, Enter activates a row and Escape returns to the main pane. A section that is hidden or collapsed is opened first. After a typed prefix the status bar lists the keys that can follow, read from the active bindings by `keyContinuations.ts`.

## Records

| Record     | Content                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| Task       | title, Markdown notes, priority, due date, scheduled date, Someday, estimate, tags, position, completion time |
| Subtask    | a task with a parent; one level, with a title and notes only                                                  |
| List       | name, color, icon and position                                                                                |
| Time block | start and end of planned work on one task; a task can have several                                            |

A due date and a scheduled date are calendar dates and do not move with the time zone. A time block is an absolute range and does.

## Views

| View      | Open tasks it shows                                   |
| --------- | ----------------------------------------------------- |
| Inbox     | no list, no plan and not Someday                      |
| Today     | planned for today or earlier, or due today or earlier |
| Upcoming  | planned or due after today, and not in Today          |
| Anytime   | not in Inbox, not Someday and not planned for later   |
| Someday   | set aside                                             |
| Completed | completed tasks, newest first, loaded in pages        |

The plan of a task is its nearest scheduled date or time block from today on, otherwise the latest past one. Today has three groups: overdue tasks that have no time block today, tasks with a time block today in the order of their start, and the rest. Upcoming has a group for each day; its heading opens that day in the calendar. These groups are the Schedule grouping; a view can also be grouped by list or priority, or not at all. Every open task appears in at least one of the first five views; a list or tag shows all its open tasks. A completed task stays in place until the view changes, so a mistake is easy to reverse.

## Layouts

`tasks.layout` chooses what stands next to the list. List shows it alone, Details keeps the details panel open and Planning shows the selected day with the calendar's own Timeline and event data. The choice, the width of the column and the width of the panel are preferences.

## Properties in text

The line that adds a task and the filter share `taskTokens.ts`. `@` names a list, `#` a tag, `!` a priority and `^` a date. A word becomes a property only when it is chosen from the suggestions, or matches a value exactly and is followed by a space; it then leaves the text and can be removed. Everything else stays in the title as typed. Suggestions are the `SuggestionList` of the design system.

## Changes

Every change is one `TaskChange` with the tasks, lists and blocks to write and remove. `change_tasks` validates and applies it in one transaction. `taskStore.ts` shows a change at once, saves changes in order and keeps the inverse of each for undo. When a save fails, that change and the ones made after it are taken back and offered for another try. Quitting waits for pending saves.

- Completing a task completes its open subtasks. Reopening it reopens only those (`completed_with_parent`).
- Completing a task, or moving it to Someday, removes its future time blocks. Past and current blocks stay. A notice says so and offers undo, which restores the task and its blocks together.
- Deleting one task is immediate and can be undone. Deleting several tasks or a task with subtasks asks first.
- Deleting a list keeps its tasks.

Rust and TypeScript share the validation cases in `taskValidation.fixtures.json`.

## Notes

`TaskMarkdown` renders the syntax tree of `mdast-util-from-markdown` as React elements. HTML is shown as text and images as links; nothing is loaded. Notes that would take long to parse are shown as plain text: nesting deeper than 50 levels, more than 2,000 lines, or a paragraph with more than 2,000 emphasis or link characters. `taskMarkdownLimits.ts` holds the limits. Only `https` links open, through `open_task_link`, which checks that the link is in the notes of that task.

## In the calendar

`getTaskCalendarItems` turns time blocks and due dates into calendar items with IDs of the form `task-block:<id>` and `task-due:<id>`. They share the layout, drag, resize, snapping and selection of events. They are added after the event data is read, so search, the Timeline, counts, export, reminders and synchronization do not see them. `assertSingleEventId` refuses such an ID in every event operation, and moves are sent to the task store by `useCalendarReschedule`.

A block has a check ring, an outline and a lighter fill than an event. A due date is a flag and a title without a fill. It has no time, so moving one to a clock time is refused with an explanation. Removing one from the calendar removes the block or the due date, not the task.

### Placing with the cursor

`task.plan` starts placing a task: it opens the calendar and shows the task at the cursor as a preview. The cursor keys move it, `task.lengthen` and `task.shorten` change its length in steps of 15 minutes, a visual selection sets both ends, Enter places it and Escape gives up and returns to the workspace it started in. In Month view it plans the day without a time. On a time block the same command moves that block. `useTaskPlan` holds the task being placed and `useCalendarPlanning` replaces the calendar commands that would conflict. Nothing is saved before Enter.

### Tasks in the sidebar

The Tasks section lists open tasks without a current or future time block, from a view or list of choice. It is one tab stop. `useSidebarTaskKeys` moves through it with the keys bound to the task list, so custom bindings apply; the completing key completes a task and the scheduling key starts placing it.

## Size

The task list mounts rows in chunks of 50 near the viewport, and the chunk of the current row. `tests/performance/tasks-performance.pw.ts` measures 5,000 open tasks with 8,000 time blocks ([benchmarks](development.md#benchmarks)).
