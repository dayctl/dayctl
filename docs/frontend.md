# Frontend

How the React application is organized and how its interactions behave. For the system as a whole see [architecture](architecture.md); for visual rules see [design system](design-system.md).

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
│   └── settings/         SettingsPanel, section definitions and section content
├── platform/tauri/       Tauri command and event wrappers
└── shared/               date primitives, formatters, media query hook
```

## Boundaries

- `app` composes features. Features use `design-system` and `shared`.
- `design-system` imports only itself and `shared`. `shared` imports only itself. ESLint enforces both.
- `calendar` depends on the `events` contracts: `event.types`, `eventRange`, `useCalendarEvents`, `useEventOverlay`, `EventOverlay`, the editor provider and context, and `eventForm` (draft block).
- `app/commands/command.types.ts` and `app/keyboard` are the one place features and `app` share types. `keybindings.ts` reads the calendar view definitions.
- Circular imports are not allowed. There is no automated check; the only mutual references are type-only.

## Naming

- Components: `PascalCase.tsx`. Hooks: `useThing.ts`. Utilities: `camelCase.ts`. Tests: `<source>.test.ts(x)`. Styles: `<Component>.css`.
- A component folder holds a primary component of the same name. Children carry the parent prefix.
- Single-file components in `design-system/components` stay flat.

## State

- `CalendarScreen` composes the feature controllers and renders the shell. It owns only schedule visibility. `CalendarWorkspace` renders the grid, schedule panel and create button; `CalendarWorkspaceFeedback` renders manipulation feedback, the storage notice and the event menu; `CalendarSidebarPanels` and `CalendarPanelContent` render the sidebar panels.
- `PreferencesProvider` (`app/preferences`): the one source of truth for application preferences, see Preferences.
- `useSidebarLayout`: persisted width, collapsed state and section expansion, plus the session-only selected panel (see Sidebar panels) and the transient `resizing` flag.
- `useCalendarEventActions`: create and show actions shared by the grid, the touch layer and the sidebar.
- `useCalendarEvents`: the events of the rendered range, their load state and mutations. It starts loading once the live subscription is set up. Mutations update the range cache; the change notification (`yellowey://calendar-data-changed`), account and calendar changes mark every cached month stale.
- `useEventRanges` and `cache/eventRangeStore.ts`: months (`YYYY-MM`) are the cache unit, per viewer time zone, at most 36, least recently used first out. The rendered window is the three pager pages. Consecutive missing months become one request of at most 12 months; a refused range is split. When everything needed is fresh, one month on each side is prefetched. Stale months stay visible while they refetch, a response from before a mutation or invalidation is discarded, and a failed month is retried only when the needed months change or the user retries. Hiding or showing a calendar filters client-side and fetches nothing.
- `useEventLibrary`: the whole ordinary event list, loaded at startup and reloaded after a change. The sidebar Timeline (`useTimelineEvents`: library events of visible calendars, replaced by their fresher loaded-range copy, plus loaded occurrences), search and the calendar delete count read it, so none is limited to the loaded range. The schedule panel uses the loaded range.
- Recurring occurrences have the id `<seriesId>/<originalStart>` and an `occurrence` field (series, original position, whether it was changed). They are positioned by their effective schedule and drawn by the ordinary event components in every view and in the Timeline, with a small repeat icon and a "repeats" accessible label. The icon sits at the top right of a time-grid chip and hides when the chip is too short for text; month chips hide it on compact layouts. The frontend never generates recurrence dates; occurrences of the Timeline come from the next 92 days of the range store. While a series is loaded, "Show later occurrences" extends that window by 92 days at a time, up to 732 days from the selected date, so a series is never enumerated without bound. Ordinary events always come from the whole list, and an id never appears twice.
- The Repeat field (`EventEditorRepeatFields`, `EventEditorRepeatCustom`) is shown for a new event, when the repository can create series and the selected calendar is a local or Google owner or writer calendar, and for an existing Google event that does not repeat yet, which `repeatEvent` turns into a series; otherwise it is hidden or disabled with a note. Custom offers frequency, interval, weekdays and a monthly date or weekday position derived from the start date; the pattern follows the start date when it changes. In browser development the memory repository implements `createSeries` with `memorySeries.ts`, a bounded preview that is used only when the application runs outside Tauri in a development build; the native engine stays authoritative and production never uses it. `recurrenceForm.ts` validates the form and produces the typed configuration; `recurrenceDescription.ts` formats the readable text shown in the editor and in the details.
- Occurrences open the ordinary details, which add a "Repeats" row with the description of the series (or "Repeating event" when the rule is not one the editor can describe). They can be edited, deleted, dragged and resized like ordinary events, but every write first asks for a scope (see below). They cannot be copied, and `assertSingleEventId` in `useCalendarEvents` and the native repository refuse occurrence ids in the single-event commands. Keyboard commands still require a writable calendar. A series that could not be expanded shows a notice instead of an empty calendar. Google instances carry the same `occurrence` field, so they show the icon and ask for a scope. Their Repeat controls are offered when the native layer can describe the rule; otherwise a note says it can only be changed in Google Calendar. An occurrence marked `pending` is waiting to reach Google and offers only all events (`seriesCapabilities.ts`).
- `CalendarEvent.readOnly` is the one edit permission: the native layer sets it for events Google protects, and `withEventPermissions` adds it for read-only calendars. Such events cannot be opened in the editor, dragged or resized from any entry point. In a writable calendar they can still be deleted.
- `useCalendarNavigation`: selected date, anchor date, view.
- `useEventOverlay`: closed, create, details, edit, delete confirmation, the anchor identity and the busy flag.
- `useCalendarCommands`: composes the command registry from the cursor, visual selection, event focus and clipboard hooks (interface commands live in `calendarInterfaceCommands.ts`) and feeds it to `useKeyboard`.
- `useCalendarScreenState` is the calendar composition hook.
- `useCalendarCursor`, `useVisualSelection`, `useEventFocus`, `useEventClipboard`: one responsibility each; see Keyboard.
- `useCalendarTouch`: slot selection, event menu and touch resize mode on top of `useCalendarGestures`.
- `useCalendarManipulation`: the preview of a move, resize or drag-to-create, timed or all-day.
- `useEventReschedule`: the pending save of a manipulation, its notice and one level of Undo.
- `useEventEditor`: form values, error and single submission, provided through `EventEditorProvider`. A new event with a repeat other than "Does not repeat" is submitted through `onCreateSeries` instead of `onSubmit`: it closes the editor, selects the start date and the range store is invalidated, so occurrences appear at once. A failed save keeps every entered value. `:w` keeps the editor open: the persisted series identity is stored in the session, the fields turn read-only and the save button reads "Repeating event saved", so the series cannot be created twice; any further update is refused.
- Editing an occurrence uses the same editor. The Repeat controls are prefilled from the occurrence's `recurrence` (without "Does not repeat"), and the all-day switch is locked. Saving, or `:w` / `:wq`, opens `EventEditorScope` in place of the footer: "This event", "This and following events" and "All events", defaulting to the least destructive scope. A changed repeat pattern disables "This event" and explains why. The fields are locked while the selector is open, Escape or "Back" returns to the editor with every value intact, and a failed save keeps the selector, the values and the error. Every request carries the occurrence's `revision`. `EXCEPTIONS_ORPHANED` turns the button into "Save and remove" and keeps the token from `detail`; it is resent as `discardConfirmation` only for a request identical to the one it answered, so changing a field or the scope drops it. A stale request keeps the form and its values and asks the user to refresh. After a success, including `:w`, the editor stays editable and takes the returned `{ seriesId, originalStart, revision }`, so the next save uses the new revision; a created series stays read-only. Deleting an occurrence shows the same options inside the delete confirmation. `useEventOccurrenceSave` owns this flow.
- Dragging or resizing an occurrence calls `useEventReschedule`, which keeps the drop as a scope prompt (`CalendarRescheduleScope`) instead of writing. Cancelling leaves the view as it was, and a failure shows the usual notice. Recurring changes have no undo.
- Every successful recurring mutation calls `refresh()` in `useCalendarEvents`, which invalidates all cached ranges. Selection is derived from the event id, so a selection that no longer exists is dropped.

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

