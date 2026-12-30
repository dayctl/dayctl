# Changelog

## Unreleased

## 0.3.1

- **Added:** Interface scale from 80% to 150% in Appearance settings, with shortcuts, commands and a configuration key.
- **Improved:** Settings pages can be browsed with the arrow keys, or `j` and `k` with the Vim keymap.
- **Improved:** Resetting the workspace layout also restores the toolbar, status bar and the other interface options.
- **Improved:** Completing a task is faster in large libraries.
- **Fixed:** Renaming a tag to the same name in a different case, including letters such as É.
- **Fixed:** `:move` and `:task due` doing nothing when a task due date was given a time; they now explain that a due date has no time.
- **Fixed:** `:tasks` not accepting the name of a list.
- **Fixed:** Task details becoming slow with deeply nested or very long Markdown notes.
- **Fixed:** Keyboard focus staying in the hidden workspace after switching between Calendar and Tasks.
- **Fixed:** Moving through tasks with the arrow keys jumping into the title after task details had been opened.
- **Fixed:** Toolbar buttons cut off in small windows.

## 0.3.0

- **Added:** Tasks workspace with Inbox, Today, Upcoming, Anytime, Someday and Completed views, lists, tags, priorities, due dates, estimates and subtasks.
- **Added:** List, Details and Planning layouts for tasks, with grouping, sorting and filters.
- **Added:** Typing `@list`, `#tag`, `!priority` or `^date` while adding a task, with suggestions.
- **Added:** Markdown notes for tasks.
- **Added:** Time blocks: drag a task into the calendar or place it with the calendar cursor, then move, resize or complete it there.
- **Added:** Task shortcuts for the Standard and Vim keymaps, task commands, and tasks in search and the command palette.
- **Added:** Vim navigation between sidebar sections, the main area and details, with the next keys shown in the status bar.
- **Added:** Task settings, and workspace settings for the startup workspace, workspace order and sidebar sections.
- **Improved:** Sidebar customization is in Workspace settings and the section menus instead of the sidebar footer.
- **Improved:** dayctl saves a copy of the database before upgrading it.
- **Fixed:** Escape not closing the command line after switching to another app and back.
- **Fixed:** The window buttons covering the toolbar title when the sidebar is on the right.

## 0.2.10

- **Added:** Optional read-only Outlook support in builds configured with a Microsoft OAuth client.
- **Added:** CalDAV support for iCloud, Nextcloud, Fastmail and Radicale.
- **Added:** Calendar subscriptions via ICS.
- **Added:** Calendar sharing, permissions and event invitations.
- **Added:** Calendar groups and drag-and-drop ordering.
- **Added:** Calendar import and export.
- **Added:** Website and Privacy Policy links in About, and a data notice before connecting Google Calendar.
- **Improved:** Calendar setup and provider icons.
- **Improved:** Calendar synchronization and account management.
- **Improved:** Accessibility and keyboard navigation.

## 0.2.9

- **Added:** Event reminders and native macOS notifications with snooze and history.
- **Added:** Support for Google Calendar reminders and CalDAV alarms.
- **Added:** Menu bar calendar with event countdowns and quick add.
- **Added:** Custom app icons in yellow, black and white.
- **Improved:** App branding and background operation.

## 0.2.8

- **Added:** Redesigned Settings in a separate macOS window with advanced options, visual previews and unified search.
- **Added:** Custom themes, system accent color, translucent sidebar, event styles and workspace layouts.
- **Added:** Live TOML configuration with import, export, custom command aliases and keybindings.
- **Added:** Expanded command palette and command line with fuzzy search, autocomplete, history and application-wide commands.
- **Added:** Natural language date navigation, including relative dates, week numbers and time expressions.
- **Added:** Configurable animations, drag sensitivity, snapping, tilt and optional haptic feedback.
- **Added:** What's new after updates.
- **Improved:** Calendar appearance, toolbar, typography and default settings.
- **Improved:** Event dragging and resizing across weeks, months and mini calendar dates.
- **Improved:** Calendar picker with account groups, calendar colors and search.
- **Improved:** Update notifications with download progress, release notes, retry and clearer error messages.
- **Fixed:** Calendar scrolling, cross-week dragging, selected date contrast and keyboard cursor positioning.

## 0.2.7

- **Improved:** Separate macOS downloads for Apple Silicon and Intel.
- **Improved:** Background patch updates with installation on quit.
- **Fixed:** Slow or stalled account disconnection.
- **Fixed:** Rendering glitches in Month view.
- **Fixed:** Unexpected date navigation when opening events.
- **Fixed:** Inconsistent calendar scrolling and snapping.

