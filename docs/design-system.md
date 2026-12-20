# Design system

The design system lives in `src/design-system`: tokens, global styles, shared components and typography. It never imports features and never reads preferences; features pass values such as `dateFormat` in.

## Tokens and theme

`tokens.css` is the source of truth for type, spacing, radii, control sizes, interaction states, overlay shadow and motion. Colors come from `config/themes.json`, which holds a light and a dark palette for every theme: surfaces, text, borders, accent, status colors and event colors. `global.css` maps the tokens to Tailwind 4 with `@theme inline`. Use semantic utilities (`bg-background`, `text-primary`, `border-border`, `rounded-control`) and keep generated class names static so Tailwind can detect them.

## Themes

The themes are Default, Dracula, Catppuccin, Nord, Gruvbox, Solarized and Tokyo Night. Each pairs a light and a dark variant, so the color mode keeps its meaning: `light` and `dark` choose the variant and `system` follows `prefers-color-scheme`, which is the default.

- `scripts/themes` validates the manifest and generates the CSS as the virtual module `virtual:dayctl-themes.css`; nothing generated is committed. An incomplete palette, unsafe value or missing license fails the build and tests.
- `PreferencesProvider` sets `data-theme-family` (the theme id) and `data-theme` (`light`, `dark` or `system`) on the document root, and nothing else writes them. Switching only changes CSS variables, so nothing remounts. The generated rules match any element with these attributes, not only the root. Before the first render the Default palette applies and native form controls use the matching `color-scheme`.
- `design-system/themes/themes.ts` is the typed registry. Theme ids are stable stored values. Do not rename them. An unknown stored id falls back to Default, whose id is `default`.
- Settings previews are decorative markup in a container with its own `data-theme-family`, so they use the same variables as the application and never mount calendar components.
- Every palette must keep body text, status colors, event text and the accent foreground at 4.5:1 and the current-time line at 3:1, and primary text must stay readable on selected calendar events. `themes.test.ts` checks every theme in both variants.
- Palettes other than dayctl come from open-source projects. Each manifest entry names its source and license, and the notices in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md#interface-theme-palettes) must carry the attribution. `pnpm licenses:check` fails otherwise.
- To add a theme, add a manifest entry with both palettes, a `source` and a notices entry. Add a stable id once and never reuse it.

## Typography

`config/fonts.json` lists the interface fonts: the default, the bundled fonts, and for each its `id`, `label`, `fallback` (`sans` or `mono`) and, for bundled fonts, `family` and npm `package`. `scripts/fonts` validates the manifest and generates the `@font-face` rules and `data-font` selectors as the virtual module `virtual:dayctl-fonts.css`; nothing generated is committed. An invalid manifest or missing asset fails the build and tests.

- Components use `--font-family-sans` and `--font-family-mono`. A selected font replaces the sans token. A `mono` font (JetBrains Mono) replaces both, so command input and shortcuts stay monospace.
- Bundled fonts are variable WOFF2 files with Latin and Latin Extended coverage and no italics. Other glyphs fall back to the system font.
- Faces use `font-display: block`. `applyFont` switches `data-font` only after the next font loads and ignores a superseded choice. Only the selected font is requested.
- To add a font, add a manifest entry, an exact-version dependency and a reviewed entry in `scripts/licenses/policy.mjs`.

## Motion

Motion durations and easings are tokens (`--motion-duration-*`, `--motion-easing-*`). The `motion` preference is `system`, `on` or `off` and is written to `data-motion`. Every duration resolves to 0ms when it is `off`, or when it is `system` and `prefers-reduced-motion` is set; `on` overrides the system setting. `global.css` also removes animations and transitions that do not use a token. JavaScript-driven motion (pager settling, smooth scrolling) asks `shared/motion.ts`.

New motion must use a token, and no action may wait for an animation to finish. Popovers fade in over `--motion-duration-overlay` and sheets slide in over `--motion-duration-sheet`. Neither has an exit animation.

`SearchField`, `NavigationIndicator` and `ResizeHandle` are the shared controls for search, sliding selection and resizable panels. Exclusive choices use `Select`.

## Components