Event details close when their event disappears. The editor reports a refused save once, beside the dates, beside the repeat fields or at the end of the form, and keeps what was entered. Events with an unsent change have a dashed border in the grid and name their state in their accessible label, the Timeline, Search and details. The scope dialog for moving a repeating event offers only accepted scopes and returns focus to where it was opened from, or to the selected day.

## Calendar interactions

### Timed event layout

`layoutDayEvents` groups timed events that collide within the visible hours and gives each a `column`, the group's `columnCount` and a `columnSpan` that reaches the next column occupied during the event. `getEventHorizontalStyle` turns them into the position used by both the event and its resize handles: one step is `100% / (columnCount + 1)`, an event starts at `column` steps and is `columnSpan + 1` steps wide, so neighbouring columns overlap by one step.

Each event and its handles share one stacking level, ordered by column, so the leading step of every event stays exposed and a background handle never covers a foreground event. A selected event, or one in touch resize mode, is raised above its group, a keyboard-focused event above that, and the event under a mouse pointer above both. Raising changes only paint order and a shadow, never time, size or position.

`useEventStackHover` keeps the hovered id per day column. It resolves the event with `findStackOwner`, which answers from default stacking, not from what is painted on top, so raising a card cannot move the pointer to another event, and a raised or selected card never blocks a neighbour's leading step. A resize handle under the pointer keeps its own event. Only a mouse pointer with no button held restacks, so a press, drag or resize keeps its target; touch never does. The hovered id is dropped when the pointer leaves the events, on keyboard focus, and when the selection, drag or resize changes. It is not selection: the cursor, date and keyboard scope are unaffected.