## 0.2.6

- **Added:** `:new`, `:theme`, `:sync` and argument completion in the command line.
- **Added:** Settings to hide the status bar, keyboard cursor and scheduled time.
- **Added:** Shortcut search and a conflicting-shortcuts filter in Keyboard settings.
- **Added:** Event indicators in the mini calendar and scheduled time in the calendar toolbar.
- **Added:** Sidebar sections can be reordered by dragging, hidden and reset, and the Settings panel and its navigation can be resized.
- **Added:** Synchronization state in the sidebar footer and license texts in About.
- **Improved:** Redesigned Settings pages, account management and search.
- **Improved:** One Add account button for every provider, and Month view lists a day's events from "more".
- **Improved:** Event search and the command palette are separate, each with its own shortcut.
- **Improved:** Sidebar search moved to the toolbar, and the timeline marks current and past events.
- **Improved:** The keyboard cursor starts at the current time, and Month view shows as many events as its rows fit.
- **Improved:** Redesigned light and dark appearance, event colors, calendar headers and all-day area.
- **Improved:** The animation setting can follow the system or be turned on or off.
- **Improved:** Smoother transitions across the sidebar, Settings and mini calendar.
- **Improved:** Reduced rendering overhead when switching workspace panels.

## 0.2.5

- **Added:** Standard and Vim keymaps with customizable shortcuts.
- **Added:** Calendar renaming and event moves between supported calendars.
- **Added:** Setting to move or resize a single repeating event without being asked.
- **Improved:** Google Calendar moves recover automatically when provider identity, permissions and event state can be verified.
- **Improved:** Independent changes to supported Google event fields can synchronize without a conflict when the original revision is known.
- **Improved:** Keyboard navigation, shortcut settings and confirmations.
- **Improved:** Drag-and-drop animations, short event readability and a compact choice for repeating events.
- **Fixed:** Calendar name synchronization with Google Calendar and CalDAV.
- **Fixed:** macOS application icon.

## 0.2.4

- **Added:** CalDAV accounts on macOS with calendar synchronization and support for creating, editing, rescheduling and deleting one-time and repeating events. Invitations are shown read-only.
- **Improved:** Calendar events follow the pointer smoothly when dragged between days and time slots.
- **Fixed:** Synchronization conflicts can be reviewed while an account is waiting to be reconnected.
- **Fixed:** The event editor shows one calendar icon beside the calendar selector.

## 0.2.3

- **Added:** Context menus for events and empty calendar space, opened by right-click, Control-click, Shift+F10 or long press.
- **Fixed:** Copied events are pasted into their original calendar, and saving asks for another calendar when it cannot be written to.
- **Improved:** Sidebar resizing, panel switching and calendar navigation are smoother with large event collections.
- **Improved:** The Timeline scrolls smoothly with thousands of events and keeps its scroll position and keyboard focus.
- **Fixed:** Calendar shortcuts and gestures no longer fire while the sidebar is being resized, and Escape only cancels the resize.
- **Fixed:** Calendar interactions remain available while Settings is open on desktop.
- **Added:** Built-in themes in Settings > Appearance: Dracula, Catppuccin, Nord, Gruvbox, Solarized and Tokyo Night, each with light and dark variants that follow the color mode.

## 0.2.2

- **Added:** Global animation controls.
- **Added:** Event previews on hover and keyboard focus.
- **Improved:** Overlapping event layout in calendar views.
- **Improved:** Interactive stacking of overlapping calendar events.
- **Fixed:** Editing events in writable Google calendars.
- **Fixed:** Changes to a Google event with an unresolved conflict wait for the resolution instead of overwriting Google.
- **Fixed:** Google events without a title stay untitled when edited, and titles can be cleared.
- **Fixed:** An interrupted event creation no longer appears twice or overwrites a newer change made in Google.
- **Fixed:** Google sign-in problems ask to reconnect or explain the rejected configuration.
- **Fixed:** Calendars with long, unusual or very many events synchronize, and one unreadable event no longer blocks the rest.
- **Fixed:** Accounts with failing calendars are no longer shown as fully connected.
- **Added:** Repeating events in Google calendars can be created, and edited or deleted for one or all events.
- **Added:** The repeat rule of a Google series can be changed for all events, and existing Google events can be made to repeat.
- **Added:** Supported Google series changes made offline are shown before they are sent, including in Search and the Timeline, with their synchronization state.
- **Added:** Single occurrences of a Google series that has not been sent yet can be edited or deleted.
- **Added:** Accounts report failed and partly applied changes, and Sync now tries them again.
- **Fixed:** A second copy of the app no longer opens the same data.
- **Improved:** Edits to Google events change only the edited properties.
- **Fixed:** Google Calendar conflict resolution preserves queued recurrence changes and refuses unsafe series operations.
- **Improved:** Changes to this and following Google Calendar events are temporarily unavailable while concurrent exception changes cannot be protected safely.

