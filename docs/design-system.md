# Design system

## Tokens and utilities

`src/design-system/tokens.css` is the source of truth for palette, type, spacing, radii, control sizes, status colors, and event colors. Keep semantic values there. `global.css` maps them with Tailwind 4 `@theme inline`; use semantic utilities such as `bg-background`, `text-primary`, `border-border`, and `rounded-control` in components. Keep generated utility names static so Tailwind can detect them.

The system theme follows `prefers-color-scheme`. The `appearance` preference sets `data-theme="light"`, `"dark"`, or `"system"` on the document root; nothing else writes it. System remains the application default, and native form controls use the matching `color-scheme`.

## Typography

`config/fonts.json` is the one list of interface fonts: the default, the bundled subsets, and per font its `id`, `label`, `fallback` (`sans` or `mono`) and, for a bundled font, `family` and npm `package`. `design-system/typography/fonts.ts` exposes it to the application; `scripts/fonts` validates it and generates the `@font-face` rules and `data-font` selectors as the virtual module `virtual:yellowey-fonts.css`, so nothing generated is committed. An invalid manifest or a missing asset fails the build and tests.

`tokens.css` holds the system stacks (`--font-family-system-sans`, `--font-family-system-mono`); `--font-family-sans` and `--font-family-mono` are what components use. A selected font replaces the sans token. JetBrains Mono, a `mono` font, replaces both, so command input and shortcut notation stay monospace under every choice.

Bundled fonts are variable WOFF2 files with Latin and Latin Extended coverage, normal style only; the interface uses no italics. Other glyphs fall back to the system. Faces use `font-display: block`, and `applyFont` switches `data-font` only after the next font has loaded, ignoring a superseded choice. Only the selected font is requested.

Adding a font takes a manifest entry, an exact-version dependency and a reviewed entry in `scripts/licenses/policy.mjs`. Font identifiers are plain strings, so a later source of definitions does not change preferences or settings.

## Motion

`tokens.css` defines `--motion-duration-fast` (100ms), `-normal` (150ms), `-slow` (240ms), the component durations `-overlay` (120ms), `-sheet` (160ms) and `-highlight` (1200ms), and `--motion-easing-standard` and `-enter`. Every duration resolves to 0ms when `data-motion="off"` or under `prefers-reduced-motion`; the system setting wins over the preference. Tailwind `transition-*` utilities default to the normal duration.

The `animationsEnabled` preference sets `data-motion="on"` or `"off"` on the document root. `global.css` also cuts any animation or transition that does not use a token, so loading spinners become static icons beside their status text. JavaScript-driven motion (pager settling, smooth scrolling) asks `shared/motion.ts`. New motion must use a token, and nothing may wait on an animation to finish an action.

## Components and interactions

Use the typed components in `src/design-system/components`. Editable fields use the shared `ds-field` convention: no resting border, a distinct neutral background on keyboard focus, semantic invalid and disabled states, and a forced-colors focus fallback. Use `data-field-variant="inline"` for transparent property controls; standalone fields use the muted surface. Keep variants and sizes in shared component classes, and retain Radix for keyboard-managed controls and anchored popovers.

## Shared controls

| Component                                        | API                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                                         | `variant` accent, neutral, quiet, danger; `size` compact, regular, touch                                                                                                                                                                                                                               |
| `IconButton`                                     | `icon`, required `aria-label`, `size`                                                                                                                                                                                                                                                                  |
| `Input`                                          | native input props                                                                                                                                                                                                                                                                                     |
| `Switch`, `Checkbox`                             | Radix props, required `aria-label`                                                                                                                                                                                                                                                                     |
| `Select`                                         | `value`, `options` (`value`, `label`, `shortcut?`, `disabled?`, `indicator?`), optional labeled `groups`, `onChange`, `label`, `placeholder?`, `size` compact or regular, `disabled`, `invalid`, `showShortcuts`                                                                                       |
| `DatePicker`                                     | `value` and callbacks use ISO date-only strings; `dateFormat` controls numeric display, `displayValue` preserves contextual labels; also `label`, `variant`, `minDate`, `maxDate`, `disabled`, `invalid`, `errorMessage`, `locale`, `weekStart`, `inputLocked`, `openOnEnter`, `preserveDraftOnEscape` |
| `TimePicker`                                     | `value` (`HH:mm`), `onChange`, `label`, `format` 24h or 12h, `disabled`, `invalid`, `inputLocked`, `openOnEnter`, `preserveDraftOnEscape`                                                                                                                                                              |
| `DropdownMenu`, `Dialog`, `Tooltip`, `Separator` | Radix wrappers                                                                                                                                                                                                                                                                                         |