Without a hover pointer, a selected event can cover a neighbour until the selection changes. While keyboard hints are shown, default stacking returns so every hint on a leading edge is visible.

`CalendarEventPreviewProvider` shows one delayed preview for a hovered or keyboard-focused timed event. It closes when its event changes or disappears, on a press, key, scroll, resize or window blur, and when the period, view or selection changes. It stays closed during gestures and keyboard hints. Leaving the event closes it after a short delay, so the pointer can move into it. It is also closed, and not opened by pointer or focus, while event details or the editor are open; focus returned to an event afterwards does not open it until the person moves the pointer or presses a key. Events have no native `title` tooltip in the time grid.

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
- Edge paging: `createEdgePager` lives inside `useCalendarGestures`. Holding within `EDGE_PAGING.zone` of a horizontal edge starts after `dwellMs`, repeats every `repeatMs`, and reuses the pager's slide animation and reduced-motion path. Releasing mid-transition cancels safely. It is covered by unit and hook tests only, not verified on a device.
- Feedback text names both dates for multi-day ranges and is `aria-hidden` while a pointer is moving, so no announcements per move.

Limitations: edge paging needs a resting pointer and has no acceleration.

## Keyboard

Three layers, so the engine stays testable and free of calendar logic.

1. `app/keyboard/keyboardEngine.ts` is pure: `resolveKey(bindings, state, input)` returns the next state and one outcome (`ignore`, `consume`, `run` with a count). It owns multi-key sequences (`gg`, `g2`), counts, the 1000ms sequence timeout, Escape cancelling pending input, mode-specific bindings and key repeat.
2. `app/keyboard/keybindings.ts` is the one binding registry (`KEY_BINDINGS`): keys, modes, command, group, description, `countable`, `repeatable`, `hint`. The status bar hints, the shortcut reference (`shortcutReference.ts`) and the view selector shortcuts all derive from it. A test fails on a duplicate sequence in one mode or on a sequence that is the strict prefix of another.
3. `app/keyboard/useKeyboard.ts` registers one `keydown` listener for the life of the component and reads commands, mode and enabled state from a ref, so React state changes never re-register it or leave a stale closure. Commands are called directly with `execute(count)`; no synthetic events.