Use the typed components in `src/design-system/components`. Radix provides keyboard-managed controls, popovers and dialogs. Keep variants and sizes in shared classes: `ds-field`, `ds-popover`, `ds-menu-item`, `ds-option`, `ds-event`.

- `Button` has `accent`, `neutral`, `quiet` and `danger` variants and `compact`, `regular` and `touch` sizes. `IconButton`, `Switch` and `Checkbox` require an `aria-label`.
- `Select` is a Radix value listbox, not a menu. With `showShortcuts`, typing an option's shortcut while open selects it; multi-key shortcuts such as `g2` match within one second.
- `DropdownMenu` accepts a labeled button or an accessible icon trigger. `Dialog` keeps its default Close action; dialogs with a custom footer set `showCloseButton={false}` and use `onCloseAutoFocus` when the trigger may no longer exist.
- `ContextMenu` is a controlled menu opened at a point, with icons, shortcut hints, separators and a destructive style. It opens in `--motion-duration-menu-enter` and closes in `--motion-duration-menu-exit`; both are zero when motion is off.
- `DatePicker` holds ISO date-only strings. Browsing months or years never calls `onChange`; only picking a day or Today does. `dateFormat` controls the numeric display and manual entry.
- `TimePicker` values are `HH:mm`. In `12h` format it also accepts input such as `9:30 pm`, `9p` or `12am` (12 AM is 00:00). Invalid or partial input stays in the field, marks it invalid, blocks submission and leaves the committed value unchanged. The field is one tab stop.
- `inputLocked` blocks manual changes without removing a required field from native validation. `openOnEnter` lets Enter open a locked picker. `preserveDraftOnEscape` lets the containing editor handle Escape while an invalid draft stays; standalone pickers reset invalid drafts.
- Escape returns focus to the picker field. Outside clicks and Tab never steal focus from their destination.
- Editable fields use the `ds-field` convention: no resting border, a neutral background on keyboard focus, semantic invalid and disabled states, and a forced-colors focus fallback. `data-field-variant="inline"` gives transparent property controls.
- The calendar visibility toggle (a calendar-colored 16px indicator in a 32px target) is local to the calendar sidebar and does not change the shared `Checkbox`.

## Layout and accessibility

- Controls have no visible border except in forced-colors mode. Only hour and week rows keep a line. Popovers use shadow, with a border in forced-colors mode.
- Compact layout means `width <= 768px` or `height <= 500px`. It is defined in the `compact` variant in `global.css`, `shared/useCompactLayout.ts` and `AppShell.css`; change them together. Calendar density follows the calendar container width (600px).
- The sidebar is 200 to 380px wide (default 256). While Settings is open and the window is at least 1100px wide, it has its own width of 360 to 760px (default 540), always leaving 480px for the calendar. Both widths are stored separately; double-clicking the separator resets the visible one. Narrower windows keep the sidebar width and show one Settings page at a time.
- Compact layouts show a 56px create button at the bottom right and reserve 80px of scroll space under content. Coarse-pointer utilities raise targets to the touch size.
- On iOS the native shell disables WebView content inset adjustment, so `AppShell` is the only place that applies safe-area insets.
- Hover must never be the only way to reach an action. Keep keyboard access, reduced-motion behavior and every theme in both variants working. Fonts and assets stay local.
- Plain Tailwind utilities handle ordinary layout, spacing, type and color. Component CSS files exist only for what utilities cannot express: viewport and safe-area fallbacks (`AppShell.css`), month row sizing (`MonthView.css`), time grid geometry and the draft block (`TimeGrid.css`), and the pager track (`CalendarPager.css`).

## Calendar surfaces

