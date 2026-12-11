# Architecture

React, TypeScript, Tailwind CSS 4, Radix and Tauri 2. Events persist in a local SQLite database. Google authorization, API calls, and synchronization run in Rust; the frontend reads the synchronized local calendar cache.

## Layout

```text
src/
├── app/                  commands, keyboard, layouts, preferences
├── design-system/        components, showcase, tokens.css, global.css
├── features/
│   ├── accounts/
│   ├── calendars/
│   ├── application-info/
│   ├── calendar/         CalendarScreen, components, hooks, utils, calendar.types.ts
│   ├── events/           components, hooks, utils, event.types.ts
│   └── settings/         SettingsPanel and its sections
├── platform/tauri/       Tauri command and event wrappers
└── shared/               date primitives, formatters, media query hook
```

## Boundaries

- `app` composes features. Features use `design-system` and `shared`.
- `design-system` imports only itself and `shared`. `shared` imports only itself. ESLint enforces both.
- `calendar` depends on the `events` contracts: `event.types`, `eventRange`, `useCalendarEvents`, `useEventOverlay`, `EventOverlay`, the editor provider and context, and `eventForm` (draft block).
- `app/commands/command.types.ts` and `app/keyboard` are the one place features and `app` share types. `keybindings.ts` reads the calendar view definitions.
- Circular imports are not allowed. There is no automated check; the only mutual references are type-only.

## Calendar providers

The Rust sync engine resolves an account's persisted provider and authority before it obtains credentials. The engine owns synchronization policy and persistence; provider adapters own authentication, transport, event mapping, cursors and conditional writes. Credential identities include account, provider, authority, subject and purpose. Google refresh tokens continue to use the legacy Keychain service and subject key. See [calendar providers](calendar-providers.md) for migration guarantees and Phase B recurrence constraints.

## Naming

- Components: `PascalCase.tsx`. Hooks: `useThing.ts`. Utilities: `camelCase.ts`. Tests: `<source>.test.ts(x)`. Styles: `<Component>.css`.
- A component folder holds a primary component of the same name. Children carry the parent prefix.
- Single-file components in `design-system/components` stay flat.

## State

- `CalendarScreen` composes the feature controllers and renders the shell. It owns only schedule visibility. `CalendarWorkspace` renders the grid, schedule panel and create button; `CalendarWorkspaceFeedback` renders manipulation feedback, the storage notice and the event menu; `CalendarSidebarPanels` and `CalendarPanelContent` render the sidebar panels.
- `PreferencesProvider` (`app/preferences`): the one source of truth for application preferences, see Preferences.
- `useSidebarLayout`: persisted width, collapsed state and section expansion, plus session-only panel (`calendar`, `shortcuts`, `settings`) and the transient `resizing` flag.
- `useCalendarEventActions`: create and show actions shared by the grid, the touch layer and the sidebar.
- `useCalendarEvents`: the only event collection, its load state and mutations.
- `useCalendarNavigation`: selected date, anchor date, view.
- `useEventOverlay`: closed, create, details, edit, delete confirmation, the anchor identity and the busy flag.
- `useCalendarCommands`: composes the command registry from the cursor, visual selection, event focus and clipboard hooks (interface commands live in `calendarInterfaceCommands.ts`) and feeds it to `useKeyboard`.
- `useCalendarScreenState` is the calendar composition hook. `useCalendarCommands` remains over 200 lines because its registry construction coordinates navigation, cursor, selection, clipboard, event focus, sidebar, overlay and lock state; keeping those command closures together avoids another stateful layer.
- `useCalendarCursor`, `useVisualSelection`, `useEventFocus`, `useEventClipboard`: one responsibility each; see Keyboard.
- `useCalendarTouch`: slot selection, event menu and touch resize mode on top of `useCalendarGestures`.
- `useCalendarManipulation`: the preview of a move, resize or drag-to-create, timed or all-day.
- `useEventReschedule`: the pending save of a manipulation, its notice and one level of Undo.
- `useEventEditor`: form values, error and single submission, provided through `EventEditorProvider`.

## Event overlay

One controller, `useEventOverlay`, drives one surface: `EventPopover` (Radix Popover, non-modal) on wide layouts and `EventSheet` (Radix Dialog, modal) on compact ones. Both render the same `EventEditor` or `EventDetails`.

