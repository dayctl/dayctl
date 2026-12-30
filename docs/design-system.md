# Design system

The design system lives in `src/design-system`: tokens, global styles, shared components and typography. It never imports features and never reads preferences; features pass values such as `dateFormat` in.

## Tokens and theme

`tokens.css` is the source of truth for type, spacing, radii, control sizes, interaction states and overlay shadow; motion tokens are in `motion.css`. Spacing and control sizes are multiplied by `--density-scale`, which `data-density` sets to 0.875, 1 or 1.125. Radii derive from `--radius-base`, which the corner radius preference writes in pixels. With `data-accent="custom"`, `--accent-custom` replaces the theme accent and the subtle and foreground accents are derived from it, so a custom accent keeps a readable foreground. The accent `system` resolves to the macOS accent, and to the theme accent where macOS does not provide one. With `prefers-contrast: more`, borders use `--border-strong` and secondary text uses `--text-primary`. Colors come from `config/themes.json`, which holds a light and a dark palette for every theme: surfaces, text, borders, accent, status colors and event colors. `theme.css` maps the tokens to Tailwind 4 with `@theme inline`. `global.css` only imports the design system files and defines the `short` and `compact` variants. Use semantic utilities (`bg-background`, `text-primary`, `border-border`, `rounded-control`) and keep generated class names static so Tailwind can detect them.

## Sidebar material

`data-sidebar-material="translucent"` makes the document and the expanded sidebar transparent so the native material behind the web view shows through. `useSidebarMaterial` is the only writer. It sets the attribute after the native call succeeds and removes it before the material is turned off, so a failure leaves the sidebar solid.

| Preference  | Result                                                                            |
| ----------- | --------------------------------------------------------------------------------- |
| Automatic   | Translucent with the Default theme, solid with other themes and Increase Contrast |
| Solid       | Always solid                                                                      |
| Translucent | Translucent with every theme; themes other than Default tint the material         |

Reduce Transparency, a platform without the material and the compact layout are always solid. The calendar and the toolbar keep an opaque background, and so do settings pages while the window is active. Do not imitate the material with `backdrop-filter`.

The material is `NSVisualEffectView` with the sidebar material. Liquid Glass (`NSGlassEffectView`, macOS 26 and later) is not used: Apple intends it for controls that float above content, and here the calendar is one web view, so glass could only sit behind it as a background.

## Themes

The themes are Default, Dracula, Catppuccin, Nord, Gruvbox, Solarized and Tokyo Night. Each pairs a light and a dark variant, so the color mode keeps its meaning: `light` and `dark` choose the variant and `system` follows `prefers-color-scheme`, which is the default.

- `scripts/themes` validates the manifest and generates the CSS as the virtual module `virtual:dayctl-themes.css`; nothing generated is committed. An incomplete palette, unsafe value or missing license fails the build and tests.
- `useAppearanceTokens` sets `data-theme-family` (the theme id), `data-theme` (`light`, `dark` or `system`), `data-density`, `data-event-style`, `data-grid-lines`, `data-accent`, `data-motion`, `data-drag-tilt` and `data-reduce-transparency` on the document root, and nothing else writes them. Light and dark themes are chosen separately, so `data-theme-family` follows the resolved color mode and `applyTheme` watches `prefers-color-scheme` while the mode is `system`. Switching only changes CSS variables, so nothing remounts. The generated rules match any element with these attributes, not only the root. Before the first render the Default palette applies and native form controls use the matching `color-scheme`.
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

`motion.css` owns every duration and easing. A small scale (`--motion-fast` 100ms, `--motion-standard` 160ms, `--motion-smooth` 220ms, `--motion-spring` 320ms) feeds semantic tokens, and components use only the semantic ones.

| Token `--motion-duration-*` | Scale            | Used for                                       |
| --------------------------- | ---------------- | ---------------------------------------------- |
| `feedback`                  | fast             | Hover and press                                |
| `selection`                 | standard         | Sliding indicators and selected states         |
| `overlay`, `overlay-exit`   | standard, fast   | Popovers, menus, tooltips and dialogs          |
| `panel`                     | smooth           | Sheets and opening or closing panels           |
| `navigation`                | smooth           | The directional slide between calendar periods |
| `lift`, `settle`            | standard, smooth | Picking up an item and landing after a drop    |
| `create`, `remove`          | smooth, standard | An event appearing or disappearing             |
| `complete`                  | spring           | A checkbox pop with its checkmark drawn        |
| `highlight`                 | spring × 4       | Pointing out a setting found by search         |

| Token `--motion-easing-*` | Used for                                                  |
| ------------------------- | --------------------------------------------------------- |
| `standard`                | State changes and cancelled drags                         |
| `enter`, `exit`           | Things arriving and leaving                               |
| `spring`                  | One slight overshoot for drops, new events and completion |