## 0.2.1

- **Improved:** Redesigned settings with integrated keyboard shortcuts.
- **Added:** Interface font selection.
- **Added:** Launch at login and optional session and window restoration.
- **Added:** Additional date formats.
- **Fixed:** Keyboard shortcut conflicts in settings.

## 0.2.0

- **Added:** Recurring event occurrences appear in every calendar view and the Timeline with a repeat icon, and open details.
- **Added:** Recurring events can be created in the event editor for local calendars, with daily, weekly, monthly and yearly repeats, custom intervals and end conditions, and readable repeat descriptions in event details.
- **Added:** Recurring events can be edited, moved, resized or deleted for one event, this and following events, or all events, with a scope selector that keeps your changes when cancelled.
- **Added:** Sidebar navigation tooltips with keyboard shortcuts and a shortcut to open the Calendar panel.
- **Improved:** The calendar grid loads events by visible period.
- **Improved:** Calendar synchronization preserves queued changes across provider schema upgrades.
- **Fixed:** Calendar synchronization recovers databases with an incomplete provider schema without losing accounts, events or queued changes.
- **Fixed:** Calendar month headings and keyboard navigation after continuous scrolling.

## 0.1.10

- **Improved:** Reproducible CI preflight and release build validation.
- **Added:** Continuous horizontal calendar navigation with optional period snapping.
- **Added:** Configurable time-grid or semantic pinch zoom and ISO week-number display.
- **Added:** Swipe and wheel month navigation in mini calendars.
- **Added:** Vim-style keyboard hints for selecting visible calendar events.
- **Improved:** Contextual calendar shortcuts, event focus navigation, and event editor and delete confirmation keyboard shortcuts.
- **Improved:** Continuous multi-day and all-day event bars, viewport tracking, and responsive timed events.

## 0.1.9

- **Added:** MIT license and bundled third-party license notices.
- **Added:** Homebrew distribution and automated cask updates.
- **Added:** Automated dependency license checks.
- **Improved:** Application branding and platform icons.
- **Improved:** Release artifact validation and build reproducibility.
- **Improved:** Project and development documentation.

## 0.1.8

- **Added:** Global search for calendar events and application commands.
- **Added:** Command palette with Cmd+K and Ctrl+K shortcuts, keyboard navigation, and toolbar access.
- **Added:** Search across all local and synchronized calendars, including hidden calendars.
- **Improved:** Focus management and keyboard isolation when switching between application surfaces.

## 0.1.7

- **Added:** Vim navigation and command-line editing for events, including all-day toggling and `:w`, `:q`, `:wq`, and `:q!` commands.
- **Added:** Searchable keyboard shortcuts with contextual status bar hints.
- **Improved:** Keyboard-accessible date and time entry, grouped calendar selection, and event editor focus behavior.
- **Improved:** macOS window layout with an integrated title bar and resizable, collapsible sidebar.
- **Fixed:** Calendar selection persistence when creating all-day events.

## 0.1.6

- **Added:** Google Calendar integration with automatic two-way synchronization.
- **Added:** Multiple Google accounts with account management in Settings.
- **Added:** Calendar management with custom colors, visibility controls, and default calendar selection.
- **Added:** Conflict review and resolution for Google Calendar events.
- **Improved:** Calendar sidebar with collapsible account groups.
- **Improved:** Event colors, editing previews, and time selection.
- **Improved:** Calendar view persistence across application restarts.

## 0.1.5

- **Added:** Automatic patch updates on macOS, with approval for minor and major updates.
- **Added:** Configurable date formats, with DD.MM.YYYY as the default.
- **Added:** In-app changelog and release notes for updates.

## 0.1.4

- **Added:** Persistent settings for appearance, calendar, and keyboard behavior.
- **Added:** Native application menu and keyboard shortcuts, including Vim navigation and command line.
- **Added:** Resizable sidebar and configurable visible calendar hours.
- **Improved:** Event editing and popover positioning.

## 0.1.2

- **Added:** Local SQLite event storage.
- **Added:** Multi-day event creation, editing, and rescheduling.
- **Improved:** Calendar layout for iPad landscape.

## 0.1.1

- **Added:** Calendar views and event creation, editing, and deletion.