- Anchor: state holds identity only (source and date). `eventAnchor` looks the element up in the visible pager page or the Timeline each time it measures, so scrolling and re-rendering need no stored DOM reference. Without a match it falls back to the calendar surface.
- Draft: editor values live in `EventEditorProvider` above the calendar. `CalendarDraftProvider` derives a `CalendarSelection` from them and only publishes when the range changes; the title comes from the leaf `CalendarDraftTitle`. Time grid, all-day row and Month render the same selection, so the draft cannot diverge and typing does not re-render the calendar. Nothing is stored before the first save.
- Anchor of a created range: the overlay keeps the release date. `eventAnchor` tries the draft on that date, then the first draft segment, then the start day cell, all inside the current pager page, so the popover is never attached to an inert neighbour.
- Dismissal: outside click, Escape, Cancel or opening something else discards without confirmation. Escape first closes a nested picker or the delete confirmation. While saving or deleting, dismissal and replacement are ignored.
- Regular Save and `:wq` close the surface after persistence; `:w` keeps the editor open, assigns the returned repository ID, and resets the saved baseline. Subsequent saves update that ID. A failure keeps the draft and allows retry. Focus returns to the prior editor control after command mode, or to the anchor button/selected date after closing.
- `:q` closes only when form values and invalid local date/time drafts are clean. `:q!` discards only the unsaved draft; it never deletes an event already written by `:w`. An untouched new draft may close even though its required title is empty. The native operation guard is set before persistence and blocks repeat writes and dismissal.
- Picker fields commit valid manual drafts before keyboard submission; the editor runs native form validity checks before `Cmd/Ctrl+Enter` can save. Invalid drafts remain visible and block saving.
- In editor mode, Escape from an invalid date or time field is handled by the editor mode transition, preserving the draft for validation and correction; an open nested picker still consumes Escape to close itself.
- Moving or resizing never opens the overlay. Deleting a stored event still asks for confirmation.
- Vim commands work from the details surface (`data-keyboard-commands`); the editor is Insert mode and ignores them. `Cmd/Ctrl+Enter` saves.

## Calendar interactions

### Pager

- `getPeriodPages` returns previous, current and next. Neighbours are `movePeriod(selectedDate, view, ±1)`, exactly what committing a swipe selects.
- `CalendarPager` renders three pages keyed by period start, so the page swiped to keeps its DOM nodes. Neighbours are `inert` and `aria-hidden`; the visible page has `data-pager-current`.
- `calendarPagerController` writes the track transforms directly, without React state per move, and commits with `flushSync` after the settle timer. A new pointer finishes a running transition; unmount drops it. Reduced motion commits immediately.
- `TimeGrid` has one vertical scroll. Header and body each hold a stationary gutter and a pager. Header height follows the tallest of the three pages, and `scrollTop` is compensated when it changes.
- `movePage` moves the selected date and the anchor by one period, so paging a custom N-day range never skips or repeats a day.

### Gesture ownership

`useCalendarGestures` is the only pointer coordinator (`pending → armed | swiping | manipulating`). `decideGesture` is pure.

| Input                                   | Owner                  |
| --------------------------------------- | ---------------------- |
| Tap                                     | details or slot draft  |
| Double click                            | editor                 |
| Mouse drag                              | move, resize or create |
| Edge hold during a gesture              | edge paging            |
| Stationary long press                   | event actions          |
| Long press, then movement               | move or create         |
| Vertical movement before a long press   | native scrolling       |
| Horizontal movement before a long press | paging                 |
| Second finger, Escape, `pointercancel`  | cancel                 |

Window blur, resize and a hidden document also cancel. The 20px screen edges and editable fields are left to the system. Click suppression is short and does not affect keyboard activation. The surface keeps `touch-action: pan-y pinch-zoom`; a non-passive `touchmove` listener scoped to it prevents scrolling only once a gesture owns the pointer. Pointer capture is not used: listeners are on the window.

### Manipulation lifecycle

1. Start: the source and grab offset are fixed. Drop targets come from `elementFromPoint` inside the current page only.
2. Move: only preview state changes, snapped to 15 minutes. Missing targets and DST gap or overlap times are invalid. A `requestAnimationFrame` loop scrolls near the grid edges and recomputes under a resting pointer.
3. Release: the result is recomputed from the release position. Cancelled, invalid, unchanged or stale gestures write nothing.
4. Save: one `useCalendarEvents.updateEvent`. The preview stays until it succeeds and further manipulation is blocked. Failure restores the stored event and shows an alert.
5. Undo: writes the original snapshot through the same path, only if the stored event still equals the saved one.

Drag-to-create opens the editor and stores nothing.

### Ranges

`calendarSelection.ts` is the one range model: `TimedCalendarSelection` (start and end as date plus minute, end exclusive, minute in [0, 1440), so midnight is next-day 00:00) and `AllDayCalendarSelection` (`startDate`, exclusive `endDateExclusive`). A drag is normalized chronologically, so a reversed drag yields the same range. `getSelectionSegment` and `getAllDaySegment` cut it per visible day, with first and last flags. Day counts use UTC date-string arithmetic, never 24h of milliseconds.

- Create: timed in the time grid (15-minute snap, the final slot included), all-day in the all-day row, date-only in Month across rows and months. Escape, outside click or Cancel remove the whole draft. One scroll request reveals the first segment.
- Move: any segment of a timed event can be grabbed. The grab offset is kept in wall-clock minutes across days, the elapsed duration is kept, and a target in a DST gap or overlap is rejected, never shifted.
- Resize: the start handle exists only on the first segment, the end handle only on the last.
- Edge paging: `createEdgePager` lives inside `useCalendarGestures`. Holding within `EDGE_PAGING.zone` of a horizontal edge starts after `dwellMs`, repeats every `repeatMs`, and reuses the pager's slide animation and reduced-motion path. Releasing mid-transition cancels safely. It is exercised by unit and hook tests; it was not driven by hand on a device.
- Feedback text names both dates for multi-day ranges and is `aria-hidden` while a pointer is moving, so no announcements per move.