`Select` is a Radix value listbox, not a menu. Optional groups render semantic group labels and keep each option's label as the selected value; an optional indicator can show a small visual cue without changing the accessible name. With `showShortcuts`, typing an option's shortcut while open selects it; multi-key shortcuts such as `g2` are matched within one second.

`DropdownMenu` accepts either a labeled Button trigger or an accessible icon trigger. Its item model supports disabled, separated and destructive actions while retaining Radix focus and keyboard behavior. `Dialog` keeps its default Close action for existing consumers; custom-footer dialogs can set `showCloseButton={false}` and use `onCloseAutoFocus` when the triggering control may no longer exist.

`DatePicker` holds date-only values as ISO strings. `dateFormat` is passed by application features; design-system code does not read preferences. Browsing months or years never calls `onChange`; only picking a day or Today does. The year list is limited to 60 years either side of the shown year, clipped to the constraints.

`TimePicker` accepts manual time entry and presents one list of selectable times. With `format="12h"` it shows `9:30 AM`, accepts `9:30 pm`, `9p` or `12am` (12 AM is 00:00, 12 PM is 12:00) as well as 24-hour entries; the value stays `HH:mm`. Invalid or partial input stays in the field, marks it invalid, blocks form submission and leaves the committed value alone. The field is the picker's single tab stop; Tab and Shift+Tab continue normal focus movement.

`DatePicker` manual entry accepts the selected numeric display format. Calendar date values and callbacks remain ISO date-only strings. Escape returns focus to the editable field; outside interaction and Tab navigation do not steal focus from their destination.

`inputLocked` prevents manual changes without removing a required field from native form validation. `openOnEnter` enables Enter-to-open for a locked picker. `preserveDraftOnEscape` lets a containing editor handle Escape while retaining an invalid manual draft; standalone pickers reset invalid drafts by default.

Calendar visibility uses a calendar-colored 16px indicator inside a 32px button target. Keep this control local to the calendar sidebar; it does not change the shared `Checkbox` appearance.

Shared classes: `ds-field` (editable fields and triggers), `ds-popover`, `ds-menu-item`, `ds-option`.

Use compact controls on desktop where density helps. Coarse-pointer utilities raise targets to the touch size. Preserve safe-area insets in the application shell. Hover styles must not be required for actions. Respect reduced-motion preferences and keep fonts and assets local.

## Borderless and compact layout

Controls carry no visible border. Buttons use surface color; their transparent border only appears in forced-colors mode. Only hour and week rows keep a line, for alignment. Popovers use shadow, with a border in forced-colors mode.

The `compact:` variant covers narrow (`<= 768px`) and short (`<= 500px` high) viewports. `TimeGrid` density follows its container width. On iOS the native shell disables WebView content inset adjustment, so `AppShell` is the only place that applies safe-area insets.

## Responsive thresholds

Compact is `width <= 768px` or `height <= 500px`. It appears in the `compact` variant (`global.css`), `shared/useCompactLayout.ts` and `AppShell.css`; change them together. Calendar density follows the calendar container (`600px`). While Settings is open the sidebar is 520px from 1100px window width. Narrower windows keep the sidebar width, so Settings shows one page at a time and the calendar keeps its room.

Compact layouts show a 56px create button at the bottom right and reserve 80px of scroll space under content.

## Calendar views and gestures

Views are `day`, `2`-`6`, `week` and `month`. Keys `d`, `g2`-`g6`, `w`, `m` select them; digits are counts. Custom ranges start at the anchor date; Week follows the configured week start. Main calendar pointer, wheel and touch gestures preserve horizontal displacement after release. Crossing a full page updates the navigation period and rebases the three-page window. Toolbar and keyboard period commands remain discrete.

- Desktop: drag an event by any segment to move it, drag the top edge of its first segment or the bottom edge of its last to resize, drag empty time across days to create. Drag in the all-day row or in Month to create a date range.
- Touch: hold an event for Edit, Resize and Delete; hold and move to drag it; hold empty time, the all-day row or a Month day, then move, to create a range. Resize shows touch-sized handles until the next tap or swipe.
- The source is dimmed and the preview shows the proposed times without a strong shadow. An invalid destination says it cannot be dropped.
- After a save a notice offers Undo; failures are announced as alerts.
- Keyboard users reschedule through the editor.
- A completed move or resize does not open the event.