- CSS motion uses the classes `ds-pressable`, `ds-overlay-enter`, `ds-backdrop-enter`, `ds-sheet-enter`, `ds-enter` and `ds-check-enter`, or a transition with the tokens.
- Scripted motion uses `shared/motion.ts`. `playMotion(element, keyframes, role, easing)` runs a Web Animation with the tokens of a role and returns `null` when motion is off. `readMotion` returns the same values for code that drives its own transition. Production builds may write a duration in seconds, so do not parse the tokens elsewhere.
- Animate `transform`, `translate`, `scale` and `opacity`. No action may wait for an animation to finish, and nothing may delay pointer-following.
- The `motion` preference is `off`, `subtle`, `balanced` (the default) or `playful` and is written to `data-motion`. An intensity changes only durations, the spring curve and the lift tokens `--drag-lift-scale`, `--drag-lift-shadow` and `--drag-tilt-angle`. It never changes drag thresholds, snapping, paging or when an action takes effect.
- With `off`, or with `prefers-reduced-motion` at any intensity, the scale becomes 0ms and every token follows. `interactions.css` also removes animations and transitions that do not use a token.
- `data-drag-tilt="false"` removes the lean of a dragged event and keeps the rest of the intensity.

`SearchField`, `NavigationIndicator` and `ResizeHandle` are the shared controls for search, sliding selection and resizable panels. Exclusive choices use `Select`, or `SegmentedControl` when there are few options that should stay visible.

## Components

Use the typed components in `src/design-system/components`. Radix provides keyboard-managed controls, popovers and dialogs. Keep variants and sizes in shared classes: `ds-field`, `ds-popover`, `ds-menu-item`, `ds-option`, `ds-event`.

- `Button` has `accent`, `neutral`, `quiet` and `danger` variants and `compact`, `regular` and `touch` sizes. `IconButton`, `Switch` and `Checkbox` require an `aria-label`.
- `Select` is a Radix value listbox, not a menu. With `showShortcuts`, typing an option's shortcut while open selects it; multi-key shortcuts such as `g2` match within one second.
- `DropdownMenu` accepts a labeled button or an accessible icon trigger. `Dialog` keeps its default Close action; dialogs with a custom footer set `showCloseButton={false}` and use `onCloseAutoFocus` when the trigger may no longer exist.
- `SuggestionList` is the listbox under a text field that completes a word. The field keeps focus and handles the keys; the list shows the options, the active one and an empty message. Task creation, task tags and the task filter use it.
- `ContextMenu` is a controlled menu opened at a point, with icons, shortcut hints, separators and a destructive style.
- `DatePicker` holds ISO date-only strings. Browsing months or years never calls `onChange`; only picking a day or Today does. `dateFormat` controls the numeric display and manual entry.
- `TimePicker` values are `HH:mm`. In `12h` format it also accepts input such as `9:30 pm`, `9p` or `12am` (12 AM is 00:00). Invalid or partial input stays in the field, marks it invalid, blocks submission and leaves the committed value unchanged. The field is one tab stop.
- `inputLocked` blocks manual changes without removing a required field from native validation. `openOnEnter` lets Enter open a locked picker. `preserveDraftOnEscape` lets the containing editor handle Escape while an invalid draft stays; standalone pickers reset invalid drafts.
- Escape returns focus to the picker field. Outside clicks and Tab never steal focus from their destination.
- Editable fields use the `ds-field` convention: no resting border, a neutral background on keyboard focus, semantic invalid and disabled states, and a forced-colors focus fallback. `data-field-variant="inline"` gives transparent property controls.
- The calendar visibility toggle (a calendar-colored 16px indicator in a 32px target) is local to the calendar sidebar and does not change the shared `Checkbox`.

## Layout and accessibility

- Controls have no visible border except in forced-colors mode. Only hour and week rows keep a line. Popovers use shadow, with a border in forced-colors mode.
- Compact layout means `width <= 768px` or `height <= 500px`. It is defined in the `compact` variant in `global.css`, `shared/useCompactLayout.ts` and `AppShell.css`; change them together. Calendar density follows the calendar container width (600px).
- The sidebar is 200 to 380px wide (default 256). While Settings is open as a panel and the window is at least 1100px wide, it has its own width of 360 to 760px (default 540), always leaving 480px for the calendar. Both widths are stored separately; double-clicking the separator resets the visible one. Narrower windows keep the sidebar width and show one Settings page at a time.
- Compact layouts show a 56px create button at the bottom right and reserve 80px of scroll space under content. Coarse-pointer utilities raise targets to the touch size.
- On iOS the native shell disables WebView content inset adjustment, so `AppShell` is the only place that applies safe-area insets.
- Do not style descendants through an ancestor's `:focus-within`. WebKit then recalculates the style of the whole window on every focus move. Set an inherited custom property on the element that has `:focus-within` and read it in the descendant.
- Hover must never be the only way to reach an action. Keep keyboard access, reduced-motion behavior and every theme in both variants working. Fonts and assets stay local.
- Plain Tailwind utilities handle ordinary layout, spacing, type and color. Component CSS files exist only for what utilities cannot express: viewport and safe-area fallbacks (`AppShell.css`), window materials (`AppShellWindow.css`), month row sizing and events (`MonthView*.css`), time grid geometry and its events, text, cursor and draft block (`TimeGrid*.css`), and the pager track (`CalendarPager.css`).