Limitations: edge paging needs a resting pointer and has no acceleration.

## Keyboard

Three layers, so the engine stays testable and free of calendar logic.

1. `app/keyboard/keyboardEngine.ts` is pure: `resolveKey(bindings, state, input)` returns the next state and one outcome (`ignore`, `consume`, `run` with a count). It owns multi-key sequences (`gg`, `g2`), counts, the 1000ms sequence timeout, Escape cancelling pending input, mode-specific bindings and key repeat.
2. `app/keyboard/keybindings.ts` is the one binding registry (`KEY_BINDINGS`): keys, modes, command, group, description, `countable`, `repeatable`, `hint`. The status bar hints, the shortcut reference (`shortcutReference.ts`) and the view selector shortcuts all derive from it. A test fails on a duplicate sequence in one mode or on a sequence that is the strict prefix of another.
3. `app/keyboard/useKeyboard.ts` registers one `keydown` listener for the life of the component and reads commands, mode and enabled state from a ref, so React state changes never re-register it or leave a stale closure. Commands are called directly with `execute(count)`; no synthetic events.

The listener ignores events that are `defaultPrevented`, composing (`isComposing`, keyCode 229), carry Ctrl, Meta or Alt, or target editable fields, comboboxes, listboxes, menus, links, `[data-keyboard-ignore]` and dialogs without `data-keyboard-commands`. Window blur and focus changes clear pending input; so does a change of mode. While Vim mode is off only Escape is processed. While a pointer manipulation owns the interaction every binding is off and Escape stays with the gesture owner.

The event editor uses the same `resolveKey` engine with its own bindings and pending state. In Normal mode `ga` toggles All day; a standalone `a` still appends; `:` opens the editor command line. The sequence clears on timeout, focus change (including portaled controls), window blur, mode changes, save, close, and reopen. Radix owns Escape dispatch for the editor surface: it cancels a pending sequence first, then performs at most one editor transition. Before a timed-to-all-day change can unmount time inputs, the editor validates those inputs; invalid drafts remain visible and block the toggle. When valid, focus moves to the All day switch before time controls disappear.

The shared `app/commands/commandLine/CommandLine` renders typed context-specific definitions. Calendar command input stays in the status bar and is disabled while an event editor is open. Editor commands are local to the overlay footer: `:w` creates once then updates the returned event ID, `:wq` saves and closes, `:q` checks committed values and invalid picker drafts, and `:q!` discards only current unsaved edits. Command mode locks event fields and suspends editor navigation; Escape returns to Normal and restores the previous available field. Native form validity and event-domain validation run before every write.

## Global search

`app/search` derives its event results from `useCalendarEvents().events`, the full local read model, and current calendar metadata. It performs no repository, IPC, or network reads while typing. Removed calendars and free/busy-only calendars are excluded; hidden and read-only event calendars remain searchable. Result selection revalidates the current event/calendar, then uses `useCalendarEventActions` to navigate and open the existing details overlay (including its fallback anchor for hidden events). Commands contain IDs and labels only and are revalidated against the current command registry before the shared application dispatcher executes them. The updater command is exposed through its existing updater handler.

The toolbar action is available on desktop and compact layouts; Cmd/Ctrl+K uses the existing application shortcut listener. Search is blocked during event overlays, event manipulation/rescheduling, sidebar resizing, command-line mode, non-normal keyboard modes and update installation. Opening search disables calendar Vim handling. The Radix dialog owns focus containment and Escape; dismissing returns focus to the opener or the main calendar, while selecting an event/editor command yields focus to that destination. Date-only all-day values are formatted and navigated as local calendar dates; timed values use local wall time and the user's date/time preferences.

`shortcutReference.ts` composes rows from calendar and editor bindings, application accelerators, both command registries, and the shared command-line interaction contract. The searchable panel filters all tokens across labels, descriptions, contexts, and modes; descriptions are case-insensitive, while Vim key sequences and colon commands retain their case. The reference derives countable-motion examples from `KEY_BINDINGS`. Search Escape clears a nonempty query; with an empty query it follows the panel Back behavior. The search target is ignored by both the calendar Vim engine and application accelerators.

#### Native macOS event-editor keyboard QA

- Check `g`, `ga`, standalone `a`, `gg`, invalid continuation, timeout, and pending `g` cancellation with Escape.
- Check the pending-key status indicator clears on completion, cancellation, timeout, focus change, mode change, save, and editor closure.
- Check Escape in Insert and Normal modes, with nested date/time pickers and Select menus, in both the desktop popover and compact sheet.
- Check toggling from both time fields restores focus to All day; toggle back and verify the configured times remain valid.
- Check invalid time drafts block all-day conversion, and valid timed/all-day conversion preserves event dates and calendar identity.
- Check Vim disabled, IME composition, modifiers, repeated keys, and an in-flight save.
- Check command input focus, Tab/arrow completion, unknown-command feedback, Escape, repeated saves, dirty `:q`/`:q!`, nested popovers, compact sheets, and software-keyboard insets.

