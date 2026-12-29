# Design direction

dayctl is a desktop calendar and task manager that is simple by default and powerful when customized. Chrome is neutral, the calendar is the brightest surface, and color belongs to events.

This document separates what the application does today from the approved direction it is moving toward. Nothing under [Planned](#planned) is available yet.

## Implemented

### Principles

- The sidebar is visibly separate from the workspace. Controls and panels are not boxed in cards; rows are grouped with spacing and dividers.
- Settings shows what most people need. One Advanced switch reveals the rest, on the pages it belongs to.
- Dragging looks the same everywhere: the item lifts and follows the pointer, an outline marks where it will land, the drop settles into place and Escape returns it.
- The system sans-serif is the default. Dates and times use tabular numerals.
- Events take their hue from the calendar color and their lightness from the color mode, so any stored color stays readable.
- Desktop controls are 28 to 32px; touch targets are 44px.
- Motion shows what changed, never delays input and can be turned off. Pointer-following is never animated.
- Color identifies a calendar, a list, a view or a state. There are no decorative category colors, and calendar colors do not depend on the accent.
- Nothing is shown for a feature that does not exist.
- Layout and color are chosen separately. A layout preset arranges the same shell and calendar; a theme only changes tokens.
- Every appearance setting is a token, so changing one never rebuilds the calendar.

### Defaults for a new installation

- Automatic light and dark appearance with neutral surfaces, the system font and the macOS accent color. The yellow of the dayctl brand stays in the application icon and the menu bar popover.
- Week view, soft events with a colored leading edge and dimmed past events.
- Standard keyboard navigation. The Vim keymap, keyboard cursor, status bar, week numbers and scheduled-time summary are off and can be turned on.
- Balanced motion. Reduce Motion in macOS turns it off at every intensity. Haptic feedback is off.
- On macOS the sidebar uses the native sidebar material with the default theme. It is solid with other themes, when Reduce Transparency or Increase Contrast is on, and in narrow windows. The calendar is always solid.
- Settings opens in its own window on macOS and shows basic settings. An existing installation starts with advanced settings shown, so nothing it used disappears.

An existing installation keeps the defaults it was set up with. Dimming past events is new and applies to everyone until it is turned off.

### Calendar

- The toolbar holds the period, Today, a direct Day, Week and Month switch, search and New event. The month is emphasized over the year.
- Today is a filled circle and the selected day a neutral one, in the header, the month and the mini calendar.
- Hour and day lines are thin and neutral. The current time is an accent line with a dot.
- Five event styles: soft, solid, outline, minimal and classic. An event shows its time when the block has room for it.
- An event being moved shows its new time and a badge with the destination date. It can be dropped on a day in the mini calendar, and holding it at the edge of the calendar moves on day by day. An event being resized follows the pointer and shows its times and duration.

### Tasks

- Tasks use the sidebar, toolbar, details panel and status bar of the calendar. The workspaces are switched at the bottom of the sidebar, and switching keeps both as they were.
- Every part of the window can be reached from the keyboard. A focused section shows where the cursor is, and a section heading shows the shortcut that leads to it while the pointer or focus is on it.
- The task list is a centered column with its heading; the width can be comfortable, wide or full. It can stand alone, next to the task details or next to the plan of a day. Dates and times end each line. A time block is an outlined event with a check ring, a due date a flag without a fill.
- A task is one line: a check ring, the title and quiet details at the end. Color marks a view, a list, an overdue date or a priority, always next to an icon or text, and never fills a large surface.
- A task is added on a line in the list. There is no prominent button for it.
- Titles, notes and dates are edited where they are shown and saved without a button. There is no form.
- In the calendar a time block looks like an event with a check ring, and a due date like an all-day event with a flag.

### Settings

- A native macOS window opened with Command+comma. It keeps its own size and position, there is only ever one, and the calendar behind it never moves. Other platforms show the same pages in a panel.
- General, Accounts, Calendar, Tasks, Notifications, Appearance, Workspace, Keyboard and About. Advanced adds Configuration.
- Each page has one title and short groups of rows separated by space and thin lines, with no cards. Text explains a row only where the label cannot.
- Appearance starts with previews of light, dark and automatic drawn from the real palettes, then accent and event style. Layouts are chosen from previews too. Themes, fonts, density and corner radius are advanced.
- A change is visible in the calendar at once. There is no Save button; a notice appears only when a change could not be written.
- A theme brings its own accent. An accent chosen by hand stays when the theme changes.
- There is one search. It covers every page, advanced settings and shortcuts, and leads to the matching row.
- Resetting, importing and switching keymaps from search ask first.

### Motion

One set of durations and easings serves the whole application, named after what happens rather than how long it takes: feedback, selection, overlay, panel, navigation, lift, settle, create, remove and complete. Overshoot is reserved for things that land, appear or complete. The completion tokens and the drawn checkmark are used by checkboxes today.

The intensity is off, subtle, balanced or playful. It changes how far things lift, lean and overshoot and how long that takes, and never what a gesture does or when.

### Updates

- One quiet row at the bottom of the calendar window, only when there is something to decide or wait for. Later is always an answer and is remembered.
- An update is called installed only by the version that is running. What’s new is offered once after that.

### Reminders and menu bar

- A reminder is shown once: in the calendar window while it is in front, as a macOS notification otherwise.
- dayctl asks for permission, appears in the menu bar and keeps running in the background only when told to.
- The interface says whether a reminder is only on this Mac or comes from a connected calendar.
- The menu bar shows what is on and what comes next, and leaves everything else to the calendar window.

### Configuration

- One TOML file holds every setting. The interface edits the same values.
- The file lists only what differs from the defaults, so improved defaults reach everyone who has not chosen otherwise.
- A file that does not parse is never overwritten. An unsupported value affects only its own key and can be reset on its own.

## Planned

### Advanced customization

These become settings when the behavior behind them exists. Until then they have no key in the configuration file and no control in the interface.

| Area        | Settings                                                   |
| ----------- | ---------------------------------------------------------- |
| Interaction | Double-click                                               |
| Navigation  | Trackpad navigation                                        |
| Events      | Radius and density separate from the rest of the interface |
| Calendar    | Current time indicator                                     |
| Workspace   | Custom layouts                                             |
| Appearance  | Custom themes and typography beyond the bundled ones       |

Motion intensity, event snapping, drag sensitivity, holding to pick up, tilt, haptic feedback, past-event dimming, scroll snapping, overall density and corner radius are already configurable.

Tokens, themes, typography, layout and component contracts are in [docs/design-system.md](docs/design-system.md). The configuration file is described in [docs/configuration.md](docs/configuration.md).