The listener ignores events that are `defaultPrevented`, composing (`isComposing`, keyCode 229), carry Ctrl, Meta or Alt, or target editable fields, comboboxes, listboxes, menus, links, `[data-keyboard-ignore]`, `[data-keyboard-isolated]` (every key except Escape) and dialogs without `data-keyboard-commands`. Window blur and focus changes clear pending input; so does a change of mode. While Vim mode is off only Escape is processed. While a pointer manipulation owns the interaction every binding is off and Escape stays with the gesture owner.

The event editor uses the same `resolveKey` engine with its own bindings and pending state. In Normal mode `ga` toggles All day; a standalone `a` still appends; `:` opens the editor command line. The sequence clears on timeout, focus change (including portaled controls), window blur, mode changes, save, close, and reopen. Radix owns Escape dispatch for the editor surface: it cancels a pending sequence first, then performs at most one editor transition. Before a timed-to-all-day change can unmount time inputs, the editor validates those inputs; invalid drafts remain visible and block the toggle. When valid, focus moves to the All day switch before time controls disappear.

The shared `app/commands/commandLine/CommandLine` renders typed context-specific definitions. Calendar command input stays in the status bar and is disabled while an event editor is open. Editor commands are local to the overlay footer: `:w` creates once then updates the returned event ID, `:wq` saves and closes, `:q` checks committed values and invalid picker drafts, and `:q!` discards only current unsaved edits. Command mode locks event fields and suspends editor navigation; Escape returns to Normal and restores the previous available field. Native form validity and event-domain validation run before every write.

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
- Escape precedence (`event.escape`): active manipulation (gesture owner) → open overlay → command line (the input consumes its own Escape) → Visual selection → event focus scope → selected event → Settings panel. Settings Search consumes Escape only when its query is nonempty; an empty query follows the regular Settings behavior. A sidebar resize session also cancels on Escape (capture listener) and then ignores the panel.
- Future user-defined bindings must resolve to registered `CommandId` values and pass a mode-aware conflict check (no duplicate sequence in one mode, no sequence that is a strict prefix of another) before they reach `resolveKey`. The shipped configuration is static.

### Application commands and shortcuts

Application accelerators are separate from modal Vim bindings and work with Vim mode off. `app/keyboard/applicationShortcuts.ts` holds the typed registry (`Cmd+,` on Apple platforms, `Ctrl+,` elsewhere, both open Settings). `useApplicationShortcuts` registers one `keydown` listener; it skips handled events, IME composition, key repeat, text fields, menus, listboxes and dialogs except the event-details surface. Command availability still prevents opening Settings from a creating or editing form. No global operating-system shortcut is registered.

`useApplicationCommands(run)` feeds the keyboard accelerators and the native menu through one `createCommandDeduper`, so a menu accelerator that also produces a WebView key event runs once (300 ms window per command). `run` is the calendar command runner, so a disabled command (editor open, manipulation, pending save) does nothing.

## Global search

`app/search` derives its event results from `useEventLibrary().events`, the whole local event list rather than the loaded range, and current calendar metadata. It performs no repository, IPC, or network reads while typing. Removed calendars and free/busy-only calendars are excluded; hidden and read-only event calendars remain searchable. Result selection revalidates the current event/calendar, then uses `useCalendarEventActions` to navigate and open the existing details overlay (including its fallback anchor for hidden events). Commands contain IDs and labels only and are revalidated against the current command registry before the shared application dispatcher executes them. The updater command is exposed through its existing updater handler.

