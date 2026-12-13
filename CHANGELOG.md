# Changelog

## Unreleased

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
