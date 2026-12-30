# Frontend

dayctl uses React and TypeScript for its interface. Feature controllers manage application state and interactions, while repository interfaces provide access to native or in-memory storage.

See [Architecture](architecture.md) and [Design system](design-system.md).

## Structure

```text
src/
├── app/
├── design-system/
├── features/
│   ├── accounts/
│   ├── application-info/
│   ├── calendar/
│   ├── calendars/
│   ├── events/
│   ├── settings/
│   └── tasks/
├── platform/
│   └── tauri/
└── shared/
```

| Directory        | Responsibility                                                   |
| ---------------- | ---------------------------------------------------------------- |
| `app`            | Application composition, keyboard, commands, preferences, search |
| `design-system`  | Components, design tokens, global styles                         |
| `features`       | Feature components, controllers, hooks, and domain types         |
| `platform/tauri` | Native commands and event subscriptions                          |
| `shared`         | Date utilities, formatters, and shared hooks                     |

### Dependencies

- `app` composes features.
- Features use `design-system` and `shared`.
- `design-system` depends only on itself and `shared`.
- `shared` remains independent of application and feature modules.
- Features communicate through explicit contracts.

ESLint enforces the design system and shared module boundaries. Avoid circular imports.

### Naming

| File      | Convention          |
| --------- | ------------------- |
| Component | `ComponentName.tsx` |
| Hook      | `useFeature.ts`     |
| Utility   | `utilityName.ts`    |
| Test      | `source.test.ts(x)` |
| Styles    | `ComponentName.css` |

Component folders use the name of their primary component. Related child components use the parent name as a prefix.

## State management