The toolbar action is available on desktop and compact layouts; Cmd/Ctrl+K uses the existing application shortcut listener. Search is blocked during event overlays, event manipulation/rescheduling, sidebar resizing, command-line mode, non-normal keyboard modes and update installation. Opening search disables calendar Vim handling. The Radix dialog owns focus containment and Escape; dismissing returns focus to the opener or the main calendar, while selecting an event/editor command yields focus to that destination. Date-only all-day values are formatted and navigated as local calendar dates; timed values use local wall time and the user's date/time preferences.

`shortcutReference.ts` composes rows from calendar and editor bindings, application accelerators, both command registries, and the shared command-line interaction contract. The searchable panel filters all tokens across labels, descriptions, contexts, and modes; descriptions are case-insensitive, while Vim key sequences and colon commands retain their case. The reference derives countable-motion examples from `KEY_BINDINGS`. Search Escape clears a nonempty query; with an empty query it follows the panel Back behavior. The search target is ignored by both the calendar Vim engine and application accelerators.

## Preferences

`app/preferences/preferences.ts` defines the typed schema and defaults; `PreferencesProvider` is the only owner. Storage is `localStorage` key `yellowey.preferences.v1`, written as `{ version: 1, ...values }`. `parsePreferences` validates each field independently and falls back to the default for a missing or invalid field; a missing, malformed or unknown-version payload and unavailable storage yield the defaults without blocking startup. Nothing is written on launch; a write happens only when a value changes. Events are never touched.

| Preference       | Values                                  | Default    |
| ---------------- | --------------------------------------- | ---------- |
| `appearance`     | system, light, dark                     | system     |
| `startupView`    | day, 2–6 days, week, month, last        | last       |
| `lastView`       | any view (written on every view change) | month      |
| `firstDayOfWeek` | monday, sunday                          | monday     |
| `timeFormat`     | 24h, 12h                                | 24h        |
| `dateFormat`     | nine numeric formats, see Dates         | DD.MM.YYYY |
| `eventDuration`  | 15, 30, 60, 90, 120 minutes             | 60         |
| `vimEnabled`     | boolean                                 | true       |
| `restoreSession` | boolean                                 | false      |
| `restoreWindow`  | boolean                                 | false      |
| `font`           | an id in `config/fonts.json`            | system     |

Sidebar width, collapsed state and section expansion keep their own key (`yellowey.sidebar.v1`); the selected sidebar panel is session state only.