Modes: Normal, Visual (`v`, timed range), Visual Line (`V`, whole days), Insert (derived: the event editor is open) and Command (the `:` line is open). Visual state lives in `useVisualSelection` and is dropped when the view changes, when the editor opens, when a manipulation starts or on any pointer press.

Counts: digits 1–9 start a count and `0` continues one; a standalone `0` is the first-slot motion. Counts are capped at `MAX_COUNT` (999). Only bindings marked `countable` accept one (`h j k l H L [ ]`); a count before any other binding cancels the sequence and runs nothing, so a count never repeats a write. A counted motion is one command invocation that computes the target once.

Key repeat: only `repeatable` single-key motions run on `repeat`; every other repeated key is swallowed.

### Cursor

The cursor is the selected date from `useCalendarNavigation` plus a snapped minute of day held by `useCalendarCursor` (default 09:00). There is no second date. `calendarCursor.ts` holds the pure motions: horizontal motions change the date, vertical motions change the minute by `SNAP_MINUTES` and clamp inside the day. In Month, and in Visual Line mode, vertical motions move by a week and `0`/`$` do nothing. Dates move through `selectVisibleDate`, so the visible period only changes when the cursor leaves it. `TimeGridCursor` scrolls with `scrollIntoView({ block: "nearest" })`, so the vertical scroll only moves when the cursor would be off screen. Pointer creation sets the cursor minute; a pointer press clears keyboard selections.

### Selection and events

- Visual: the anchor is stored and the selection is derived from anchor and cursor with `getTimedSelection` or `getAllDaySelection` (Month always uses dates). It is passed as the same `selection` prop the drag-to-create preview uses, and `a` or Enter hand it to `overlay.create(selectionToDraft(...))`. Nothing is stored before the editor saves.
- Event focus (`f`): an explicit scope. Inside it `Tab` and `Shift+Tab` walk `sortEvents` order (start, all-day first, end, id) and move the cursor to the event; outside it Tab is never prevented. The selected event id is separate from the overlay state. When the selected event disappears the nearest surviving event in the previous order is selected, or nothing.
- Clipboard (`y`, `p`): `useEventClipboard` keeps an in-memory `EventClipboardItem` (content, elapsed duration, all-day span, no id). `p` builds an unsaved draft at the cursor through `pasteEventDraft`, which returns `null` for a nonexistent local time or an invalid range, and then the command is disabled. Nothing touches `localStorage` or the system clipboard.
- Undo (`u`): `useEventReschedule.undo`, only while the reschedule notice is visible (8 seconds, or until dismissed or replaced). The stale-event and pending-save guards are unchanged. Creation, deletion and edits have no undo.
- Command line (`:`): `CalendarCommandLine` in the status bar, parsed by `parseCommandLine` against an explicit table (`today`, `goto YYYY-MM-DD`, `day`, `week`, `month`, `view 2–6`, `new`, `sidebar`, `help`). Nothing is evaluated. Tab completes, arrows pick a suggestion, Enter runs, Escape cancels.
- Sidebar (`b`, `:sidebar`): `sidebar.toggle` calls the persisted layout toggle and is disabled on compact layouts, during a manipulation, during a sidebar resize and while a save is pending.
- Escape precedence (`event.escape`): active manipulation (gesture owner) → open overlay → command line (the input consumes its own Escape) → Visual selection → event focus scope → selected event → Settings or Shortcuts panel. A sidebar resize session also cancels on Escape (capture listener) and then ignores the panel.
- Future user-defined bindings must resolve to registered `CommandId` values and pass a mode-aware conflict check (no duplicate sequence in one mode, no sequence that is a strict prefix of another) before they reach `resolveKey`. The shipped configuration is static.

### Application commands and shortcuts

Application accelerators are separate from modal Vim bindings and work with Vim mode off. `app/keyboard/applicationShortcuts.ts` holds the typed registry (`Cmd+,` on Apple platforms, `Ctrl+,` elsewhere, both open Settings). `useApplicationShortcuts` registers one `keydown` listener; it skips handled events, IME composition, key repeat, text fields, menus, listboxes and dialogs except the event-details surface. Command availability still prevents opening Settings from a creating or editing form. No global operating-system shortcut is registered.

`useApplicationCommands(run)` feeds the keyboard accelerators and the native menu through one `createCommandDeduper`, so a menu accelerator that also produces a WebView key event runs once (300 ms window per command). `run` is the calendar command runner, so a disabled command (editor open, manipulation, pending save) does nothing.

## Preferences