Views are `day`, `2` to `6` days, `week` and `month`. Behavior, ownership and persistence of gestures are in [frontend](frontend.md#calendar-interactions). The visual rules are:

- `ds-event` is the shared event surface for the time grid, all-day row and month. It derives fill and text from the calendar color in OKLCH with a fixed lightness per color mode, and falls back to a mix with the background and primary text where `oklch(from …)` or `light-dark()` is unsupported. Stored colors are never changed. Selected and focused events get a separate focus outline. The Timeline keeps a dot and a subtle selected background.
- During a drag, the source is dimmed and the preview keeps the event's calendar color. An invalid drop target says it cannot be dropped. A completed move or resize does not open the event.
- The draft block has a dashed focus outline over a light mix of the calendar color, with the live title and time range. It has one segment per visible day, and a dashed chip per week row in Month and the all-day row.
- Week and 2 to 6 day views draw 1px `--border` day separators that take no layout space and no pointer events. Day view has none.
- The event popover is 22rem wide (bounded by the viewport) and 8px from the anchor. It flips and shifts, with no arrow or backdrop. The sheet sits above the keyboard inset with safe-area padding and a dimmed backdrop, and dismisses by tapping outside, not by swiping.
- The editor is one compact column of icon rows. Event details show only filled fields.
- After a save, a notice offers Undo. Failures are announced as alerts.

- Sidebar sections can be reordered by dragging a header, with Alt+Arrow Up and Down on it, or from the sidebar context menu, which also hides, shows, collapses and resets sections. Settings does not repeat this list. A move among visible sections places the dragged one where the target was; hidden sections keep their order relative to the others.
- The sidebar footer shows the synchronization state of connected accounts only when it is known, plus sidebar customization, Calendar and Settings.
- The mini calendar shows up to three calendar-colored dots per day for visible calendars.
- The toolbar shows the time covered by timed events in the visible days, counting overlaps once. It is hidden in Month and in windows narrower than 1180px.

## Keyboard interface

- The status bar shows the mode label (`NORMAL`, `VISUAL`, `VISUAL LINE`, `INSERT`, `COMMAND`, plus `· EVENTS` inside event focus) in a button that toggles Vim mode, a fixed-width pending-key readout, and context hints derived from the binding registry. Hints are hidden on narrow screens.
- The cursor is a `--focus-ring` outline over a faint accent fill: one 15-minute slot in timed views and an inset ring on the selected day in Month. It is `aria-hidden` and hidden when Vim mode is off or the editor is open. Keyboard selection reuses the dashed draft preview.
- The command line replaces the hints, has a `:` prefix and monospace text, shows errors in `--danger` and suggestions in a listbox above the bar. Calendar input renders in the status bar and event-editor input in the overlay footer. Both use the typed `CommandLine` control with combobox and listbox semantics, and each feature owns its command definitions.
- Settings → Keyboard lists shortcuts generated from calendar and editor bindings, application shortcuts and command definitions. Settings search preserves Vim key case, announces the result count and focuses the matching control.
- Settings is a split view: search and section navigation on the left (152 to 248px, default 188, resizable and stored separately), page title, description and grouped rows on the right. A single indicator slides to the selected section and the page enters with a short vertical slide. Search results replace the navigation list. Accounts separates accounts with dividers, each with provider, identity, synchronization state and actions, and has one Add account button.
- About shows the application icon and version, update status where updates are supported, release notes, the repository and the bundled license texts.

## Overlays

- The update snackbar is non-modal and appears only for minor and major releases that need approval. Settings owns check, download, progress, retry and install. Release notes render as plain text, and dismissal is scoped to the detected version.
- Event search and the command palette share one Radix Dialog with grouped, scrollable options and calendar-color markers. The active option stays in `aria-activedescendant` and arrow keys do not move DOM focus. Loading and store errors are announced without disabling command results. On compact layouts the result list accounts for safe-area and keyboard insets.

## Brand

The product name is `dayctl`, always lowercase. Brand colors are amber `#F5BF42`, graphite `#1C1C1A` and ivory `#F8F5EC`; brand material is set in JetBrains Mono. The application fonts stay configurable.

The mark is an asymmetrical jelly silhouette carrying calendar dots. Monochrome and vector uses take a flat version.

`assets/branding/app-banner.png` is the README banner. `assets/branding/app-icon.png` has no clean transparent background, so the platform icons in `src-tauri/icons` are the usable originals. A new master is a 1024×1024 PNG with a transparent background saved to that path. Regenerate every platform icon from it with `pnpm tauri icon assets/branding/app-icon.png`, copy `src-tauri/icons/ios` over the Apple `AppIcon.appiconset`, and check padding and the 16 and 32 px sizes. `logo.svg` and `wordmark.svg`, with `-light` and `-dark` variants where needed, belong in the same directory once drawn.