`WorkspaceScreen` holds one shell for the Calendar and Tasks [workspaces](tasks.md#workspaces) and composes the calendar controllers through `useCalendarScreenState` and the task controller through `useTasksController`. Individual hooks own navigation, event data, selection, gestures, and editor state.

`usePaneFocus` remembers the focused control of each workspace and restores it when that workspace is shown again. Focus never stays in the hidden one.

| Controller                | Responsibility                                  |
| ------------------------- | ----------------------------------------------- |
| `PreferencesProvider`     | Application preferences                         |
| `useCalendarNavigation`   | Selected date, anchor, calendar view            |
| `useCalendarEvents`       | Event loading and mutations                     |
| `useEventRanges`          | Range cache and invalidation                    |
| `useEventLibrary`         | Ordinary event collection                       |
| `useEventOverlay`         | Editor, details, and delete confirmation        |
| `useSidebarLayout`        | Sidebar layout and panel navigation             |
| `useCalendarCommands`     | Calendar command registry                       |
| `useCalendarGestures`     | Pointer interaction ownership                   |
| `useCalendarManipulation` | Move, resize, and creation previews             |
| `useEventReschedule`      | Rescheduling, persistence, and undo             |
| `useEventEditor`          | Form values, validation, and submission         |
| `ReminderProvider`        | Reminder alerts, history and their actions      |
| `useWorkspaceShell`       | Active workspace, sidebar, search, command line |
| `useTasksController`      | Task view, selection, editing and changes       |
| `useCalendarPlanning`     | Placing a task with the calendar cursor         |
| `useCalendarEventTarget`  | Events opened from outside the window           |

Derived state stays with the controller that owns its source. Avoid maintaining independent copies of selected dates, event ranges, and editor values.

## Event data

Calendar views load events through bounded date-range queries. Search, Timeline, and calendar deletion counts use the full ordinary event library.

### Range cache

`useEventRanges` caches events by calendar month and viewer time zone.

- The cache retains up to 36 months using least-recently-used eviction.
- Requests combine consecutive missing months into ranges of up to 12 months.
- Adjacent months are prefetched after the visible range becomes available.
- Stale data remains visible during refresh.
- Responses that precede an invalidation or mutation are discarded.
- Changing calendar visibility filters existing data without fetching it again.

Native change notifications invalidate cached ranges and refresh the event library.

### Recurring events

Rust owns recurrence expansion. The frontend displays occurrences using the same event components as ordinary events.

An occurrence uses the identity `<seriesId>/<originalStart>` and carries its series metadata, revision, and original position. Its effective schedule determines where it appears.

Timeline recurrence loading starts with a 92-day window. Additional windows extend the range up to 732 days from the selected date.

Recurring mutations require an explicit scope supported by the selected provider. The frontend must not send occurrence identifiers to ordinary event mutation commands.

Every successful recurring mutation invalidates the range cache. The application preserves revision checks and requires explicit confirmation before removing orphaned exceptions.

See [Recurrence](recurrence.md) and [Calendar providers](calendar-providers.md).

### Permissions

`CalendarEvent.readOnly` combines native event restrictions with calendar permissions.

Read-only events cannot enter the editor or participate in move and resize operations. Delete availability also depends on the calendar's write permissions.

Apply the same restrictions to pointer actions, keyboard commands, search results, and editor controls.

## Event editor

`useEventOverlay` controls a shared editor and details surface.

| Layout  | Surface                 |
| ------- | ----------------------- |
| Desktop | Non-modal Radix Popover |
| Compact | Modal Radix Dialog      |

Both surfaces render `EventEditor` and `EventDetails`. The surface is chosen when it opens and does not change while the window is resized, so it never covers a dialog opened after it.

Overlay anchors use event identity and date rather than persistent DOM references. Anchor lookup stays within the visible pager page or Timeline.

`EventEditorProvider` owns draft values. The calendar derives its draft preview from those values, so the preview and editor cannot disagree.

### Saving and dismissal

- Persist an event only after an explicit save.
- Keep form values and validation errors when a save fails.
- Prevent repeated writes and dismissal while a native operation is pending.
- Preserve the draft when an occurrence scope selection is cancelled.
- Restore focus after closing the editor or a nested control.
- Require confirmation before deleting a stored event.

Reminders travel beside the event: `getReminderChange` returns nothing when they did not change, so moving or resizing an event never touches them. A new event switches between the timed and all-day defaults with its All day setting until its reminders are edited.

The editor validates manual date and time input before submitting or switching to an all-day event.

### Editor commands

| Command          | Behavior                      |
| ---------------- | ----------------------------- |
| `:w`             | Save and keep the editor open |
| `:wq`            | Save and close                |
| `:q`             | Close an unchanged draft      |
| `:q!`            | Discard unsaved changes       |
| `Cmd/Ctrl+Enter` | Save through the form         |

After the first successful `:w`, subsequent ordinary saves update the returned event ID. A newly created recurring series remains read-only in the current editor session to prevent duplicate creation.

Recurring edits retain the latest revision returned by the native layer.

## Calendar interactions

### Event layout

`layoutDayEvents` groups overlapping timed events and calculates their columns and spans. Event cards overlap horizontally while keeping a leading portion of each card accessible.

Selection, keyboard focus, touch resize mode, and mouse hover can change stacking order without changing event geometry.

`useEventStackHover` resolves pointer ownership from the default layout to prevent hover changes from moving the pointer target.

Event previews use one shared provider and close during editing, manipulation, keyboard hints, and calendar navigation.

### Month view layout

A month page renders exactly as many weeks as the month's grid needs (5 or 6), from `getMonthGridDays`, not a fixed six. The page's `--month-week-count` custom property is set from the actual rendered week count so the CSS grid always allocates one explicit row per week.

`useMonthLaneCapacity` measures the real height of a week row and of the "+N more" control (always mounted, invisible when there is nothing hidden) through a `ResizeObserver`, and derives how many event lanes fit. Capacity never comes from a hardcoded pixel assumption.

Navigation keeps `selectedDate` and `anchorDate` distinct: `selectedDate` is whatever event or day the user last interacted with; `anchorDate` is the navigated-to period. Selecting a day or event that is already visible in the current grid (including an adjacent month's day shown at the edges) moves `selectedDate` only — the visible period, and `anchorDate`, stay put. `anchorDate` only moves when the target falls outside the actually rendered grid.

### Paging

`CalendarPager` renders previous, current, and next periods. Only the current page accepts interaction; neighbouring pages remain inert and hidden from assistive technology.

While an event is dragged, holding it at the left or right edge of the calendar moves the calendar. Day columns step one day at a time after 350 ms and then every 320 ms, so an event can be dropped on any day; Month and views with "Snap to period" on move a whole page every 700 ms. The left edge includes the hour labels and the start of the first day. The preview is recalculated on every frame of the slide, and the incoming page accepts drops from its first frame. Releasing during a slide drops on the day shown at that moment, then the slide finishes. A pointer over the scrollbar counts as being over the last day. A pointer that leaves the calendar over the sidebar does not move it.

Pointer movement updates transforms directly. The controller commits the selected period after the transition and applies reduced-motion preferences.

The "Snap to period" preference governs where a pointer or wheel release settles. With it on, the pager settles on a page edge. With it off, Day, Week and custom views keep the distance travelled and settle on the nearest whole day, so no day stays partly visible and the header, the all-day row and the time grid share one offset. Month keeps the exact offset. A new gesture interrupts the settling motion at once. The offset follows the page width when the window is resized, and changing the first day of the week returns to an aligned page. `calendarWheelPaging` reads the snap decision through a `getSnap()` callback evaluated at release time, not a value captured when the gesture listener was attached, so a view switch or a live preference change takes effect on the very next release.

`CalendarPager` tracks each page's visibility (for `inert`/`aria-hidden` and `data-pager-visible`) from both an `IntersectionObserver` and a `transitionend` listener on the track. The observer alone is not reliable for compositor-only `transform` animations in WebKit, which can skip the final callback right as a swipe settles and leave a neighbouring page marked visible indefinitely; the `transitionend` listener forces one more geometry-based recheck when the settling transition actually finishes.

### Gestures

`useCalendarGestures` coordinates pointer input.

| Input                               | Action                          |
| ----------------------------------- | ------------------------------- |
| Tap                                 | Event details or slot selection |
| Double click                        | Event editor                    |
| Mouse drag                          | Move, resize, or create         |
| Long press                          | Event actions                   |
| Long press and movement             | Move or create                  |
| Horizontal touch movement           | Period navigation               |
| Vertical touch movement             | Native scrolling                |
| Second finger, Escape, cancellation | Cancel gesture                  |

Window blur, resize, and document visibility changes also cancel active gestures. On macOS a Control-click never starts a drag.

### Context menus

Right-click, Control-click, Shift+F10, the Menu key, and a touch long press on an event open one shared menu. `useCalendarContextMenu` listens once on the document and resolves the target from the element's data attributes. Text fields and other surfaces keep the native menu.

| Target     | Actions                                              |
| ---------- | ---------------------------------------------------- |
| Event      | Open, Edit, Copy, Delete (Resize after a long press) |
| Empty area | New event, Paste event                               |

A time column uses the clicked, snapped time. A month cell uses 09:00, and the all-day row creates an all-day event. A multi-day bar resolves to the clicked date. An empty time column has no keyboard invocation.

In Vim mode the menu shows single-key shortcuts and runs them against its own target while it is open.

A copy keeps the calendar, title, description, location, duration and all-day status, and no identity or synchronization data. The menu and Vim commands share this clipboard. When the calendar is missing or not writable, the editor keeps the draft and refuses to create it until a writable calendar is chosen; the repository still authorizes every write.

Actions run through `getTargetActions` and `runTarget`, which look the event up again and recheck availability before executing. The menu does not open during editing, manipulation, a pending recurrence scope, installation, search, the command line, sidebar resizing, or with an open event overlay, and it closes when availability, the view, or the period changes.

### Manipulation

Move, resize, and creation share one preview lifecycle.

1. Capture the source event and pointer offset.
2. Calculate a preview using the current drop target.
3. Recalculate the final result on release.
4. Save once if the result is valid and changed.

Timed manipulation snaps to `events.snap_interval`, 15 minutes by default. Timed moves keep the duration in elapsed time and the local time of the destination day, including across a daylight saving change. An event cannot be dragged again while its previous move is being saved. Invalid, stale, unchanged, or cancelled gestures write nothing.

A day in the mini calendar is a drop target. It moves the event to that date and keeps its local time and duration. The dragged event stays available while the calendar loads other periods, so a long drag does not depend on the range it started in.

`events.drag_sensitivity` scales the distance the pointer travels before a press becomes a drag. With `events.long_press_drag` on, a mouse press on an event has to rest for 300 ms before it can be moved; a click still opens the event at once. Touch input always uses a long press.

The pointer handler moves the drag overlay, or sets `--follow` on the resized block, directly on the element. React renders only when the snapped position changes, and only the day columns that contain the preview receive it. `calendarDragOverlay` clones the rendered event for the overlay, so the copy looks the same in every view. After a drop the new event stays hidden while the overlay settles on it; after a cancel the overlay returns to the source. Scrolling near an edge is based on elapsed time, so its speed does not depend on the refresh rate.

`CalendarEventTransitions` animates events that appear or disappear within the same range. Loading another range, or a change of more than seven events, is not animated. `useCalendarPageMotion` slides the page in the direction of toolbar and keyboard navigation and fades it when the view changes; swipes already move the page.

With `events.drag_haptics` on, crossing an hour or a day and completing a drop ask `tauriHaptics` for feedback. The adapter allows one request every 50 ms and does nothing outside macOS. macOS performs it only on a Force Touch trackpad while a finger rests on it.

Dropping or resizing a repeating event holds it at the proposed position and opens a popover beside it to choose the scope; choosing applies it, `Escape` or clicking outside restores the event. The **Repeating events** calendar setting can apply such drags to the single event without asking. Editing and deleting a series keep their own confirmation.

A failed save restores the stored event. Ordinary rescheduling supports one guarded undo operation; recurring changes do not.

Dragging to create opens an unsaved editor draft. Moving or resizing an occurrence opens a scope selector before writing.

### Date ranges

`calendarSelection.ts` defines timed and all-day selections. Both use exclusive end values.

Multi-day selections split into visible segments while preserving their original boundaries. Resize handles appear only on the first and last segments.

Moving a timed event preserves elapsed duration and its wall-clock grab offset. Nonexistent or ambiguous local times caused by daylight saving transitions are rejected.

Edge paging supports dragging across calendar periods. It uses the same pager controller and requires native device verification.

## Keyboard

The keyboard system separates input resolution from calendar behavior.

| Module                | Responsibility                                   |
| --------------------- | ------------------------------------------------ |
| `keyboardEngine.ts`   | Resolve sequences, modes, counts, and key repeat |
| `keymap.ts`           | Command registry, profiles, overrides, conflicts |
| `keymapDefaults.ts`   | Default Standard and Vim sequences per command   |
| `keybindings.ts`      | Binding definitions and command metadata         |
| `useKeyboard.ts`      | Keyboard listener and command dispatch           |
| `useCalendarCommands` | Calendar command composition                     |

`resolveKey` is a pure function. Commands execute directly through registered handlers.

Shortcut hints and reference documentation derive from the binding registry.

### Profiles and customization

Vim is the default profile. The Keymap selector in Settings > Keyboard (stored as `vimEnabled`) picks Standard or Vim; it is the only profile state. Both read one registry. User overrides live in the `keymap` preference as `{ standard?: { [command]: string[] }, vim?: { ... } }`. A missing command uses its default and an empty array disables it. Unknown commands and invalid sequences are dropped when preferences load.

Standard bindings that have no modifier only run when focus is on the calendar workspace. F6 and Shift+F6 cycle the sidebar, toolbar, and workspace regions.

Settings > Keyboard edits the active keymap and records shortcuts without running them; each profile keeps its own overrides. Settings search matches the effective shortcuts of both profiles and asks before switching to a result from the inactive keymap, across pages. Keybinding rows use one roving tab stop: Up/Down/Home/End move between rows and group headings, Left/Right collapse groups or move between a row's shortcuts, Enter edits, Delete removes. A search field narrows rows by action or key, the Filter menu limits rows to customized, unassigned or conflicting, and the options menu resets the keymap after confirmation. Arrow keys move through the Settings sections, `/` focuses Settings search and Escape closes the innermost interaction.

Reserved sequences (`Mod+Q`, `Mod+H`, `Mod+M`, and `Mod+W`) cannot be assigned.

Fixed bindings are intentional and not editable: event editor Tab, Shift+Tab, Escape and Command/Ctrl+Enter, the command line keys, the Settings search `/`, event-hint letters, native text-field editing, and control type-ahead such as menus and selects.

### Primary action confirmation

Command+Enter (Control+Enter elsewhere) confirms the active surface through `design-system/components/primaryAction.tsx`. A button marks itself with the `primary` prop of `Button`, which sets `data-primary` and shows the `⌘ ↵` hint when shortcut hints are on. `Dialog` and the event editor call `handlePrimaryAction`, which clicks the surface's enabled, non-busy primary button, so validation, permission and pending guards are the button's own. The innermost dialog owns the chord and it never reaches calendar or window listeners. Key repeat and IME composition are ignored, plain Enter keeps each control's behavior, and the Delete and Disconnect confirmations accept it only inside their confirmation step. Sync conflict choices and shortcut conflict choices are never confirmed by the chord alone.

### Modes

| Mode        | Purpose                 |
| ----------- | ----------------------- |
| Normal      | Navigation and commands |
| Visual      | Timed range selection   |
| Visual Line | Whole-day selection     |
| Insert      | Event editing           |
| Command     | Command-line input      |

Calendar bindings ignore editable fields, IME composition, isolated dialogs, and incompatible modifier keys.

Pointer manipulation suspends calendar bindings. Disabling Vim mode clears pending keyboard state and selections.

### Sequences and counts

Multi-key sequences expire after 1,000 ms and reset on Escape, focus changes, or mode changes.

Counts range from 1 to 999 and apply only to countable motions. Unsupported counted commands cancel without executing. Counts never repeat writes.

Key repeat applies only to bindings explicitly marked as repeatable.

### Cursor and selection

The calendar cursor combines the selected date with a minute of day. Motions update that cursor without maintaining a second date.

Visual selections use the same range model as pointer selections.

Event focus has its own scope. Tab and Shift+Tab navigate events only while that scope is active.

The event clipboard stays in memory. Pasting creates a new unsaved draft and never reuses a stored event identity.

### Application shortcuts

Application shortcuts work independently of Vim mode. Keyboard accelerators and native menu actions use the same command dispatcher.

A deduplication window prevents a native menu accelerator and its corresponding WebView keyboard event from executing the same command twice.

Future custom bindings must reference registered commands and pass mode-aware conflict validation.

## Search and command palette

`app/search` serves two modes of one dialog: search in events and tasks (toolbar, `Mod+Shift+F`, Vim `/`) and the command palette (`Mod+K`). A user binding that claims one of these keys takes precedence over the default. Both read the existing event library, the loaded tasks and the command registry. Typing triggers one local query, for completed tasks that are not loaded yet, after a short pause. There are no network requests.

Hidden and read-only event calendars remain searchable. Removed calendars and free/busy-only calendars do not.

The empty palette lists actions for the selected event or task, then frequently used commands. A command that needs an argument opens a second list in place; Backspace on an empty field or Escape returns to the first. Unavailable commands appear only while searching, after the available ones, with the reason. `>`, `@` and `#` limit results to commands, calendars and settings.

Before executing a result, search revalidates the current event, calendar, or command.

Search suspends calendar keyboard handling while open and restores focus on dismissal. It does not open while the event editor or another dialog is open, so an unsaved event stays as it is.

## Command line

`app/commands/commandCatalog.ts` joins the definitions in `app/commands/catalog/`, which hold every command once: a stable ID, label, category, command line names, search keywords and the kind of argument it takes. Features supply the matching `Command` with its availability, options and execution in a `CommandRegistry`. The palette, command line, keymaps, native menu, toolbar and aliases all run a command through `useCalendarCommandDispatch`, which checks availability and opens the palette on the argument when a required one is missing. A new command needs a catalog entry and a registry entry; the palette and command line do not change.

`registryCommandLine.ts` turns the registry into the definition that the shared `CommandLine` control uses. It parses names, aliases and quoted words, completes arguments from the options of the command and describes the result before it runs. Destructive commands open the same confirmation as their buttons. History stays in memory because lines can contain event titles. `dayctl.command-usage` in localStorage counts command IDs for the empty palette and holds no arguments.

`shared/dateExpression.ts` is the one parser for typed dates. `:goto`, `:move`, the palette and `DatePicker` use it. The forms are listed in [Keyboard shortcuts](keyboard-shortcuts.md#dates).

`:new` opens the event editor with the parsed draft, which is the preview: `Command/Ctrl+Enter` creates and `Escape` discards. A missing, ambiguous or read-only calendar is rejected. Without a time the draft is all-day.

## Calendar picker

`features/calendars/CalendarPicker.tsx` selects a calendar in Settings and the event editor. It groups calendars by account through `groupCalendars`, names the account once per group and adds a search field above eight calendars. A selected calendar whose name is not unique includes its account. The palette uses the same labels from `calendarLabels.ts`. Destinations for events are filtered with `isWritableCalendar`. Values are calendar IDs.

## Calendar management

`features/calendars/setup` holds the setup dialog: one list of services, then the steps of the chosen service, a subscription, a local calendar or a file import. `CalendarSetupProvider` opens it from the sidebar, Settings, the palette and a file dropped on the window.

`CalendarScreen` owns the state of the dialogs for sharing, editing and removing calendars and renders them outside the sidebar. They stay open, with their input and results, when a narrow window hides the sidebar. When the control that opened a dialog is gone, focus moves to the calendar's group, then to **Add calendar**, then to the main content.

The sidebar groups calendars by account or by a group the user created. Both can be reordered by dragging or with `Alt+↑` and `Alt+↓`, and the calendar menu moves a calendar to a group without dragging. A calendar can be ordered among those of its account and moved into a group from any account. Order and groups are stored locally and never sent to a provider.

`CalendarServiceIcon` draws the same mark for a service everywhere. Google Calendar, Outlook, iCloud, Nextcloud, Fastmail and Radicale use the artwork in `assets/providers`. Other CalDAV servers, subscriptions, local calendars and imports use Lucide icons. Icons are drawn in a 24 by 24 pixel box, or 16 by 16 pixels in compact rows, without a background tile.

Import the artwork with `?no-inline`. Vite would otherwise turn small files into `data:` addresses, which the content security policy blocks. The logos are trademarks and some still need permission from their owners before a release. Check the brand rules before adding or changing one, and record it in [Third-party notices](../THIRD_PARTY_NOTICES.md#service-icons).

## Preferences

`PreferencesProvider` owns application preferences. The schema and defaults live in `app/preferences/preferenceDefaults.ts`, and `useAppearanceTokens` applies them to the document root. `useSystemAppearance` reads the macOS accent and Reduce Transparency and follows changes while the application runs. Reduce Motion, Increase Contrast and the color scheme come from media queries.

On the native application every preference except the last used view is stored in `~/.config/dayctl/dayctl.toml`, through the key named in `app/configuration/configurationSchema.ts`. Preferences are the defaults, then the layout preset, then the keys in the file, then changes that are not written yet. The `dayctl.preferences.v1` localStorage key is a copy for the first frame and holds the last used view. Without the native application it is the only store. See [Configuration](configuration.md) for precedence, migration and invalid files.

`update` applies a change at once and queues the affected keys. `useConfigurationFile` runs reads and writes one at a time and applies the snapshot each one returns, so edits made in the file are never lost to a change made in Settings.

| Preference        | Default     |
| ----------------- | ----------- |
| Appearance        | System      |
| Theme             | Default     |
| Startup view      | Week        |
| Last view         | Week        |
| First day of week | Monday      |
| Time format       | 24-hour     |
| Date format       | DD.MM.YYYY  |
| Event duration    | 60 minutes  |
| Vim mode          | Off         |
| Restore session   | Off         |
| Restore window    | Off         |
| Font              | System      |
| Accent            | Automatic   |
| Advanced settings | Off         |
| Density           | Comfortable |
| Corner radius     | 6 px        |
| Layout            | Essential   |
| Sidebar position  | Left        |
| Event style       | Soft        |
| Grid lines        | On          |

Invalid or missing values use their defaults. Unavailable storage does not prevent startup.

Preferences affect presentation and input behavior without modifying stored event data.

Appearance, theme and typography apply through document-level attributes. Date and time controls receive formatting preferences through props.

See [Design system](design-system.md).

## Session and window state

| State              | Storage                        |
| ------------------ | ------------------------------ |
| Preferences        | `~/.config/dayctl/dayctl.toml` |
| Last used view     | `dayctl.preferences.v1`        |
| Sidebar layout     | `dayctl.sidebar.v1`            |
| Last workspace     | `dayctl.workspace.v1`          |
| Last selected date | `dayctl.session.v1`            |
| Window geometry    | Native `window-state.json`     |
| Launch at login    | macOS `SMAppService`           |

Session restoration preserves the selected date when enabled.

Window restoration runs natively and constrains restored geometry to an available display. Turning restoration off removes the saved geometry of the calendar window. The Settings window always opens at 760 × 640, centered on the calendar window and inside its display. Its size is not saved.

Launch at login reflects the registration state reported by macOS.

## Sidebar and settings

`AppShell` provides the application layout. `WorkspaceSidebar` renders the sidebar of the active workspace or the open panel.

On macOS Settings opens in its own window (see [Settings window](#settings-window)). Where that window is unavailable, desktop layouts show Settings in the sidebar and compact layouts show it in the main workspace.

Sidebar width, collapsed state, and section expansion persist independently of the selected panel.

While the sidebar is resized, `ResizeHandle` writes the width at most once per animation frame and does not update React state. It persists the width when the pointer is released. The resize state is a ref: `useSidebarLayout` exposes it through the stable `isResizing()` callback. Keyboard commands, event hints, search, panel switching and sidebar toggling read it at the moment they run and ignore input while a drag is active. The workspace ignores pointer input during a drag, so no new gesture, wheel or touch session starts. Escape cancels the drag and stops there; the calendar never sees it. The separator ignores its own keyboard resizing while a pointer drag is active.

During a drag the shell also hides the content of pager pages that are neither current nor intersecting the viewport (`data-pager-visible="false"`), so only the visible pages are laid out. Partially visible pages are never hidden.

Calendar views and the sidebar mini calendar are memoized. `CalendarWorkspace` passes them callbacks created with `useStableCallback`, so a sidebar or toolbar state change does not re-render the time grid or month view. The mini calendar keeps its browsing month in its own component, so browsing months does not render the Timeline or the workspace.

The Timeline renders every row when it has up to 120 items. A longer list mounts only the rows near the viewport, plus the selected row and the row that has focus. Row heights are measured with one shared `ResizeObserver`; measurements of rows that are no longer mounted are discarded. Viewport reads are batched through `createFrameScheduler`. When a measurement changes the offset of rows above the first visible row, the scroll position is adjusted so the visible content does not move. Appending later occurrences leaves the scroll position unchanged. Tab and Shift+Tab move focus across the boundary of the mounted rows. When the focused event disappears, focus moves to the next event instead of the document body.

Settings sections derive from typed definitions in `settingsSections.ts`. A section, a row or a search entry marked advanced is shown only when the `advancedSettings` preference is on; search lists hidden entries and asks before turning it on. Narrow layouts display navigation and section content as separate pages.

Settings search indexes control metadata and the shortcut reference without mounting inactive sections or reading account data. The Keyboard page has no search of its own; a shortcut result sends its command to the keymap editor, which clears its filter, opens the group and focuses the binding.

Settings controls remain isolated from calendar keyboard bindings.

### Settings window

`main.tsx` renders `SettingsWindow` or `AgendaWindow` when the URL asks for it and `App` otherwise. The Settings window mounts preferences and accounts, but no calendar, event data, reminder alerts or update scheduler.

Two `BroadcastChannel` topics in `shared/windowChannel.ts` and native events connect it to the calendar window:

- Configuration: each change is sent as key updates and applied at once. The window that made the change writes it. The other window keeps the same updates and writes them only if they are still unsaved after five seconds, which covers a Settings window that was closed first. A window that opens later asks for unsaved changes.
- Updates: the calendar window owns the updater. Settings shows its state and sends commands to it.
- Calendars and accounts use the native `dayctl://` events, which reach every window.

The last used view belongs to the calendar window, so the Settings window never writes it.

### Menu bar window

`AgendaWindow` is the content of the [menu bar popover](notifications.md#menu-bar-calendar). It mounts preferences, calendars and one bounded range query. `features/agenda` groups the events, reports its height to the native popover and creates events with the grammar of `:new`. The arrow keys move between its events, field and actions, and Escape closes an open menu before the popover. It opts out of the translucent sidebar with `hasSidebar={false}`, which would otherwise clear its background.

## Native integration

Platform-specific operations stay behind `src/platform/tauri`.

The macOS menu maps allowlisted native actions to registered application commands. Unknown identifiers are ignored.

Native subscriptions clean up when their owning component unmounts.

Repository links use a fixed native command rather than a generic URL opener.

Window dragging, session restoration, login items, and updater controls appear only where supported.

## Updates

On supported production macOS builds, update checks start three seconds after launch and repeat every 30 minutes. Returning to the app or restoring network connectivity can trigger a throttled check. Failed checks retry after one, five, fifteen and thirty minutes. Stable patch updates download automatically when enabled and install on a safe quit without forcing a restart. Minor and major updates remain available for explicit download and installation. Bundle installation holds the native lifecycle guard; activation is a separate quit or restart request, and failed activation can be retried without reinstalling.

`updateNotice.ts` decides when the snackbar is shown. Failed checks are reported only in Settings. While automatic patch updates are on, a patch stays in the background until it is ready to install or could not be installed. Trying again after a failed download or installation checks again and downloads the same version; a different version asks for approval. An installation that is refused because an event is being edited or saved keeps the update ready and says why.

Dismissing the snackbar stores the version and the stage it was dismissed at in `localStorage`, which is application state and not a preference. The same version appears again only at a later stage. A manual check or download clears the dismissal.

The running version is stored at startup. When it is higher than the stored one, the snackbar offers the bundled release notes once, unless `general.show_whats_new` is off. The first start with this record only stores the version.

## Calendars and accounts

Calendar visibility and color affect presentation without removing events.

`CalendarSetupProvider` in `features/calendars/setup` owns the one dialog that adds calendars, in the calendar and the Settings window. The sidebar, Settings → Accounts, the palette (also under `@`) and the command line open it through `useCalendarSetup`. It lists the services in `calendarServices.ts` whose provider is available in the build, and reconnecting a CalDAV account or a subscription opens the same forms. It also owns [file import](import-export.md), file drops and the export result.

A calendar can belong to one group made by the user, whatever account it comes from. Groups are shown above the accounts, and calendars outside a group stay under their account. A calendar is visible when both it and its group are (`isCalendarShown`), so showing a group again restores each calendar's own choice. Groups can be reordered with Alt and the arrow keys.

Sharing, export and grouping are in the calendar's menu. A calendar whose access was [lost](calendar-providers.md#lost-access) offers only its removal.

Disconnecting an account waits for active synchronization and can be cancelled while waiting or preparing. Once provider revocation or local credential removal starts, the account row shows progress and the workspace remains available. Pending local changes, renames and unresolved conflicts are named in the dialog, and disconnecting then requires choosing **Discard and disconnect**. If credential or database cleanup fails, the account remains marked for recovery so disconnect can be retried; no remote calendars or events are deleted.

Local calendars support creation, editing, and deletion. External calendars expose actions according to provider capabilities.

Deleting a local calendar preserves at least one local calendar and repairs the default inside the same transaction. It never requests deletion from an external provider.

Account controllers remain mounted across Settings navigation so authorization and synchronization can finish.

Reconnect must match the stored provider identity before replacing credentials.

Database initialization failures remain explicit. The frontend never creates an in-memory replacement for unavailable native data.

## Dates and time zones

| Module                       | Responsibility                                                                                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/interactions/`       | Drag threshold, pointer listeners, click suppression, drag overlay and vertical sorting, shared by calendar gestures and the sidebar. Date math, snapping and recurrence stay in the calendar. |
| `shared/dateFormat.ts`       | Display formats and strict date parsing                                                                                                                                                        |
| `shared/calendarDate.ts`     | Calendar-day arithmetic                                                                                                                                                                        |
| `shared/dateKeys.ts`         | Date-grid keyboard navigation                                                                                                                                                                  |
| `events/utils/eventDate.ts`  | Timestamp and wall-clock validation                                                                                                                                                            |
| `events/utils/eventRange.ts` | Event range and ordering rules                                                                                                                                                                 |

Date-only values, local wall-clock times, and absolute timestamps remain distinct.

Stored dates and IPC values use ISO formats. Preferences affect display and manual input without changing stored date semantics.

All-day event end dates are exclusive.

## Development previews

The component showcase and application information screen are available only in development builds.

```text
http://localhost:1420/?preview=components
http://localhost:1420/?preview=app-info
```

Browser development uses in-memory repositories. Native builds always use the Tauri implementation.

## Further reading

- [Architecture](architecture.md)
- [Design system](design-system.md)
- [Development](development.md)
- [Database](database.md)
- [Recurrence](recurrence.md)
- [Calendar providers](calendar-providers.md)