`app/preferences/preferences.ts` defines the typed schema and defaults; `PreferencesProvider` is the only owner. Storage is `localStorage` key `yellowey.preferences.v1`, written as `{ version: 1, ...values }`. `parsePreferences` validates each field independently and falls back to the default for a missing or invalid field; a missing, malformed or unknown-version payload and unavailable storage yield the defaults without blocking startup. Nothing is written on launch; a write happens only when a value changes. Events are never touched.

| Preference       | Values                                  | Default    |
| ---------------- | --------------------------------------- | ---------- |
| `appearance`     | system, light, dark                     | system     |
| `startupView`    | day, 2–6 days, week, month, last        | month      |
| `lastView`       | any view (written on every view change) | month      |
| `firstDayOfWeek` | monday, sunday                          | monday     |
| `timeFormat`     | 24h, 12h                                | 24h        |
| `dateFormat`     | DD.MM.YYYY, YYYY-MM-DD                  | DD.MM.YYYY |
| `eventDuration`  | 15, 30, 60, 90, 120 minutes             | 60         |
| `vimEnabled`     | boolean                                 | true       |

Sidebar width, collapsed state and section expansion keep their own key (`yellowey.sidebar.v1`); the selected sidebar panel is session state only. The appearance had no earlier persistent store, so there was nothing to migrate.

Consumers: `useWeekStart` feeds `startOfWeek`, `getMonthDays`, `getMonthGridDays`, `getVisibleDays`, `getPeriodPages` and the date pickers. `useDateFormat` drives user-facing complete dates through `shared/dateFormat.ts`; design-system date controls receive the format as a prop and never read preferences. Existing date-only preferences default missing values without a schema migration. Stored date-only values remain ISO `YYYY-MM-DD`, local date and time values remain wall-clock values, and absolute timestamps retain their timezone semantics. Formatting date-only values uses their numeric components without UTC conversion. `useTimeFormat` feeds `formatClockMinute` and `formatClockTime` for display only; `formatMinute` stays the 24-hour internal form value and `TimePicker` takes a `format` prop with explicit AM and PM conversion. `eventDuration` is the third argument of `createEventDraft`; selections, pasted drafts and all-day ranges are unaffected. `vimEnabled` disables the engine, drops Visual selection, event focus scope and the command line. `appearance` is applied as `data-theme` on the document root by the provider only.

## Sidebar panels

`useSidebarLayout` exposes `panel`: `calendar`, `shortcuts`, `settings`, `changelog`, `accounts` or `conflicts`. `AppShell` stays generic: it renders the `sidebar` slot, a `page` slot and a `statusbarActive` flag. On desktop `CalendarSidebarPanels` swaps the contents of the sidebar and renders the footer navigation; opening a panel expands a collapsed sidebar. Below the compact breakpoint the sidebar is not rendered; the same `CalendarPanelContent` fills the `page` slot (a non-modal layer over the workspace, which stays mounted and `inert`) and `openPanel` leaves the persisted layout alone. The shortcut reference remains reachable from Keyboard shortcuts in Settings and the Vim help command on compact layouts. Conflict review is entered from an account's unresolved-conflict action and returns to Accounts. Changelog Back returns to Settings. Escape returns to the calendar and focus `#main-content` if focus was lost.

On macOS, `tauri.macos.conf.json` supplies the overlay title bar and native traffic-light position. `AppShell` reserves their area and provides a noninteractive drag region; the expanded sidebar and collapsed toolbar state each expose one sidebar toggle. The `macos-window-drag` capability grants only `core:window:allow-start-dragging` to the main window on macOS. Base and iOS window configuration keep the normal decorated title bar and safe-area layout.

Compact layouts hide the status bar until something needs it: a Visual mode, a pending count or sequence, event focus scope or the command line (`data-active`). The command input sits above the keyboard because the shell already shrinks by `--keyboard-inset`.

## Native menu

macOS only (`#[cfg(target_os = "macos")]`, `src-tauri/src/menu.rs`), built with the Tauri 2 menu API: Yellowey (About Yellowey Calendar, Settings… `Cmd+,`, Hide, Hide Others, Show All, Quit), File (New Event), Edit (Undo, Redo, Cut, Copy, Paste, Select All, all predefined native items), View (Day, Week, Month, Today, Toggle Sidebar), Window (Minimize, Zoom, Close) and Help (Keyboard Shortcuts, GitHub Repository). Rust emits the `menu-action` event to the main window with one of eight allowlisted identifiers; `platform/tauri/nativeMenu.ts` maps each identifier to a `CommandId` and drops anything else. The GitHub item is handled in Rust. The default capability grants `core:event:allow-listen` and `core:event:allow-unlisten`; the macOS-only drag capability is separate. The listener is subscribed in an effect and unsubscribed in its cleanup, which keeps React StrictMode double mounts to one live subscription. iOS and other targets compile without the menu module.

`open_repository` is a no-argument command that opens the fixed repository URL with the platform opener (`open` on macOS). It is not a generic URL opener. Where no opener exists (iOS) the Settings link falls back to the anchor's default navigation.

## Development preview

In development only (`import.meta.env.DEV`), `App` reads the `preview` query parameter: `http://localhost:1420/?preview=components` opens the lazy-loaded component showcase and `?preview=app-info` the application information screen. Neither branch exists in a production build.