## Calendar surfaces

Views are `day`, `2` to `6` days, `week` and `month`. Behavior, ownership and persistence of gestures are in [frontend](frontend.md#calendar-interactions). The visual rules are:

- `ds-event` is the shared event surface for the time grid, all-day row and month. `data-event-style` on the root selects its presentation: `soft` (tinted fill with a colored leading edge), `solid` (calendar-colored fill with a derived contrasting foreground and no edge), `outline` (faint fill with a colored border), `minimal` (a colored marker and no fill) and `classic` (the previous compact surface). `data-dim-past` on the root fades events that carry `data-past`; a selected event is never faded. Text on past events keeps at least 4.4:1 and on selected events at least 4.5:1 with the bundled calendar colors. Event times are shown by container queries when the block has room. Every style derives fill and text from the calendar color in OKLCH with a fixed lightness per color mode, and falls back to a mix with the background and primary text where `oklch(from …)` or `light-dark()` is unsupported. Stored colors are never changed. Selected and focused events get a separate focus outline. The Timeline keeps a dot and a subtle selected background.
- During a move, a copy of the event follows the pointer with a shadow, its new time and a badge with the destination date and time, the source is dimmed and an outline marks the snapped destination; in Month and the mini calendar the destination day is tinted. During a resize, the block follows the pointer and shows its times and duration. An invalid drop target says it cannot be dropped. A completed move or resize does not open the event.
- The draft block has a dashed focus outline over a light mix of the calendar color, with the live title and time range. It has one segment per visible day, and a dashed chip per week row in Month and the all-day row.
- The Day, Week and Month switch is a `SegmentedControl`. A 2 to 6 day view adds its own segment while it is active.
- Today is a filled accent circle and the selected day a neutral circle in every calendar.
- Week and 2 to 6 day views draw 1px `--border` day separators that take no layout space and no pointer events. Day view has none.
- The event popover is 22rem wide (bounded by the viewport) and 8px from the anchor. It flips and shifts, with no arrow or backdrop. The sheet sits above the keyboard inset with safe-area padding and a dimmed backdrop, and dismisses by tapping outside, not by swiping.
- The editor is one compact column of icon rows. Event details show only filled fields.
- After a save, a notice offers Undo. Failures are announced as alerts.

- Sidebar sections can be reordered by dragging a header, with Alt+Arrow Up and Down on it, or from the sidebar context menu, which also hides, shows, collapses and resets sections. Settings → Workspace has the same order and visibility for both workspaces. A move among visible sections places the dragged one where the target was; hidden sections keep their order relative to the others.
- The sidebar footer shows the synchronization state of connected accounts only when it is known, the workspaces in the configured order, and Settings.
- The mini calendar shows up to three calendar-colored dots per day for visible calendars.
- The toolbar shows the time covered by timed events in the visible days, counting overlaps once. It is hidden in Month and in windows narrower than 1180px.

## Keyboard interface

- The status bar shows the mode label (`NORMAL`, `VISUAL`, `VISUAL LINE`, `INSERT`, `COMMAND`, plus `· EVENTS` inside event focus) in a button that toggles Vim mode, a fixed-width pending-key readout, and context hints derived from the binding registry. Hints are hidden on narrow screens.
- The cursor is a `--focus-ring` outline over a faint accent fill: one 15-minute slot in timed views and an inset ring on the selected day in Month. It is `aria-hidden` and hidden when Vim mode is off or the editor is open. Keyboard selection reuses the dashed draft preview.
- The command line replaces the hints, has a `:` prefix and monospace text, shows errors in `--danger` and suggestions in a listbox above the bar. Calendar input renders in the status bar and event-editor input in the overlay footer. Both use the typed `CommandLine` control with combobox and listbox semantics. The calendar definition comes from the command registry and the event editor owns its own.
- Settings → Keyboard lists shortcuts generated from calendar and editor bindings, application shortcuts and command definitions. Settings search preserves Vim key case, announces the result count and focuses the matching control.
- Settings opens in its own window on macOS (860 by 680, at least 600 by 440) and as a sidebar panel elsewhere. Both render `SettingsPanel`: search and section navigation on the left (152 to 248px, default 188, resizable and stored separately), page title and grouped rows on the right. A single indicator slides to the selected section and the page enters with a short vertical slide. Search results replace the navigation list and are the only search in Settings: they cover advanced rows and every shortcut, and choosing one opens its page and focuses the row. The page content is at most 640px wide and centered in larger windows.
- A settings row is a label with an optional hint and one control. Two to four short choices use a `SegmentedControl`, longer lists a select, and on or off a `Switch`. Choices with a picture (color mode, event style, theme, layout) are radio groups with a preview above the label. The light and dark theme rows show the current theme and expand to the previews. The accent row separates the system and theme accents, the preset colors and a custom color. Rows stack when the page is narrower than 420px. Pages never scroll sideways.
- The interface scale is the page zoom of the web view, set by `useInterfaceScale`. The viewport shrinks as the scale grows, so media queries, pointer coordinates and measured geometry stay in CSS pixels. Do not multiply lengths by the scale. The exception is space reserved for native controls that do not scale, such as the window buttons, which divides by `--interface-scale`.
- Only pages and rows marked advanced depend on the Advanced settings switch. Hiding them does not change their values.
- Accounts separates accounts with dividers, each with provider, identity, synchronization state and actions, and has one Add calendar button. It opens the same setup dialog as the sidebar: a plain list of services with an icon, a name and a short hint, then one form per service with Back, Cancel and one primary action.
- About shows the application icon and version, update status where updates are supported, release notes, the repository and the bundled license texts.

## Overlays

- The update snackbar sits above the status bar area at the bottom of the calendar window, whether or not the status bar is shown. It is one row with a title, a detail and its actions, never takes focus and never blocks the calendar. A download shows its progress along the lower edge. Failures are alerts with Try again.
- Reminder alerts use the same `Snackbar` at the top right, at most three at a time with one button to dismiss all. They announce themselves without taking focus. The reminder history is a dialog, opened from a bell in the toolbar that appears only when there is something in it.
- The menu bar popover is 340px wide and as tall as its content, up to 560px. It always uses the system font, as a part of the macOS menu bar, and keeps the chosen interface size. Titles are medium weight with the time below in secondary text; events that are on now or next have larger titles. It has no cards, shadows or dividers.
- What’s new is a popover opened from the snackbar. Notes in the release format are grouped by type; any other text is shown as plain text and never as HTML.
- Event search and the command palette share one Radix Dialog with grouped, scrollable options and calendar-color markers. The active option stays in `aria-activedescendant` and arrow keys do not move DOM focus. Loading and store errors are announced without disabling command results. On compact layouts the result list accounts for safe-area and keyboard insets.

## Brand

The product name is `dayctl`, always lowercase. Brand yellow is `#FFD43B`, with near-black `#1C1C1C` and off-white `#F5F5F3`; brand material is set in JetBrains Mono. The application fonts stay configurable.

The mark is an asymmetrical jelly silhouette carrying a calendar: a page, a date and rows of days. It is flat, with a slight vertical gradient and a thin inner edge that keeps it visible on a background of its own color. The area outside the silhouette is transparent.

`--brand` and `--brand-foreground` hold the yellow and the text on it. They do not depend on the theme, the accent or a calendar color, and are used only in the menu bar popover: the date tile and the marker for what is on now.

| File in `assets/branding`                  | Use                                      |
| ------------------------------------------ | ---------------------------------------- |
| `app-icon.svg`                             | The original drawing                     |
| `app-icon-yellow.svg`                      | The default application icon             |
| `app-icon-black.svg`, `app-icon-white.svg` | The other choices in Settings            |
| `app-icon-small.svg`                       | 16 and 32 px, with fewer and larger dots |
| `menu-bar-template.svg`                    | The menu bar item, which macOS tints     |
| `app-icon.png`                             | `app-icon-yellow.svg` at 1024 px         |
| `app-banner.png`                           | README banner                            |

To regenerate the platform icons, run `pnpm tauri icon assets/branding/app-icon-yellow.svg`, replace the 16 and 32 px images in `icon.icns` and `32x32.png` with renders of `app-icon-small.svg`, and copy the iOS icons over the Apple `AppIcon.appiconset`. `src-tauri/icons/app` holds each choice at 512 px and `src-tauri/icons/menu-bar.png` the template at 36 px.

dayctl has two icons on macOS:

- The packaged icon is `icon.icns` in the signed bundle: transparent images from 16 to 1024 px, always yellow. Finder, notifications and a Dock item that is not running show it. macOS 26 and later draw every packaged icon on a rounded square and add a gray one behind an icon with transparent edges.
- The running icon is set by `app_icon.rs` when dayctl starts and when `appearance.app_icon` changes. It keeps its transparent outline and never changes the bundle.

An Icon Composer file does not remove the rounded square. Its background can be any opaque color, but a transparent one is drawn gray and a missing one white. Tauri can compile such a file with `actool`; dayctl does not use one.