See [frontend.md](frontend.md#calendar-interactions) for ownership and persistence.

## Events and event overlay

- `ds-event` is the shared event surface (time grid, all-day row, month): a soft mix of the calendar display color, a 2px calendar-color bar, and primary text. Selected and focused events take a separate focus-colour outline. The Timeline keeps its dot and subtle selected background.
- Draft block: dashed focus outline over a light mix of the selected/default calendar color, with live title and time range, one segment per visible day ("10:00 –", "– 14:15" on the continuing edges); a Month or all-day draft is a dashed chip per week row. Drag and resize previews retain the event calendar color; the dragged source is dimmed.
- Day separators: 1px `--border` pseudo-elements in header, all-day and timed columns of Week and 2–6 days. They take no layout space and no pointer events. Day view has none.
- Popover: 22rem (viewport bound), 8px beside the anchor, flips and shifts, no arrow or backdrop. If neither side has room it overlaps a wide anchor.
- Sheet: bottom aligned above the keyboard inset, safe-area padding, dimmed backdrop, tap outside to dismiss. No swipe-to-dismiss.
- Editor is one compact column with icon rows. Details show only filled fields.
- Motion: 120ms fade with 4px rise (popover), 160ms slide (sheet). No exit animation. See [Motion](#motion).

## Intentional CSS

- `AppShell.css` keeps viewport-height fallback and safe-area environment values.
- `MonthView.css` keeps four-, five-, and six-week row sizing, selected-day color mixing, and the final-column border rule.
- `TimeGrid.css` keeps day separators, the draft block, runtime column and gutter sizing, hour slot geometry, scroll behavior, and pseudo-element grid/current-time indicators.
- `CalendarPager.css` keeps the three-page track.
- `global.css` owns field hover and focus states so custom editor fields and shared controls stay consistent. It also owns `ds-event` and the overlay entry animations.

Ordinary component layout, spacing, type, borders, colors, and states use Tailwind utilities.

## Keyboard interface

- Status bar: the mode label (`NORMAL`, `VISUAL`, `VISUAL LINE`, `INSERT`, `COMMAND`, plus `· EVENTS` inside event focus) in a button that toggles Vim mode, a fixed-width pending-key readout so typing a count never shifts the layout, and context hints derived from the binding registry. Hints are hidden on narrow screens.
- Cursor: a `--focus-ring` outline over a faint accent fill, one 15-minute slot tall in the selected column of timed views and an inset ring on the selected day in Month. It is `aria-hidden`; the mode label carries the state. It is hidden when Vim mode is off or the editor is open.
- Keyboard selection reuses the dashed draft preview of drag-to-create.
- Command line: replaces the hints in the status bar, `:` prefix, monospace, errors in `--danger` in a status region, suggestions in a listbox above the bar.
- Command lines share the typed `CommandLine` control and keep command definitions in their owning feature. Calendar input is rendered in the status bar; event-editor input stays in the overlay footer. Both provide combobox/listbox semantics, keyboard and pointer completion, and context-specific parsing.
- Shortcut reference: Settings → Keyboard, generated from calendar/editor bindings, application shortcuts and command definitions. Global Settings Search uses the shared `Input` and `IconButton`, preserves Vim key case and announces the result count. Selecting a result navigates to its section and focuses the matching control or shortcut.
- Sidebar panels: `SidebarPanelHeader` is shared by Calendar and Settings. The footer navigation holds Calendar and Settings icon buttons with a native tooltip (`title`) and `aria-current="page"` on the active one.
- Settings: a 176px section navigation (34px rows, 16px icons, `accent-subtle` on the current section) beside the section content, with an 18px section heading, 13px labels and flat groups separated by subtle rules. Accounts is a flat list with provider identity, connection and sync status, direct synchronization, and secondary account actions in the shared dropdown. Avoid account cards and status badges.

## Updates

The update snackbar is non-modal and uses shared buttons. It appears only for approval-required minor and major releases; automatic patch downloads stay quiet. Settings owns check, download, progress, retry and explicit install actions. Release notes are rendered as plain text. The snackbar dismissal is scoped to the detected version.

## Global search

Global search uses a focused Radix Dialog with a compact search input, grouped scrollable options, calendar-color markers, and a close action sized for touch. The selected option remains in the input's `aria-activedescendant`; arrow navigation does not move DOM focus, and the active option scrolls within the result list. Loading and event-store errors are announced without disabling available command results. On compact layouts the result viewport accounts for safe-area and software-keyboard insets. The toolbar uses an icon-only action with a shortcut tooltip on desktop and a touch-sized icon action on compact layouts.