## Storage

```text
App → EventRepository (features/events/repositories)
        ├── platform/tauri/tauriEventRepository → IPC → src-tauri/src/events → SQLite
        └── memoryEventRepository (browser development and tests only)
```

- `App` picks the repository. A production build always uses the native one; nothing falls back to memory when storage fails.
- Rust (`src-tauri/src/database`, `src-tauri/src/events`) owns the file, SQL, migrations and transactions. No command accepts SQL, table names or paths.
- Dependency: `rusqlite` with `bundled` SQLite and default features off, so every platform runs the same SQLite and no JavaScript SQL layer exists. `uuid` creates version 4 IDs; `time` parses and normalizes timestamps.
- One connection behind a mutex, opened on first use, used from `spawn_blocking`. `foreign_keys` on, 5 s busy timeout, WAL journal with `synchronous=FULL`, so a reported success is on disk. `fullfsync` is not enabled.

### Repository and commands

| Repository          | Command        | Result        |
| ------------------- | -------------- | ------------- |
| `list()`            | `list_events`  | all events    |
| `create(input)`     | `create_event` | stored record |
| `update(id, input)` | `update_event` | stored record |
| `delete(id)`        | `delete_event` | nothing       |

There is no read-by-ID: nothing needs it. `update` replaces the whole event, so move and resize send the original snapshot with a new range through the same call, and Undo sends the snapshot back. Gesture previews stay outside the event collection.

### Schema

`src-tauri/migrations/0001_create_events.sql`, a `STRICT` table `events`:

- `id` UUID primary key, `title`, `all_day`, `location`, `description`.
- All-day events use `start_date` / `end_date` (`YYYY-MM-DD`, end exclusive). Timed events use `starts_at` / `ends_at` (UTC, `YYYY-MM-DDTHH:MM:SS.sssZ`). A `CHECK` allows exactly one pair, with end after start.
- `created_at`, `updated_at`: UTC, kept by the backend and not sent to the UI.
- Only the primary key index: every query is a full list or by ID.

### Migrations

`PRAGMA user_version` holds the applied count. Each migration runs with its version bump in one immediate transaction. A newer version than the app knows is refused without writing. To change the schema, append a file to `MIGRATIONS`; never edit a released one or drop user data.

Migration `0002_calendars_and_sync.sql` creates the local `Personal` calendar, assigns every existing event to it, and adds accounts, calendars, external event links, cursors, outbox, and conflicts. Development builds had already advanced databases through version 4 before `is_default` was added retroactively to migration 0002. Migration 0005 therefore inspects `calendars` inside its transaction and adds the checked column only when absent; it then repairs the default while preserving an existing writable selection, including Google. `0003_sync_generation.sql` adds full-snapshot generations; `0004_outbox_processing.sql` makes interrupted outbound operations recoverable. `0007_conflict_resolution.sql` stores queued/failed resolution state, and `0008_conflict_revision.sql` adds an opaque conflict revision so stale inspectors cannot apply a previous choice. Migration 0009 transactionally reconstructs the provider-constrained `accounts` and `calendars` tables for Google and CalDAV identities, retains IDs and data, restores foreign-key enforcement, and verifies all references. OAuth credentials stay in Keychain, never SQLite.

### Errors and validation

- Commands return `{ code, message }`: `INVALID_EVENT`, `EVENT_NOT_FOUND`, `UNSUPPORTED_SCHEMA`, `STORAGE_FAILED`. Messages carry no SQL, paths or event content. Database initialization logs only its stage, migration number, SQLite category and extended code.
- A database that cannot be opened is left untouched. The UI shows the message with Try again.
- Rust validates all input again. `eventValidation.fixtures.json` is run by both TypeScript and Rust tests; add cases there when rules change.
- Mutations are queued in request order. The editor stays open with its draft until the write commits.

### Location, protection, backup

- `<app data directory>/yellowey.sqlite3` plus `-wal` and `-shm`. macOS: `~/Library/Application Support/app.yellowey.calendar/`. iOS: the app container's `Library/Application Support/app.yellowey.calendar/`.
- It survives restarts and updates that keep the bundle identifier. Deleting the iOS app deletes it.
- The database is not encrypted by Yellowey. It relies on the OS sandbox and disk protection. The unsandboxed macOS build leaves it readable by other processes of the same user.
- There is no export or backup feature. OS backups may include the file; restore has not been tested.

### Loading

All events load once; mutations apply the returned record without reloading. Measured natively (release, Apple Silicon): 10,000 events list in about 6 ms. Rendering is the limit first, because the Timeline renders every upcoming event. In jsdom, period navigation takes about 0.1 s at 1,000 events and 0.8–1.1 s at 10,000, close to the single-page code; the first render with three pages roughly doubled. Add range queries (overlap, so ongoing multi-day events stay) or list virtualization when collections reach thousands.

## Dates