Consumers: `useWeekStart` feeds `startOfWeek`, `getMonthDays`, `getMonthGridDays`, `getVisibleDays`, `getPeriodPages` and the date pickers. `useDateFormat` drives user-facing complete dates through `shared/dateFormat.ts`; design-system date controls receive the format as a prop and never read preferences. Existing date-only preferences default missing values without a schema migration. Stored date-only values remain ISO `YYYY-MM-DD`, local date and time values remain wall-clock values, and absolute timestamps retain their timezone semantics. Formatting date-only values uses their numeric components without UTC conversion. `useTimeFormat` feeds `formatClockMinute` and `formatClockTime` for display only; `formatMinute` stays the 24-hour internal form value and `TimePicker` takes a `format` prop with explicit AM and PM conversion. `eventDuration` is the third argument of `createEventDraft`; selections, pasted drafts and all-day ranges are unaffected. `vimEnabled` disables the engine, drops Visual selection, event focus scope and the command line. `appearance` is applied as `data-theme` and `font` as `data-font` on the document root by the provider only; see [typography](design-system.md#typography).

## Restoration and system settings

Four kinds of state are kept apart:

| State              | Owner                                          | Storage                         |
| ------------------ | ---------------------------------------------- | ------------------------------- |
| Preferences        | `app/preferences`                              | `yellowey.preferences.v1`       |
| Last selected date | `app/session`                                  | `yellowey.session.v1`           |
| Window geometry    | `src-tauri/src/window_state`                   | `window-state.json`, config dir |
| Login item         | macOS, read through `platform/tauri/loginItem` | none in the application         |

With `restoreSession` on, the calendar starts on the stored date in the startup view; otherwise, and for a missing or invalid value, on today. The date is written 500 ms after the last change and when the window loses focus or closes. Nothing else about the session is stored.

Window geometry is captured and applied natively while restoration is on; turning it off deletes it and leaves the open window as it is. On launch the window is moved onto the monitor it overlaps most (the primary one if none) and clamped to its work area; maximized and fullscreen are reapplied. `useWindowRestoreSync` passes the preference to the native layer at startup, so both copies agree.

Launch at login uses `SMAppService.mainApp` (macOS 13 or later). The registration state is read when Settings opens and when the window regains focus, and changes only on the user's action. A registration that awaits approval in System Settings shows as off with an explanation. Both desktop controls are hidden on iOS and in the browser.

## Sidebar panels

`useSidebarLayout` exposes `panel` (`calendar` or `settings`) and `settingsSection`, both session state only. `AppShell` stays generic: it renders the `sidebar` slot, a `page` slot, and the `sidebarWorkspace` and `statusbarActive` flags. On desktop `CalendarSidebarPanels` swaps the contents of the sidebar and renders the footer navigation; opening a panel expands a collapsed sidebar. Below the compact breakpoint the sidebar is not rendered; the same `CalendarPanelContent` fills the `page` slot (a non-modal layer over the workspace, which stays mounted and `inert`) and `openPanel` leaves the persisted layout alone. Escape returns to the calendar and focuses `#main-content` if focus was lost.

### Settings

`features/settings/settingsSections.ts` is the typed list of sections. `SettingsPanel` owns the layout: section navigation beside the content of the selected section, which scrolls independently. When the panel is narrower than 440px (a container query) it shows the section list and the section as separate pages. While Settings is open the sidebar is widened without changing the persisted sidebar width (see [design system](design-system.md#responsive-thresholds)) and cannot be resized.

The search field spans the Settings workspace and indexes static control metadata and the complete generated shortcut reference without mounting inactive sections or reading account data. Results are filtered by platform and update availability. Selecting a result opens its section, scrolls to the control, focuses it without changing its value and highlights it briefly. The Updates section is listed only where updates are supported. Changelog (from About) and conflict review (from an account's unresolved-conflict action) replace the section content and return to it. Keyboard shortcuts opens Settings → Keyboard.

The panel is marked `data-keyboard-isolated`: calendar bindings, hint sessions and count prefixes ignore keys from inside it, while Escape, native keyboard navigation and application shortcuts keep working. Search and its results also stop application shortcut dispatch while focused, preventing typed or navigated search input from invoking a calendar command.

On macOS, `tauri.macos.conf.json` supplies the overlay title bar and native traffic-light position. `AppShell` reserves their area and provides a noninteractive drag region; the expanded sidebar and collapsed toolbar state each expose one sidebar toggle. The `macos-window-drag` capability grants only `core:window:allow-start-dragging` to the main window on macOS. Base and iOS window configuration keep the normal decorated title bar and safe-area layout.

Compact layouts hide the status bar until something needs it: a Visual mode, a pending count or sequence, event focus scope or the command line (`data-active`). The command input sits above the keyboard because the shell already shrinks by `--keyboard-inset`.

## Native menu

macOS only (`#[cfg(target_os = "macos")]`, `src-tauri/src/menu.rs`), built with the Tauri 2 menu API: Yellowey (About Yellowey Calendar, Settings… `Cmd+,`, Hide, Hide Others, Show All, Quit), File (New Event), Edit (Undo, Redo, Cut, Copy, Paste, Select All, all predefined native items), View (Day, Week, Month, Today, Toggle Sidebar), Window (Minimize, Zoom, Close) and Help (Keyboard Shortcuts, GitHub Repository). Rust emits the `menu-action` event to the main window with one of eight allowlisted identifiers; `platform/tauri/nativeMenu.ts` maps each identifier to a `CommandId` and drops anything else. The GitHub item is handled in Rust. The default capability grants `core:event:allow-listen` and `core:event:allow-unlisten`; the macOS-only drag capability is separate. The listener is subscribed in an effect and unsubscribed in its cleanup, which keeps React StrictMode double mounts to one live subscription. iOS and other targets compile without the menu module.

`open_repository` is a no-argument command that opens the fixed repository URL with the platform opener (`open` on macOS). It is not a generic URL opener. Where no opener exists (iOS) the Settings link falls back to the anchor's default navigation.

## Calendars and accounts

- Calendar visibility and color are local presentation state. Hiding a calendar never removes its events. A first local `Personal` calendar remains the default after migration.
- Calendar sidebar actions are capability-aware: local calendars can be created, renamed, recolored and deleted; Google calendars expose only local visibility/color and writable-default actions. Local deletion confirms event removal, preserves at least one local calendar, and repairs the default in the same SQLite transaction. It never issues provider deletion requests.
- Native calendar initialization returns explicit loading and failure states. The frontend does not manufacture `Personal` when SQLite cannot be read. The migration repairs a missing or non-writable default without resetting preferences or event identities.
- Sidebar visibility controls use a 16px calendar-colored indicator inside a 32px keyboard-accessible target.
- Calendar event drafts, all-day previews, and drag/reschedule previews use the same normalized calendar color as saved events; focus and selection outlines remain independent.
- Settings composition stays in `features/settings`; account operations stay in `features/accounts`. The account controller is provided above the calendar panel switch, so authorization and in-flight work survive Settings navigation. The repository owns typed account operations and subscriptions; `platform/tauri` owns IPC names and native event listeners.
- Accounts uses a flat provider row with a local Google mark, separate identity and connection/sync status (Connected, Partially synced, Offline, Needs attention or Reconnect required, with failing calendars, unsent changes and conflicts counted separately), direct Sync now action, and a destructive Disconnect action in the shared icon dropdown. Reconnect is bound to the stored provider subject and rejects a different Google identity before replacing credentials.

## Dates

- `shared/dateFormat.ts` owns `DATE_FORMATS` (DD, MM and YYYY in day-first, month-first or year-first order, joined by `.`, `/` or `-`), display and strict parsing. Parsing accepts only the selected order and separator and never rolls a date over. The date picker pads single-digit days and months before parsing, except for YYYY-MM-DD. It also always accepts `YYYY-MM-DD`, and under that format a dotted date whose day and month order is not ambiguous. Preferences affect display and typed input only; stored dates, IPC and provider payloads stay ISO, and `:goto` takes `YYYY-MM-DD`.
- `shared/calendarDate.ts`: local calendar-day arithmetic.
- `shared/dateKeys.ts`: keyboard movement in date grids.
- `events/utils/eventDate.ts`: timestamp validation, wall-clock to ISO (rejects DST gaps and overlaps), UTC date-only arithmetic.
- `events/utils/eventRange.ts`: occurrence and ordering rules.

Date-only values (`YYYY-MM-DD`), local wall-clock time and absolute timestamps are different types. Nothing converts between them implicitly, and all-day end dates are exclusive.

## Development preview

In development only (`import.meta.env.DEV`), `App` reads the `preview` query parameter: `http://localhost:1420/?preview=components` opens the lazy-loaded component showcase and `?preview=app-info` the application information screen. Neither branch exists in a production build.

## iOS shell

`src-tauri/src/lib.rs` disables WKWebView content inset adjustment on iOS so CSS `env()` safe areas are applied once, by `AppShell`.

`src-tauri/Info.ios.plist` declares `UIApplicationSceneManifest`. Without it the tao window keeps portrait safe-area insets after rotation.