- `shared/dateFormat.ts` owns typed display and strict parsing for DD.MM.YYYY and YYYY-MM-DD. UI preferences choose display only; persisted date-only contracts stay ISO.
- `shared/calendarDate.ts`: local calendar-day arithmetic.
- `shared/dateKeys.ts`: keyboard movement in date grids.
- `events/utils/eventDate.ts`: timestamp validation, wall-clock to ISO (rejects DST gaps and overlaps), UTC date-only arithmetic.
- `events/utils/eventRange.ts`: occurrence and ordering rules.

## Calendars and accounts

- `calendars` represent local, Google, and CalDAV sources. `accounts` use a typed provider identifier, authority, and provider-scoped subject. Calendar IDs are local Yellowey IDs. Remote calendar IDs are unique only inside their account. CalDAV persistence is preparatory: no CalDAV connect or synchronization flow is exposed.
- Calendar visibility and color are local presentation state. Hiding a calendar never removes its events. A first local `Personal` calendar remains the default after migration.
- Calendar sidebar actions are capability-aware: local calendars can be created, renamed, recolored and deleted; Google calendars expose only local visibility/color and writable-default actions. Local deletion confirms event removal, preserves at least one local calendar, and repairs the default in the same SQLite transaction. It never issues provider deletion requests.
- Native calendar initialization returns explicit loading and failure states. The frontend does not manufacture `Personal` when SQLite cannot be read. The migration repairs a missing or non-writable default without resetting preferences or event identities.
- Sidebar visibility controls use a 16px calendar-colored indicator inside a 32px keyboard-accessible target.
- Calendar event drafts, all-day previews, and drag/reschedule previews use the same normalized calendar color as saved events; focus and selection outlines remain independent.
- macOS Google authorization uses OAuth Authorization Code with PKCE, a random state value, system browser, and a temporary loopback-only listener. The client ID is public configuration compiled into the native layer; the optional desktop client secret is not treated as confidential. Refresh credentials use macOS Keychain service `app.yellowey.calendar:google`, keyed by provider subject. Access tokens stay in native memory.
- Provider contracts and Phase B recurrence constraints are documented in [calendar-providers.md](calendar-providers.md). Provider IDs, availability/capability values, typed failures, synchronization cursors, and the resolver are platform-independent. Production synchronization resolves the persisted account identity and calls the `CalendarProvider` interface for authentication, calendar discovery, paging, outbox mutations and conflict inspection. Google transport, token refresh, response mapping and remote state interpretation live in the Google adapter; initial OAuth browser authorization remains in the account bootstrap flow. Existing Google credentials continue using their original Keychain service and provider subject.
- New outbound event changes use versioned domain mutation envelopes. The Google adapter converts these envelopes into its event JSON; old Google-shaped outbox rows remain replayable without migration. Update and delete requests are not sent without their base ETag.
- Google setup: see [google-calendar.md](google-calendar.md). Public distribution requires an owned Desktop OAuth client and applicable Google verification; no credentials or verification status are committed here.
- Google event listing, pagination, incremental cursors, tombstones, and create/update/delete outbox processing use SQLite as the read model. One native scheduler starts immediately, polls every 60 seconds in the foreground and every 300 seconds in the background, and requests a pass on focus after 15 seconds without a successful sync. Manual sync, account connection and remote-calendar mutations use that scheduler too. Overlapping requests coalesce into a follow-up pass; calendar failures are isolated, with account-wide authentication and rate-limit failures stopping further requests for that account.
- Settings composition stays in `features/settings`; account operations stay in `features/accounts`. The account controller is provided above the calendar panel switch, so authorization and in-flight work survive Settings navigation. The repository owns typed account operations and subscriptions; `platform/tauri` owns IPC names and native event listeners.
- Accounts uses a flat provider row with a local Google mark, separate identity and connection/sync status, direct Sync now action, and a destructive Disconnect action in the shared icon dropdown. Reconnect is bound to the stored provider subject and rejects a different Google identity before replacing credentials.
- Disconnect takes the native lifecycle gate across pending-change validation, revocation, credential removal and local cache deletion. Calendar data notifications follow account removal; remote Google event deletion is never part of disconnection.
- Every pass records attempt state separately from per-calendar success state. A committed event change emits `yellowey://calendar-data-changed`; completion and failure emit `yellowey://sync-status-changed`. The frontend subscribes before its first list and queues/coalesces reloads, so missed initial events or changes committed during a load are recovered without remounting the calendar. Listener setup errors remain visible.
- API 401 responses invalidate the in-memory token and attempt one refresh before retrying. Only confirmed credential invalidity marks an account revoked. Backoff and provider retry instructions defer future work; malformed event data preserves cached events and prevents cursor advancement. Full resynchronization stages generations and only removes stale cached events when every page succeeds.
- Update installation and shutdown close the native lifecycle gate: new writes and sync passes are rejected while installation is pending, and active bounded work drains before the gate is acquired. Durable outbox work remains on disk and does not need to finish before shutdown. A failed or cancelled installation releases the gate and schedules coalesced work.
- Conflict review is exposed in Accounts → Review conflicts. Native commands return typed event values rather than provider payloads. Each resolution re-fetches remote state through the resolved provider under the per-account sync gate and compares ETags before a transaction changes local events, outbox rows and conflict state. “Keep my version” and “Keep both” remain queued until the existing outbox confirms delivery; failed resolutions can requeue the same persisted operation and identity. “Use remote version” applies the fetched version or confirmed deletion and clears superseded local work atomically. Failed inspections do not masquerade as remote deletion; conflicts that change during inspection stay unresolved and require a fresh read.
- Current limits: recurrence editing/exception scopes and per-view range queries remain incomplete. Conflict resolution is limited to update/update, local update/remote deletion, local deletion/remote update, and already deleted on both sides; keep-both is only offered for two active event versions. Native UI startup and real Google conflict resolution have not been verified in this environment.

## Changelog and release notes

- Root `CHANGELOG.md` is source of truth. `scripts/release/changelog.mjs` strictly parses its supported headings and entry grammar for build generation, release preparation and release validation. Parsing accepts historical version headings with or without an ISO date; serialization writes version-only headings and preserves the release notes.
- Vite embeds released sections as typed virtual application data. Unreleased entries never enter the runtime bundle; no runtime filesystem or network access is used.
- `pnpm release:prepare patch|minor|major` validates current version sources, moves completed Unreleased entries, updates the application manifests, Yellowey's Cargo lock entry and the iOS XcodeGen/plist version fields, then runs `pnpm check`. Dry-run reports the proposed version and changed files without writing. Failed checks restore touched files only. CI runs the patch dry-run as a non-publishing candidate check.
- The SHA-pinned Tauri Action accepts `releaseBody` and `uploadUpdaterJson`; release automation supplies only selected version entries, then checks draft release text and `latest.json` version and notes. The draft stays unpublished until reviewed and manually published.
- Maintainer steps: run `pnpm release:prepare patch --dry-run`, then `pnpm release:prepare patch`; review diff, commit release metadata, create an annotated tag, push, verify draft artifacts, and publish manually. No preparation command stages, commits, tags, pushes or publishes.

## File size exceptions

ESLint warns above 200 non-blank lines. Files over 150 lines worth knowing:

- `useCalendarGestures.ts`: one pointer state machine; splitting would share mutable gesture state across files.
- `useCalendarManipulation.ts`: one preview lifecycle around shared refs and the auto-scroll loop.
- `CalendarScreen.tsx` stays under 200 lines because controllers are composed there and everything else is delegated.
- `useCalendarCommands.ts` stays near 200 lines because it is the one place the command registry is assembled.
- `calendarSelection.ts`: one range model and its pure helpers; splitting would scatter the boundary rules.
- Test files and `tokens.css` are exempt.

## Native

`src-tauri/src/lib.rs` disables WKWebView content inset adjustment on iOS so CSS `env()` safe areas are applied once, by `AppShell`.

`src-tauri/Info.ios.plist` declares `UIApplicationSceneManifest`. Without it the tao window keeps portrait safe-area insets after rotation.

## macOS updates

- `app/updates` owns stable-version policy, update state, six-hour scheduling and install coordination. `platform/tauri` owns updater resources and native lifecycle commands. The app-info IPC command supplies the native platform; browser previews and mobile builds never check for updates.
- Automatic patch downloads default on and are persisted in preferences. Installation remains deferred until the custom Yellowey Quit action (`Cmd+Q`) when no editor, database operation, or calendar gesture is active. The app operation lock blocks new database writes and gestures from the final safety check through installation. Minor and major updates require download approval and an explicit Install and restart action.
- Tauri 2.14.1 retains each update and downloaded payload as native resources. The manager closes discarded resources; a download does not survive process restart. A failed operation clears the candidate so Settings can retry.
- The updater uses the stable GitHub Releases `latest.json` endpoint and the universal macOS artifact for both Apple Silicon and Intel. GitHub's stable endpoint serves the latest published release, not drafts. If a minor or major supersedes an older patch release, Yellowey classifies the newer release as approval-required and never installs it silently.
- Releases require `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Tauri updater signatures authenticate update archives; they are separate from Apple Developer ID signing and notarization. Ad-hoc signing does not remove Gatekeeper warnings for downloaded apps.
- Release procedure: keep `package.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, and the iOS XcodeGen/plist version fields on one stable version; pass `pnpm check`; push the matching `vX.Y.Z` tag; review the workflow-created draft's DMG, signed universal `.app.tar.gz`, signature, and `latest.json`; then publish the draft. Generate updater signing material once, store the private key and password only in GitHub Actions secrets, and retain a secure backup. A key rotation needs a migration release signed by the old key.
- Tauri/Tao's macOS delegate has no `applicationShouldTerminate` interception; `applicationWillTerminate` occurs after termination. The controlled update-on-quit path therefore applies to Yellowey's custom application-menu Quit action and `Cmd+Q`. Dock Force Quit, system shutdown, and other OS termination requests use normal termination and may skip the update.
